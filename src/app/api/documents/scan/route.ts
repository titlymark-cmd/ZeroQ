import { NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/supabase/require-user";

export const runtime = "edge";
type AiBinding = { run: (model: string, input: Record<string, unknown>) => Promise<any> };

const fields = {
  document_type: { type: "text", instructions: "Identify the document category: birth certificate, KJSEA results, admission letter, guardian form, passport photo, or other." },
  learner_full_name: { type: "text", instructions: "Exact learner full name. Return null if not clearly readable." },
  date_of_birth: { type: "date", instructions: "Learner date of birth exactly as printed. Return null if unclear." },
  registration_reference: { type: "text", instructions: "Official birth certificate, UPI or exam registration reference if present. Null if absent or unclear." },
  guardian_name: { type: "text", instructions: "Parent or guardian full name, if present. Null if absent." },
  handwriting_legibility: { type: "text", instructions: "Classify handwritten ink entries as legible, partially legible, illegible, or not_applicable. Never guess." },
  visible_concerns: { type: "list", items: "text", instructions: "List visible inconsistencies, overwritten entries, missing required fields, or signs that deserve human inspection. Do not declare authenticity or forgery." }
};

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
  if (!["application/pdf", "image/jpeg", "image/png"].includes(doc.mime_type) || doc.file_size_bytes > 10 * 1024 * 1024) return NextResponse.json({ error: "Unsupported document format or size" }, { status: 400 });
  const started = Date.now();
  await supabase.from("application_documents").update({ ocr_status: "processing" }).eq("id", documentId);
  try {
    const { data: file, error: downloadError } = await supabase.storage.from("zeroq-documents").download(doc.storage_path);
    if (downloadError || !file) throw new Error("The private document could not be opened");
    if (file.size > 4 * 1024 * 1024) throw new Error("This file exceeds the 4 MB per-document AI limit. It is saved safely and requires manual review.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    const { env } = await getCloudflareContext({ async: true });
    const ai = (env as unknown as { AI?: AiBinding }).AI;
    if (!ai) throw new Error("Mex AI is not enabled on this Cloudflare deployment");
    const result = await ai.run("@cf/cloudflare/clairic", {
      model: "clairic",
      documents: [{ content_type: doc.mime_type, base64: btoa(binary) }],
      fields
    });
    const answers = result?.answers ?? {};
    const value = (key: string) => answers[key]?.value ?? null;
    const confidenceValues = Object.values(answers).map((v: any) => Number(v?.confidence)).filter((v: number) => Number.isFinite(v));
    const confidence = confidenceValues.length ? Math.round(confidenceValues.reduce((a: number,b: number)=>a+b,0)/confidenceValues.length*100)/100 : null;
    const findings: Array<{code:string;severity:string;detail:string}> = [];
    if (!value("learner_full_name") || !value("date_of_birth")) findings.push({code:"KEY_FIELDS_UNCLEAR",severity:"review",detail:"Learner name or date of birth could not be confidently read."});
    const handwriting = String(value("handwriting_legibility") ?? "").toLowerCase();
    if (["partially_legible","illegible"].includes(handwriting)) findings.push({code:"HANDWRITING_REVIEW",severity:"review",detail:"Handwritten entries need human confirmation."});
    const concerns = value("visible_concerns");
    if (Array.isArray(concerns)) concerns.slice(0,8).forEach((detail:unknown)=>findings.push({code:"VISIBLE_CONCERN",severity:"review",detail:String(detail).slice(0,300)}));
    if (confidence === null || confidence < 85) findings.push({code:"LOW_CONFIDENCE",severity:"review",detail:"OCR confidence is below the review threshold."});
    const status = findings.length ? "flagged" : "scanned";
    const duration = Date.now()-started;
    const { error: saveError } = await supabase.from("application_documents").update({
      ocr_status:status, ocr_confidence:confidence, ocr_findings:findings, ocr_extracted:Object.fromEntries(Object.keys(fields).map(k=>[k,value(k)])),
      ocr_summary:"Mex AI extracted key document fields. Human confirmation remains required; OCR does not prove authenticity.",
      ocr_scanned_at:new Date().toISOString(), ocr_duration_ms:duration
    }).eq("id",documentId);
    if (saveError) throw saveError;
    return NextResponse.json({status,findings,confidence,durationMs:duration,extracted:Object.fromEntries(Object.keys(fields).map(k=>[k,value(k)]))});
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "OCR processing failed";
    await supabase.from("application_documents").update({ocr_status:"failed",ocr_summary:message.slice(0,300),ocr_scanned_at:new Date().toISOString(),ocr_duration_ms:Date.now()-started}).eq("id",documentId);
    return NextResponse.json({error:message}, {status:502});
  }
}
