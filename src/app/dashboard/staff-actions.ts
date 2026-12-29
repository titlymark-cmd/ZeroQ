"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/supabase/require-user";

const REVIEW_STATUSES = new Set(["under_review", "needs_correction", "waitlisted", "rejected"]);

function normalizeDocumentType(value: string) {
  return value.toLowerCase().replace(/[_-]/g, " ").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
}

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
    .select("id,application_id")
    .eq("id", documentId)
    .single();
  if (readError || !document) redirect("/dashboard/staff?error=Document%20not%20found");

  const { data: application, error: appReadError } = await supabase.from("applications")
    .select("id,status,verification_status")
    .eq("id", document.application_id)
    .single();
  if (appReadError || !application) redirect("/dashboard/staff?error=Application%20not%20found");
  if (application.status === "accepted" || application.verification_status === "school_confirmed") {
    redirect("/dashboard/staff?error=Finalised%20admission%20documents%20cannot%20be%20changed%20without%20a%20formal%20reopening");
  }

  const { data: updated, error } = await supabase.from("application_documents")
    .update({ status, review_note: note || null, reviewed_by: user.id, reviewed_at: new Date().toISOString() })
    .eq("id", documentId)
    .select("id")
    .maybeSingle();
  if (error) redirect(`/dashboard/staff?error=${encodeURIComponent(error.message)}`);
  if (!updated) redirect("/dashboard/staff?error=Document%20could%20not%20be%20updated%20for%20this%20school");

  if (status === "rejected") {
    const { data: flagged, error: flagError } = await supabase.from("applications")
      .update({ status: "needs_correction", verification_status: "flagged" })
      .eq("id", document.application_id)
      .select("id")
      .maybeSingle();
    if (flagError || !flagged) redirect("/dashboard/staff?error=Document%20was%20rejected%20but%20the%20application%20could%20not%20be%20flagged");
  }
  await supabase.from("audit_logs").insert({
    actor_id: user.id, action: status === "verified" ? "application_document_verified" : "application_document_rejected",
    entity_type: "application_document", entity_id: documentId,
    metadata: { application_id: document.application_id, status, note: note || null },
  });
  revalidatePath("/dashboard/staff");
  revalidatePath("/dashboard");
  redirect(`/dashboard/staff?success=${status === "verified" ? "Document%20review%20saved" : "Document%20rejected%20and%20returned%20for%20correction"}`);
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
    .select("id,school_id,learner_id,application_number,reserved_admission_number,verification_status,status")
    .eq("id", applicationId).single();
  if (appError || !app) redirect("/dashboard/staff?error=Application%20not%20found");
  if (app.status === "accepted" || app.verification_status === "school_confirmed") {
    redirect("/dashboard/staff?error=This%20admission%20has%20already%20been%20confirmed");
  }
  if (!["submitted", "under_review", "needs_correction"].includes(app.status)) {
    redirect("/dashboard/staff?error=Only%20submitted%20applications%20can%20be%20confirmed");
  }
  if (profile.role === "school_admin") {
    const { data: membership } = await supabase.from("school_staff").select("id")
      .eq("school_id", app.school_id).eq("user_id", user.id).eq("active", true).eq("role", "school_admin").maybeSingle();
    if (!membership) redirect("/dashboard/staff?error=You%20cannot%20confirm%20this%20school%27s%20admission");
  }

  if (!app.learner_id) {
    redirect("/dashboard/staff?error=This%20application%20is%20not%20linked%20to%20a%20verified%20guardian%20account%20and%20learner%20profile");
  }
  if (app.verification_status !== "provisionally_verified") {
    redirect("/dashboard/staff?error=Complete%20the%20initial%20document%20checks%20and%20resolve%20all%20flags%20before%20confirming");
  }

  const { data: learner, error: learnerError } = await supabase.from("learners")
    .select("id,consent_at")
    .eq("id", app.learner_id)
    .single();
  if (learnerError || !learner) redirect("/dashboard/staff?error=Learner%20profile%20not%20found");

  const [{ data: schoolCriteria }, { data: defaultCriteria }] = await Promise.all([
    supabase.from("zeroq_verification_criteria")
      .select("required_document_types,require_guardian_consent")
      .eq("school_id", app.school_id).eq("active", true).maybeSingle(),
    supabase.from("zeroq_verification_criteria")
      .select("required_document_types,require_guardian_consent")
      .is("school_id", null).eq("active", true).maybeSingle(),
  ]);
  const criteria = schoolCriteria ?? defaultCriteria;
  const requiredDocuments: string[] = criteria?.required_document_types ?? ["Official Grade 10 Admission Letter", "KJSEA Performance Report", "Birth Certificate"];
  if (criteria?.require_guardian_consent !== false && !learner.consent_at) {
    redirect("/dashboard/staff?error=Guardian%20consent%20must%20be%20recorded%20before%20admission");
  }

  const { data: submittedDocuments, error: docsError } = await supabase.from("application_documents")
    .select("id,document_type,status,created_at")
    .eq("application_id", applicationId)
    .order("created_at", { ascending: false });
  if (docsError) redirect("/dashboard/staff?error=" + encodeURIComponent(docsError.message));
  if (!submittedDocuments?.length) redirect("/dashboard/staff?error=Upload%20and%20review%20the%20required%20documents%20before%20admission");

  const latestByType = new Map<string, { id: string; document_type: string; status: string }>();
  for (const document of submittedDocuments) {
    const key = normalizeDocumentType(document.document_type);
    if (!latestByType.has(key)) latestByType.set(key, document);
  }
  const missingOrUnverified = requiredDocuments.filter(type => latestByType.get(normalizeDocumentType(type))?.status !== "verified");
  const latestDocuments = [...latestByType.values()];
  const notReviewed = latestDocuments.filter(document => document.status !== "verified");
  if (missingOrUnverified.length) {
    redirect("/dashboard/staff?error=" + encodeURIComponent("Required documents not yet verified: " + missingOrUnverified.join(", ")));
  }
  if (notReviewed.length) {
    redirect("/dashboard/staff?error=Every%20latest%20uploaded%20document%20must%20be%20individually%20reviewed%20before%20admission");
  }

  const admissionNumber = app.reserved_admission_number || app.application_number;
  if (!admissionNumber) redirect("/dashboard/staff?error=No%20reserved%20admission%20reference%20exists");
  const { data: confirmed, error } = await supabase.from("applications").update({
    status: "accepted", verification_status: "school_confirmed",
    admission_number: admissionNumber, stream_name: streamName,
    decision_note: "Admission confirmed after individual document review.",
    reviewed_by: user.id, decision_at: new Date().toISOString(),
  }).eq("id", applicationId).select("id").maybeSingle();
  if (error) redirect("/dashboard/staff?error=" + encodeURIComponent(error.message));
  if (!confirmed) redirect("/dashboard/staff?error=Admission%20could%20not%20be%20confirmed%20for%20this%20school");

  await supabase.from("audit_logs").insert({
    actor_id: user.id, action: "admission_confirmed", entity_type: "application",
    entity_id: applicationId, metadata: { admission_number: admissionNumber, stream_name: streamName, verified_documents: latestDocuments.length },
  });
  revalidatePath("/dashboard/staff");
  revalidatePath("/dashboard");
  redirect("/dashboard/staff?success=Admission%20confirmed%20after%20document%20review");
}