"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireRole } from "@/lib/supabase/require-user";
import { runRulesVerification } from "@/lib/zeroq/verification";

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["application/pdf", "image/jpeg", "image/png"]);

export async function addLearner(formData: FormData) {
  const { user } = await requireRole(["parent"]);
  const firstName = String(formData.get("firstName") ?? "").trim();
  const middleName = String(formData.get("middleName") ?? "").trim();
  const lastName = String(formData.get("lastName") ?? "").trim();
  const dob = String(formData.get("dateOfBirth") ?? "").trim();
  const gender = String(formData.get("gender") ?? "").trim();
  const upi = String(formData.get("upiNumber") ?? "").trim();
  const county = String(formData.get("county") ?? "").trim();
  const kjseaReference = String(formData.get("kjseaReference") ?? "").trim();
  const guardianName = String(formData.get("guardianName") ?? "").trim();
  const guardianRelationship = String(formData.get("guardianRelationship") ?? "").trim();
  const guardianPhone = String(formData.get("guardianPhone") ?? "").trim();
  const boardingPreference = String(formData.get("boardingPreference") ?? "").trim();
  const careerInterests = String(formData.get("careerInterests") ?? "").trim();
  const consent = formData.get("consent") === "on";
  if (!consent) redirect("/dashboard?error=Parent%2Fguardian%20consent%20is%20required");

  if (firstName.length < 2 || firstName.length > 80 || lastName.length < 2 || lastName.length > 80) {
    redirect("/dashboard?error=Enter%20the%20learner%27s%20first%20and%20last%20names");
  }
  if (dob && !/^\d{4}-\d{2}-\d{2}$/.test(dob)) redirect("/dashboard?error=Invalid%20date%20of%20birth");
  if (gender && !["female", "male", "other", "prefer_not_to_say"].includes(gender)) redirect("/dashboard?error=Invalid%20gender%20selection");
  if (guardianRelationship && !["Parent", "Guardian", "Other"].includes(guardianRelationship)) redirect("/dashboard?error=Invalid%20guardian%20relationship");
  if (guardianPhone && !/^(\+254|0)[0-9]{9}$/.test(guardianPhone)) redirect("/dashboard?error=Enter%20a%20valid%20Kenyan%20guardian%20phone");
  if (boardingPreference && !["Boarding", "Day", "Either"].includes(boardingPreference)) redirect("/dashboard?error=Invalid%20boarding%20preference");
  if (careerInterests.length > 300) redirect("/dashboard?error=Career%20interests%20must%20be%20300%20characters%20or%20less");

  const supabase = await createClient();
  const { error } = await supabase.from("learners").insert({
    parent_id: user.id,
    first_name: firstName,
    middle_name: middleName || null,
    last_name: lastName,
    date_of_birth: dob || null,
    gender: gender || null,
    upi_number: upi || null,
    county: county || null,
    consent_at: new Date().toISOString(),
    kjsea_reference: kjseaReference || null,
    guardian_name: guardianName || null,
    guardian_relationship: guardianRelationship || null,
    guardian_phone: guardianPhone || null,
    boarding_preference: boardingPreference || null,
    career_interests: careerInterests || null,
  });
  if (error) redirect(`/dashboard?error=${encodeURIComponent(error.message)}`);
  revalidatePath("/dashboard");
  redirect("/dashboard?success=Learner%20profile%20saved");
}

export async function createDraftApplication(formData: FormData) {
  await requireRole(["parent"]);
  const learnerId = String(formData.get("learnerId") ?? "");
  const schoolId = String(formData.get("schoolId") ?? "");
  const periodId = String(formData.get("periodId") ?? "");
  if (![learnerId, schoolId, periodId].every(v => /^[0-9a-f-]{36}$/i.test(v))) {
    redirect("/dashboard?error=Choose%20a%20learner%2C%20school%20and%20admissions%20period");
  }

  const supabase = await createClient();
  const { data, error } = await supabase.from("applications").insert({
    learner_id: learnerId,
    school_id: schoolId,
    admissions_period_id: periodId,
    status: "draft",
  }).select("id").single();

  if (error) {
    const message = error.code === "23505" ? "An application already exists for this learner, school and period" : error.message;
    redirect(`/dashboard?error=${encodeURIComponent(message)}`);
  }
  revalidatePath("/dashboard");
  redirect(`/dashboard?application=${data.id}`);
}

export async function uploadApplicationDocument(formData: FormData) {
  await requireRole(["parent"]);
  const applicationId = String(formData.get("applicationId") ?? "");
  const documentType = String(formData.get("documentType") ?? "").trim();
  const file = formData.get("file");
  if (!/^[0-9a-f-]{36}$/i.test(applicationId) || !(file instanceof File) || file.size === 0) {
    redirect("/dashboard?error=Choose%20a%20valid%20document");
  }
  if (file.size > MAX_FILE_SIZE || !ALLOWED_TYPES.has(file.type)) {
    redirect("/dashboard?error=Documents%20must%20be%20PDF%2C%20JPG%20or%20PNG%20and%20under%2010MB");
  }
  if (!documentType || documentType.length > 80) redirect("/dashboard?error=Enter%20the%20document%20type");

  const supabase = await createClient();
  const { data: application, error: applicationError } = await supabase
    .from("applications").select("id,status,verification_status,learner_id").eq("id", applicationId).single();
  if (applicationError || !application || !(application.status === "draft" || application.verification_status === "flagged")) {
    redirect("/dashboard?error=This%20application%20cannot%20accept%20documents");
  }

  const ocrText = String(formData.get("ocrText") ?? "").slice(0, 30000);
  const ocrConfidence = Math.max(0, Math.min(100, Number(formData.get("ocrConfidence") ?? 0) || 0));
  const requestedOcrStatus = String(formData.get("ocrStatus") ?? "manual_review");
  const { data: learner } = await supabase.from("learners")
    .select("first_name,middle_name,last_name,upi_number,kjsea_reference")
    .eq("id", application.learner_id).single();
  const normalizedText = ocrText.toLowerCase().replace(/[^a-z0-9]/g, "");
  const findings: Array<{ code: string; label: string; detail: string; severity: string }> = [];
  if (requestedOcrStatus !== "scanned" || ocrText.trim().length < 20) {
    findings.push({ code: "OCR_UNCLEAR", label: "Manual document review", detail: "Text could not be read reliably. Review the original document.", severity: "review" });
  } else {
    const nameParts = [learner?.first_name, learner?.middle_name, learner?.last_name].filter(Boolean).map((part: string) => part.toLowerCase().replace(/[^a-z0-9]/g, ""));
    if (nameParts.length >= 2 && !nameParts.every((part: string) => normalizedText.includes(part))) {
      findings.push({ code: "NAME_NOT_CONFIRMED", label: "Learner name needs checking", detail: "The scanned text did not clearly match all learner name parts. Confirm against the original.", severity: "review" });
    }
    const upi = String(learner?.upi_number ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
    if (upi && !normalizedText.includes(upi)) {
      findings.push({ code: "UPI_NOT_FOUND", label: "UPI number needs checking", detail: "The learner UPI number was not detected in this document.", severity: "review" });
    }
    const kjsea = String(learner?.kjsea_reference ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
    if (kjsea && !normalizedText.includes(kjsea)) {
      findings.push({ code: "KJSEA_REFERENCE_NOT_FOUND", label: "KJSEA reference needs checking", detail: "The learner KJSEA reference was not detected in this document.", severity: "review" });
    }
    if (ocrConfidence < 55) {
      findings.push({ code: "LOW_OCR_CONFIDENCE", label: "Low scan confidence", detail: "The scan quality is low. A school officer should inspect the original.", severity: "review" });
    }
  }
  const ocrStatus = findings.length ? "manual_review" : "scanned";

  const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-100) || "document";
  const storagePath = `${applicationId}/${crypto.randomUUID()}-${cleanName}`;
  const { error: uploadError } = await supabase.storage.from("zeroq-documents").upload(storagePath, file, {
    contentType: file.type,
    cacheControl: "3600",
    upsert: false,
  });
  if (uploadError) redirect(`/dashboard?error=${encodeURIComponent(uploadError.message)}`);

  const { data: documentRecord, error: recordError } = await supabase.from("application_documents").insert({
    application_id: applicationId,
    document_type: documentType,
    storage_path: storagePath,
    original_filename: cleanName,
    mime_type: file.type,
    file_size_bytes: file.size,
  }).select("id").single();
  if (recordError) {
    await supabase.storage.from("zeroq-documents").remove([storagePath]);
    redirect(`/dashboard?error=${encodeURIComponent(recordError.message)}`);
  }
  if (documentRecord?.id) {
    try {
      const admin = createAdminClient();
      await admin.from("application_documents").update({
        ocr_status: ocrStatus,
        ocr_confidence: ocrConfidence,
        ocr_findings: findings,
        ocr_scanned_at: new Date().toISOString(),
      }).eq("id", documentRecord.id);
    } catch (error) {
      console.error("[ZeroQ] Could not save OCR review metadata:", error);
    }
  }
  if (application.status !== "draft" && application.verification_status === "flagged") {
    try { await runRulesVerification(supabase, applicationId); } catch { /* The school review queue remains available if checks need retrying. */ }
  }
  revalidatePath("/dashboard");
  redirect("/dashboard?success=Document%20uploaded%20securely");
}

export async function submitApplication(formData: FormData) {
  await requireRole(["parent"]);
  const applicationId = String(formData.get("applicationId") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(applicationId)) redirect("/dashboard?error=Invalid%20application");
  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_zeroq_application", { target_application: applicationId });
  if (error) redirect(`/dashboard?error=${encodeURIComponent(error.message)}`);
  let verificationMessage = "Application submitted. Verification is queued for review.";
  try {
    const result = await runRulesVerification(supabase, applicationId);
    verificationMessage = result.outcome === "provisionally_verified"
      ? "Submitted · Provisionally verified"
      : "Submitted · Action required on your documents";
    if (result.outcome === "flagged" && process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL) {
      const { data: application } = await supabase.from("applications")
        .select("application_number,school_id,schools(name,contact_email)")
        .eq("id", applicationId).maybeSingle();
      const school = (application as any)?.schools;
      if (application && school?.contact_email) {
        await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            from: process.env.RESEND_FROM_EMAIL,
            to: [school.contact_email],
            subject: `ZeroQ review required · ${application.application_number ?? "New application"}`,
            html: `<div style="font-family:Arial,sans-serif;color:#17251c"><h2>ZeroQ document review</h2><p>A submitted application needs a school officer's attention.</p><p><b>School:</b> ${String(school.name ?? "Your school").replace(/[&<>"]/g,"")}</p><p><b>Reference:</b> ${String(application.application_number ?? applicationId).replace(/[&<>"]/g,"")}</p><p><a href="https://zero-q-nova-elimu-pro.vercel.app/dashboard/staff">Open the secure ZeroQ review queue</a></p><p>Documents remain inside ZeroQ and are not attached to this email.</p></div>`,
          }),
        }).catch(() => null);
      }
    }
  } catch {
    verificationMessage = "Application submitted. Automatic checks could not finish; the school can review it.";
  }
  revalidatePath("/dashboard");
  redirect(`/dashboard?success=${encodeURIComponent(verificationMessage)}`);
}

export async function issueAdmissionPass(_previousState: { token?: string; error?: string }, formData: FormData): Promise<{ token?: string; error?: string }> {
  await requireRole(["parent"]);
  const applicationId = String(formData.get("applicationId") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(applicationId)) return { error: "Invalid application reference." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("zeroq_get_pass", { p_application: applicationId });
  if (error) return { error: error.message };
  if (typeof data !== "string" || !data) return { error: "The admission pass could not be issued." };

  revalidatePath("/dashboard");
  return { token: data };
}

export async function bookReportingSlot(formData: FormData) {
  await requireRole(["parent"]);
  const applicationId = String(formData.get("applicationId") ?? "");
  const slotId = String(formData.get("slotId") ?? "");
  if (![applicationId, slotId].every(v => /^[0-9a-f-]{36}$/i.test(v))) {
    redirect("/dashboard?error=Choose%20a%20valid%20reporting%20slot");
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("zeroq_book_slot", {
    p_application: applicationId,
    p_slot: slotId,
  });
  if (error) redirect(`/dashboard?error=${encodeURIComponent(error.message)}`);
  revalidatePath("/dashboard");
  redirect("/dashboard?success=Reporting%20slot%20booked");
}

export async function cancelReportingSlot(formData: FormData) {
  await requireRole(["parent"]);
  const applicationId = String(formData.get("applicationId") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(applicationId)) redirect("/dashboard?error=Invalid%20application");
  const supabase = await createClient();
  const { error } = await supabase.rpc("zeroq_cancel_slot", { p_application: applicationId });
  if (error) redirect(`/dashboard?error=${encodeURIComponent(error.message)}`);
  revalidatePath("/dashboard");
  redirect("/dashboard?success=Reporting%20slot%20cancelled");
}
