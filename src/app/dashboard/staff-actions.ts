"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/supabase/require-user";

const REVIEW_STATUSES = new Set(["under_review", "needs_correction", "accepted", "waitlisted", "rejected"]);

function parseNairobiDateTime(value: string): number | null {
  if (!value) return null;
  const timestamp = Date.parse(`${value}:00+03:00`);
  return Number.isFinite(timestamp) ? timestamp : null;
}

export async function reviewApplication(formData: FormData) {
  const { user } = await requireRole(["school_admin", "platform_admin"]);
  const applicationId = String(formData.get("applicationId") ?? "");
  const status = String(formData.get("status") ?? "");
  const note = String(formData.get("note") ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(applicationId) || !REVIEW_STATUSES.has(status) || note.length > 500) {
    redirect("/dashboard/staff?error=Invalid%20review%20details");
  }

  const supabase = await createClient();
  const { data: application, error: readError } = await supabase
    .from("applications").select("id,school_id").eq("id", applicationId).single();
  if (readError || !application) redirect("/dashboard/staff?error=Application%20not%20found");

  const { error } = await supabase.from("applications")
    .update({ status, decision_note: note || null, reviewed_by: user.id })
    .eq("id", applicationId);
  if (error) redirect(`/dashboard/staff?error=${encodeURIComponent(error.message)}`);

  await supabase.from("audit_logs").insert({
    actor_id: user.id, action: "application_reviewed", entity_type: "application",
    entity_id: applicationId, metadata: { status, school_id: application.school_id },
  });
  revalidatePath("/dashboard/staff");
  redirect("/dashboard/staff?success=Application%20review%20saved");
}

export async function reviewDocument(formData: FormData) {
  const { user } = await requireRole(["school_admin", "platform_admin"]);
  const documentId = String(formData.get("documentId") ?? "");
  const status = String(formData.get("status") ?? "");
  const note = String(formData.get("note") ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(documentId) || !["verified", "rejected"].includes(status) || note.length > 500) {
    redirect("/dashboard/staff?error=Invalid%20document%20review");
  }

  const supabase = await createClient();
  const { data: document, error: readError } = await supabase.from("application_documents")
    .select("id,application_id,applications!inner(school_id)").eq("id",documentId).maybeSingle();
  if (readError || !document) redirect("/dashboard/staff?error=Document%20not%20found");
  const app = (document as any).applications;
  if (!app?.school_id) redirect("/dashboard/staff?error=Document%20school%20could%20not%20be%20verified");
  if (user && (await supabase.auth.getUser()).data.user) {
    const { data: profile } = await supabase.from("profiles").select("role").eq("id",user.id).maybeSingle();
    if (profile?.role !== "platform_admin") {
      const { data: membership } = await supabase.from("school_staff").select("id")
        .eq("user_id",user.id).eq("school_id",app.school_id).eq("active",true).eq("role","school_admin").maybeSingle();
      if (!membership) redirect("/dashboard/staff?error=You%20are%20not%20an%20administrator%20of%20this%20school");
    }
  }
  const { error } = await supabase.from("application_documents")
    .update({ status, review_note: note || null, reviewed_by: user.id, reviewed_at: new Date().toISOString() })
    .eq("id", documentId);
  if (error) redirect(`/dashboard/staff?error=${encodeURIComponent(error.message)}`);
  await supabase.from("audit_logs").insert({actor_id:user.id,action:"document_reviewed",entity_type:"application_document",entity_id:documentId,metadata:{application_id:document.application_id,school_id:app.school_id,status}});
  revalidatePath("/dashboard/staff");
  redirect("/dashboard/staff?success=Document%20review%20saved");
}

export async function createReportingSlot(formData: FormData) {
  await requireRole(["school_admin", "platform_admin"]);
  const schoolId = String(formData.get("schoolId") ?? "");
  const startsAt = String(formData.get("startsAt") ?? "");
  const endsAt = String(formData.get("endsAt") ?? "");
  const capacity = Number(formData.get("capacity"));
  const start = parseNairobiDateTime(startsAt);
  const end = parseNairobiDateTime(endsAt);
  if (!/^[0-9a-f-]{36}$/i.test(schoolId) || start === null || end === null || !Number.isFinite(start) || !Number.isFinite(end) ||
      start <= Date.now() || end <= start || !Number.isInteger(capacity) || capacity < 1 || capacity > 500) {
    redirect("/dashboard/staff?error=Enter%20a%20valid%20future%20slot%20and%20capacity");
  }

  const supabase = await createClient();
  const { error } = await supabase.from("reporting_slots").insert({
    school_id: schoolId, starts_at: new Date(start).toISOString(),
    ends_at: new Date(end).toISOString(), capacity,
  });
  if (error) redirect(`/dashboard/staff?error=${encodeURIComponent(error.message)}`);
  revalidatePath("/dashboard/staff");
  redirect("/dashboard/staff?success=Admission%20slot%20created");
}

export async function scanAdmissionPass(formData: FormData) {
  await requireRole(["gate_officer", "school_admin", "teacher"]);
  const schoolId = String(formData.get("schoolId") ?? "");
  const token = String(formData.get("token") ?? "").trim().toUpperCase();
  if (!/^[0-9a-f-]{36}$/i.test(schoolId) || !/^[A-Z0-9]{10}$/.test(token)) {
    redirect("/dashboard/staff?error=Enter%20a%20valid%2010-character%20admission%20pass");
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("zeroq_gate_scan", { p_token: token, p_school: schoolId });
  if (error) redirect(`/dashboard/staff?error=${encodeURIComponent(error.message)}`);
  const result = typeof data === "object" && data ? data as { result?: string; reason?: string; name?: string } : {};
  const summary = [result.result ?? "unknown", result.reason ?? "", result.name ?? ""].filter(Boolean).join("|");
  revalidatePath("/dashboard/staff");
  redirect(`/dashboard/staff?scan=${encodeURIComponent(summary)}`);
}

export async function assignStaffToSchool(formData: FormData) {
  await requireRole(["platform_admin"]);
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const schoolId = String(formData.get("schoolId") ?? "");
  const role = String(formData.get("role") ?? "");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^[0-9a-f-]{36}$/i.test(schoolId) ||
      !["school_admin", "teacher", "gate_officer"].includes(role)) {
    redirect("/dashboard/staff?error=Enter%20a%20valid%20email%2C%20school%20and%20staff%20role");
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("assign_zeroq_staff", {
    p_email: email,
    p_school_id: schoolId,
    p_role: role,
  });
  if (error) redirect(`/dashboard/staff?error=${encodeURIComponent(error.message)}`);
  if (role === "school_admin") await supabase.from("schools").update({ onboarding_status: "registered" }).eq("id", schoolId);
  revalidatePath("/dashboard/staff");
  redirect("/dashboard/staff?success=Staff%20assignment%20saved");
}

export async function createSchool(formData: FormData) {
  await requireRole(["platform_admin"]);
  const name = String(formData.get("name") ?? "").trim();
  const county = String(formData.get("county") ?? "").trim();
  const genderType = String(formData.get("genderType") ?? "");
  const boardingType = String(formData.get("boardingType") ?? "");
  const capacity = Number(formData.get("capacity"));
  const contactEmail = String(formData.get("contactEmail") ?? "").trim().toLowerCase();
  const contactPhone = String(formData.get("contactPhone") ?? "").trim();
  const pathways = formData.getAll("pathways").map(v => String(v));
  const allowedPathways = new Set(["STEM", "Social Sciences", "Arts and Sports Science"]);
  if (name.length < 3 || name.length > 160 || county.length < 2 || county.length > 80 ||
      (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) || contactEmail.length > 254 || contactPhone.length > 24 ||
      !["Boys", "Girls", "Mixed"].includes(genderType) ||
      !["Day", "Boarding", "Day and boarding"].includes(boardingType) ||
      !Number.isInteger(capacity) || capacity < 1 || capacity > 10000 ||
      pathways.length === 0 || pathways.some(v => !allowedPathways.has(v))) {
    redirect("/dashboard/staff?error=Check%20the%20school%20details%20and%20select%20at%20least%20one%20pathway");
  }
  const supabase = await createClient();
  const { error } = await supabase.from("schools").insert({
    name, county, contact_email: contactEmail || null, contact_phone: contactPhone || null, gender_type: genderType, boarding_type: boardingType,
    pathways, capacity, is_active: true, verified: false, onboarding_status: "pending",
  });
  if (error) redirect(`/dashboard/staff?error=${encodeURIComponent(error.message)}`);
  revalidatePath("/dashboard/staff");
  redirect("/dashboard/staff?success=School%20record%20created%20pending%20verification");
}

export async function setSchoolVerification(formData: FormData) {
  await requireRole(["platform_admin"]);
  const schoolId = String(formData.get("schoolId") ?? "");
  const verified = String(formData.get("verified") ?? "") === "true";
  if (!/^[0-9a-f-]{36}$/i.test(schoolId)) redirect("/dashboard/staff?error=Invalid%20school");
  const supabase = await createClient();
  const { error } = await supabase.from("schools").update({ verified }).eq("id", schoolId);
  if (error) redirect(`/dashboard/staff?error=${encodeURIComponent(error.message)}`);
  revalidatePath("/dashboard/staff");
  redirect(`/dashboard/staff?success=${verified ? "School%20verified" : "School%20verification%20revoked"}`);
}

export async function createAdmissionsPeriod(formData: FormData) {
  await requireRole(["platform_admin"]);
  const name = String(formData.get("name") ?? "").trim();
  const academicYear = String(formData.get("academicYear") ?? "").trim();
  const opensAt = String(formData.get("opensAt") ?? "").trim();
  const closesAt = String(formData.get("closesAt") ?? "").trim();
  const openTime = parseNairobiDateTime(opensAt);
  const closeTime = parseNairobiDateTime(closesAt);
  if (name.length < 3 || name.length > 120 || !/^20\d{2}$/.test(academicYear) ||
      (opensAt && openTime === null) || (closesAt && closeTime === null) ||
      (openTime !== null && closeTime !== null && closeTime <= openTime)) {
    redirect("/dashboard/staff?error=Enter%20a%20valid%20admissions%20period");
  }
  const supabase = await createClient();
  const { error } = await supabase.from("admissions_periods").insert({
    name, academic_year: academicYear,
    opens_at: openTime === null ? null : new Date(openTime).toISOString(),
    closes_at: closeTime === null ? null : new Date(closeTime).toISOString(),
    status: "draft",
  });
  if (error) redirect(`/dashboard/staff?error=${encodeURIComponent(error.message)}`);
  revalidatePath("/dashboard/staff");
  redirect("/dashboard/staff?success=Admissions%20period%20created");
}

export async function setAdmissionsPeriodStatus(formData: FormData) {
  await requireRole(["platform_admin"]);
  const periodId = String(formData.get("periodId") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(periodId) || !["draft", "open", "closed"].includes(status)) {
    redirect("/dashboard/staff?error=Invalid%20admissions%20period%20status");
  }
  const supabase = await createClient();
  const { error } = await supabase.from("admissions_periods").update({ status }).eq("id", periodId);
  if (error) redirect(`/dashboard/staff?error=${encodeURIComponent(error.message)}`);
  revalidatePath("/dashboard/staff");
  redirect("/dashboard/staff?success=Admissions%20period%20updated");
}

const INTAKE_STATUSES = new Set(["pending","verified","needs_correction","rejected"]);
export async function reviewLearnerIntake(formData: FormData) {
  const { user } = await requireRole(["school_admin","platform_admin"]);
  const intakeId = String(formData.get("intakeId") ?? "");
  const status = String(formData.get("status") ?? "");
  const note = String(formData.get("note") ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(intakeId) || !INTAKE_STATUSES.has(status) || note.length > 500) {
    redirect("/dashboard/staff?error=Invalid%20learner%20review");
  }
  const supabase = await createClient();
  if (status === "verified") {
    const { data: intake, error: intakeError } = await supabase.from("learner_intakes").select("guardian_consent,guardian_exception_status").eq("id", intakeId).single();
    if (intakeError || !intake) redirect("/dashboard/staff?error=Learner%20registration%20not%20found");
    if (!intake.guardian_consent && intake.guardian_exception_status !== "approved") {
      redirect("/dashboard/staff?error=Guardian%20consent%20or%20an%20approved%20school%20exception%20is%20required%20before%20verification");
    }
  }
  const { error } = await supabase.from("learner_intakes").update({
    status, school_review_note: note || null, reviewed_by: user.id, reviewed_at: new Date().toISOString(),
  }).eq("id", intakeId);
  if (error) redirect(`/dashboard/staff?error=${encodeURIComponent(error.message)}`);
  await supabase.from("audit_logs").insert({
    actor_id: user.id, action: "learner_intake_reviewed", entity_type: "learner_intake",
    entity_id: intakeId, metadata: { status },
  });
  revalidatePath("/dashboard/staff");
  redirect("/dashboard/staff?success=Learner%20registration%20review%20saved");
}


export async function reviewGuardianException(formData: FormData) {
  const { user } = await requireRole(["school_admin", "platform_admin"]);
  const intakeId = String(formData.get("intakeId") ?? "");
  const decision = String(formData.get("decision") ?? "");
  const note = String(formData.get("note") ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(intakeId) || !["approved", "declined"].includes(decision) || note.length < 5 || note.length > 500) {
    redirect("/dashboard/staff?error=Provide%20a%20valid%20guardian%20exception%20decision%20and%20reason");
  }
  const supabase = await createClient();
  const { data, error } = await supabase.from("learner_intakes").update({
    guardian_exception_status: decision,
    guardian_exception_note: note,
    guardian_exception_reviewed_by: user.id,
    guardian_exception_reviewed_at: new Date().toISOString(),
  }).eq("id", intakeId).eq("guardian_consent", false).eq("guardian_exception_status", "requested").select("id").maybeSingle();
  if (error) redirect(`/dashboard/staff?error=${encodeURIComponent(error.message)}`);
  if (!data) redirect("/dashboard/staff?error=Guardian%20exception%20request%20not%20found%20or%20already%20reviewed");
  revalidatePath("/dashboard/staff");
  redirect(`/dashboard/staff?success=${decision === "approved" ? "Guardian%20exception%20approved" : "Guardian%20exception%20declined"}`);
}

export async function saveVerificationCriteria(formData: FormData) {
  const { user, profile } = await requireRole(["platform_admin", "school_admin"]);
  const schoolId = String(formData.get("schoolId") ?? "").trim();
  const rawRequired = String(formData.get("requiredDocuments") ?? "");
  const required = [...new Set(rawRequired.split("\n").map(v => v.trim()).filter(Boolean))];
  const maxMb = Number(formData.get("maxFileSizeMb") ?? 10);
  const requireConsent = formData.get("requireGuardianConsent") === "on";
  if (required.length > 20 || required.some(v => v.length > 80) || !Number.isInteger(maxMb) || maxMb < 1 || maxMb > 10) {
    redirect("/dashboard/staff?error=Check%20the%20verification%20criteria");
  }
  const supabase = await createClient();
  if (profile.role === "school_admin") {
    if (!/^[0-9a-f-]{36}$/i.test(schoolId)) redirect("/dashboard/staff?error=Choose%20your%20school");
    const { data: membership } = await supabase.from("school_staff").select("id")
      .eq("school_id", schoolId).eq("user_id", user.id).eq("active", true).eq("role", "school_admin").maybeSingle();
    if (!membership) redirect("/dashboard/staff?error=You%20cannot%20edit%20criteria%20for%20this%20school");
  } else if (schoolId && !/^[0-9a-f-]{36}$/i.test(schoolId)) {
    redirect("/dashboard/staff?error=Invalid%20school");
  }
  const scopeSchool = schoolId || null;
  const payload = {
    school_id: scopeSchool,
    required_document_types: required,
    allowed_mime_types: ["application/pdf", "image/jpeg", "image/png"],
    max_file_size_bytes: maxMb * 1024 * 1024,
    require_guardian_consent: requireConsent,
    active: true,
    updated_by: user.id,
    updated_at: new Date().toISOString(),
  };
  let existingQuery = supabase.from("zeroq_verification_criteria").select("id");
  existingQuery = scopeSchool ? existingQuery.eq("school_id", scopeSchool) : existingQuery.is("school_id", null);
  const { data: existing } = await existingQuery.maybeSingle();
  const result = existing
    ? await supabase.from("zeroq_verification_criteria").update(payload).eq("id", existing.id)
    : await supabase.from("zeroq_verification_criteria").insert(payload);
  if (result.error) redirect("/dashboard/staff?error=" + encodeURIComponent(result.error.message));
  revalidatePath("/dashboard/staff");
  redirect("/dashboard/staff?success=Verification%20criteria%20saved");
}

export async function confirmAdmission(formData: FormData) {
  const { user, profile } = await requireRole(["school_admin", "platform_admin"]);
  const applicationId = String(formData.get("applicationId") ?? "");
  const streamName = String(formData.get("streamName") ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(applicationId) || streamName.length < 1 || streamName.length > 80) {
    redirect("/dashboard/staff?error=Enter%20a%20valid%20stream%20before%20confirming");
  }
  const supabase = await createClient();
  const { data: app, error: appError } = await supabase.from("applications")
    .select("id,school_id,application_number,reserved_admission_number,verification_status")
    .eq("id", applicationId).single();
  if (appError || !app) redirect("/dashboard/staff?error=Application%20not%20found");
  if (profile.role === "school_admin") {
    const { data: membership } = await supabase.from("school_staff").select("id")
      .eq("school_id", app.school_id).eq("user_id", user.id).eq("active", true).eq("role", "school_admin").maybeSingle();
    if (!membership) redirect("/dashboard/staff?error=You%20cannot%20confirm%20this%20school%27s%20admission");
  }
  const admissionNumber = app.reserved_admission_number || app.application_number;
  if (!admissionNumber) redirect("/dashboard/staff?error=No%20reserved%20admission%20reference%20exists");
  const { data: submittedDocuments } = await supabase.from("application_documents")
    .select("id").eq("application_id", applicationId);
  if (!submittedDocuments?.length) redirect("/dashboard/staff?error=At%20least%20one%20document%20must%20be%20reviewed%20before%20admission");
  const { error: docsError } = await supabase.from("application_documents").update({
    status: "verified", reviewed_by: user.id, reviewed_at: new Date().toISOString(),
    review_note: "Confirmed by school officer",
  }).eq("application_id", applicationId);
  if (docsError) redirect("/dashboard/staff?error=" + encodeURIComponent(docsError.message));
  const { error } = await supabase.from("applications").update({
    status: "accepted", verification_status: "school_confirmed",
    admission_number: admissionNumber, stream_name: streamName,
    decision_note: "Admission confirmed by school officer.",
    reviewed_by: user.id, decision_at: new Date().toISOString(),
  }).eq("id", applicationId);
  if (error) redirect("/dashboard/staff?error=" + encodeURIComponent(error.message));
  await supabase.from("audit_logs").insert({
    actor_id: user.id, action: "admission_confirmed", entity_type: "application",
    entity_id: applicationId, metadata: { admission_number: admissionNumber, stream_name: streamName },
  });
  revalidatePath("/dashboard/staff");
  redirect("/dashboard/staff?success=Admission%20confirmed%20and%20number%20issued");
}

export async function saveMexAiBranding(formData: FormData) {
  const { user, profile } = await requireRole(["school_admin","platform_admin"]);
  const schoolId = String(formData.get("schoolId") ?? "");
  const agentName = String(formData.get("agentName") ?? "Mex AI").trim();
  const avatarUrl = String(formData.get("avatarUrl") ?? "").trim();
  const accentColor = String(formData.get("accentColor") ?? "#B8F135").trim();
  const greeting = String(formData.get("greeting") ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(schoolId) || agentName.length < 2 || agentName.length > 32 ||
      (avatarUrl && (!/^https:\/\//i.test(avatarUrl) || avatarUrl.length > 500)) ||
      !/^#[0-9a-fA-F]{6}$/.test(accentColor) || greeting.length > 180) {
    redirect("/dashboard/staff?tab=verification&error=Check%20the%20Mex%20AI%20profile%20fields");
  }
  const supabase = await createClient();
  if (profile.role === "school_admin") {
    const { data: membership } = await supabase.from("school_staff").select("id")
      .eq("user_id",user.id).eq("school_id",schoolId).eq("active",true).eq("role","school_admin").maybeSingle();
    if (!membership) redirect("/dashboard/staff?tab=verification&error=You%20can%20only%20customise%20Mex%20AI%20for%20your%20school");
  }
  const { error } = await supabase.from("school_ai_settings").upsert({
    school_id:schoolId, agent_name:agentName, avatar_url:avatarUrl||null,
    accent_color:accentColor, greeting:greeting||"I am reviewing admission documents for your school.",
    updated_by:user.id, updated_at:new Date().toISOString()
  },{onConflict:"school_id"});
  if (error) redirect("/dashboard/staff?tab=verification&error=Mex%20AI%20profile%20could%20not%20be%20saved");
  revalidatePath("/dashboard/staff");
  redirect("/dashboard/staff?tab=verification&success=Mex%20AI%20profile%20saved");
}
