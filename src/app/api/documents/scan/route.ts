import { NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/supabase/require-user";

export const runtime = "edge";
export const maxDuration = 60;

type AiBinding = { run: (model: string, input: Record<string, unknown>) => Promise<any> };

export async function POST(request: Request) {
  const { user, profile } = await requireRole(["parent", "school_admin", "platform_admin"]);
  const body = await request.json().catch(() => ({}));
  const documentId = typeof body.documentId === "string" ? body.documentId : "";
  if (!/^[0-9a-f-]{36}$/i.test(documentId)) return NextResponse.json({ error: "Invalid document reference" }, { status: 400 });

  const supabase = await createClient();
  const { data: doc, error } = await supabase.from("application_documents")
    .select("id,application_id,storage_path,mime_type,file_size_bytes,document_type,applications!inner(id,school_id,learner_id,learners!inner(parent_id))")
    .eq("id", documentId).maybeSingle();
  if (error || !doc) return NextResponse.json({ error: "Document not found" }, { status: 404 });

  const app = (doc as any).applications;
  const isParent = profile.role === "parent" && app?.learners?.parent_id === user.id;
  const isPlatform = profile.role === "platform_admin";
  let isSchoolStaff = false;
  if (profile.role === "school_admin") {
    const { data: membership } = await supabase.from("school_staff").select("id")
      .eq("user_id", user.id).eq("school_id", app.school_id).eq("active", true).eq("role", "school_admin").maybeSingle();
    isSchoolStaff = !!membership;
  }
  if (!isParent && !isPlatform && !isSchoolStaff) return NextResponse.json({ error: "Not authorised for this document" }, { status: 403 });
  if (!["application/pdf", "image/jpeg", "image/png"].includes(doc.mime_type) || doc.file_size_bytes > 10 * 1024 * 1024) {
    return NextResponse.json({ error: "Unsupported document format or size" }, { status: 400 });
  }

  const started = Date.now();
  await supabase.from("application_documents").update({ ocr_status: "processing" }).eq("id", documentId);
  try {
    const { data: file, error: downloadError } = await supabase.storage.from("zeroq-documents").download(doc.storage_path);
    if (downloadError || !file) throw new Error("The private document could not be opened");
    const bytes = new Uint8Array(await file.arrayBuffer());
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    const base64 = btoa(binary);
    const { env } = await getCloudflareContext({ async: true });
    const ai = (env as unknown as { AI?: AiBinding }).AI;
    if (!ai) throw new Error("Mex AI is not enabled on this deployment");
    const result = await ai.run("@cf/cloudflare/clairic", {
      model: "clairic",
      documents: [{ content_type: doc.mime_type, base64 }],
      fields: {
        document_type: { type: "text", instructions: "Identify whether this is a birth certificate, KJSEA result slip, admission letter, passport photo, guardian consent form, or another document." },
        learner_full_name: { type: "text", instructions: "Read the learner's full name exactly as printed or handwritten. Return null if uncertain." },
        date_of_birth: { type: "text", instructions: "Read the learner's date of birth exactly as printed. Return null if unclear." },
        registration_reference: { type: "text", instructions: "Read the official registration or certificate reference, if present. Return null if absent or unclear." },
        parent_or_guardian_name: { type: "text", instructions: "Read the parent or guardian name if present. Return null if absent." },
        handwriting_legibility: { type: "text", instructions: "Assess whether handwritten entries in ink are legible, partially legible, or illegible. Do not guess missing characters." },
        tampering_signs: { type: "text", instructions: "Describe only visible signs of alteration, overwriting, erasure, inconsistent fonts or suspicious edits. Return none if no visible concern; do not make authenticity claims." },
        extraction_confidence: { type: "number", decimals: 2, instructions: "Overall confidence from 0 to 100 in the extracted fields." }
      }
    });
    const values = result?.result ?? result;
    const confidence = Number(values?.extraction_confidence);
    const findings: Array<{ code: string; severity: string; detail: string }> = [];
    if (!values?.learner_full_name || !values?.date_of_birth) findings.push({ code: "KEY_FIELD_MISSING", severity: "review", detail: "Learner name or date of birth could not be confidently read." });
    if (String(values?.handwriting_legibility ?? "").toLowerCase().includes("illegible")) findings.push({ code: "HANDWRITING_UNCLEAR", severity: "review", detail: "One or more handwritten entries could not be read reliably." });
    if (values?.tampering_signs && !/^none\.?$/i.test(String(values.tampering_signs).trim())) findings.push({ code: "POSSIBLE_ALTERATION", severity: "high", detail: String(values.tampering_signs).slice(0, 500) });
    if (!Number.isFinite(confidence) || confidence < 85) findings.push({ code: "LOW_OCR_CONFIDENCE", severity: "review", detail: "OCR confidence is below the automatic-clear threshold." });
    const status = findings.length ? "flagged" : "scanned";
    const duration = Date.now() - started;
    const { error: saveError } = await supabase.from("application_documents").update({
      ocr_status: status, ocr_confidence: Number.isFinite(confidence) ? Math.max(0, Math.min(100, confidence)) : null,
      ocr_findings: findings, ocr_summary: "Mex AI extracted document fields. Human review remains required for flagged or uncertain results.",
      ocr_scanned_at: new Date().toISOString(), ocr_duration_ms: duration
    }).eq("id", documentId);
    if (saveError) throw saveError;
    return NextResponse.json({ status, findings, confidence: Number.isFinite(confidence) ? confidence : null, durationMs: duration, extracted: values });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "OCR processing failed";
    await supabase.from("application_documents").update({ ocr_status: "failed", ocr_summary: message.slice(0, 300), ocr_scanned_at: new Date().toISOString(), ocr_duration_ms: Date.now() - started }).eq("id", documentId);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
