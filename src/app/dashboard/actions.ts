"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/supabase/require-user";
import { runRulesVerification } from "@/lib/zeroq/verification";

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["application/pdf", "image/jpeg", "image/png"]);

async function detectDocumentMimeType(file: File): Promise<string | null> {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (bytes.length >= 5 && String.fromCharCode(...bytes.slice(0, 5)) === "%PDF-") return "application/pdf";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return "image/png";
  return null;
}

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
  const { data: learner, error: learnerError } = await supabase.from("learners")
    .select("id,zeroq_id").eq("id", learnerId).eq("parent_id", (await requireRole(["parent"])).user.id).single();
  if (learnerError || !learner) redirect("/dashboard?error=Choose%20a%20learner%20linked%20to%20your%20parent%20account");
  if (learner.zeroq_id) {
    const { data: intake } = await supabase.from("learner_intakes")
      .select("id,status,guardian_consent_status,guardian_auth_user_id")
      .eq("zeroq_id", learner.zeroq_id).maybeSingle();
    if (intake && (intake.status !== "verified" || intake.guardian_consent_status !== "verified" || intake.guardian_auth_user_id !== (await requireRole(["parent"])).user.id)) {
      redirect("/dashboard?error=The%20school%20must%20verify%20the%20learner%20registration%20and%20guardian%20consent%20before%20an%20application%20can%20start");
    }
  }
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
  const detectedMimeType = await detectDocumentMimeType(file);
  if (!detectedMimeType || (file.type && file.type !== detectedMimeType)) {
    redirect("/dashboard?error=The%20file%20content%20does%20not%20match%20a%20supported%20PDF%2C%20JPG%20or%20PNG%20document");
  }
  if (!documentType || documentType.length > 80) redirect("/dashboard?error=Enter%20the%20document%20type");

  const supabase = await createClient();
  const { data: application, error: applicationError } = await supabase
    .from("applications").select("id,school_id,status,verification_status").eq("id", applicationId).single();
  if (applicationError || !application || !(application.status === "draft" || application.verification_status === "flagged")) {
    redirect("/dashboard?error=This%20application%20cannot%20accept%20documents");
  }
  const [{ data: schoolCriteria }, { data: defaultCriteria }] = await Promise.all([
    supabase.from("zeroq_verification_criteria")
      .select("allowed_mime_types,max_file_size_bytes")
      .eq("school_id", application.school_id).eq("active", true).maybeSingle(),
    supabase.from("zeroq_verification_criteria")
      .select("allowed_mime_types,max_file_size_bytes")
      .is("school_id", null).eq("active", true).maybeSingle(),
  ]);
  const criteria = schoolCriteria ?? defaultCriteria;
  const allowedMimeTypes: string[] = criteria?.allowed_mime_types ?? [...ALLOWED_TYPES];
  const maxFileSizeBytes = Math.min(Number(criteria?.max_file_size_bytes ?? MAX_FILE_SIZE), MAX_FILE_SIZE);
  if (!allowedMimeTypes.includes(detectedMimeType) || file.size > maxFileSizeBytes) {
    const maxMb = Math.max(1, Math.round(maxFileSizeBytes / 1048576));
    redirect(`/dashboard?error=${encodeURIComponent(`This school accepts PDF, JPG or PNG files up to ${maxMb} MB.`)}`);
  }

  const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-100) || "document";
  const storagePath = `${applicationId}/${crypto.randomUUID()}-${cleanName}`;
  const { error: uploadError } = await supabase.storage.from("zeroq-documents").upload(storagePath, file, {
    contentType: file.type,
    cacheControl: "3600",
    upsert: false,
  });
  if (uploadError) redirect(`/dashboard?error=${encodeURIComponent(uploadError.message)}`);

  const { error: recordError } = await supabase.from("application_documents").insert({
    application_id: applicationId,
    document_type: documentType,
    storage_path: storagePath,
    original_filename: cleanName,
    mime_type: detectedMimeType,
    file_size_bytes: file.size,
  });
  if (recordError) {
    await supabase.storage.from("zeroq-documents").remove([storagePath]);
    redirect(`/dashboard?error=${encodeURIComponent(recordError.message)}`);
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
            html: `<div style="font-family:Arial,sans-serif;color:#17251c"><h2>ZeroQ document review</h2><p>A submitted application needs a school officer's attention.</p><p><b>School:</b> ${String(school.name ?? "Your school").replace(/[&<>"]/g,"")}</p><p><b>Reference:</b> ${String(application.application_number ?? applicationId).replace(/[&<>"]/g,"")}</p><p><a href="${(process.env.NEXT_PUBLIC_SITE_URL || "https://zero-q-nova-elimu-pro.vercel.app").replace(/\/+$/, "")}/dashboard/staff">Open the secure ZeroQ review queue</a></p><p>Documents remain inside ZeroQ and are not attached to this email.</p></div>`,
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
