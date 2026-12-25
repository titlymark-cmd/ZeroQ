type VerificationFinding = { code: string; label: string; detail: string; severity: "blocking" | "review" };

export async function runRulesVerification(supabase: any, applicationId: string) {
  const { data: application, error: appError } = await supabase.from("applications")
    .select("id,school_id,learner_id,application_number").eq("id", applicationId).single();
  if (appError || !application) throw new Error("Application could not be loaded for verification.");
  const [{ data: documents, error: docsError }, { data: schoolCriteria }, { data: defaultCriteria }] = await Promise.all([
    supabase.from("application_documents").select("id,document_type,mime_type,file_size_bytes,status").eq("application_id", applicationId),
    supabase.from("zeroq_verification_criteria").select("*").eq("school_id", application.school_id).eq("active", true).maybeSingle(),
    supabase.from("zeroq_verification_criteria").select("*").is("school_id", null).eq("active", true).maybeSingle(),
  ]);
  if (docsError) throw new Error("Application documents could not be checked.");
  const criteria = schoolCriteria ?? defaultCriteria;
  const required: string[] = criteria?.required_document_types ?? ["Birth Certificate", "KJSEA Assessment Report"];
  const allowed: string[] = criteria?.allowed_mime_types ?? ["application/pdf", "image/jpeg", "image/png"];
  const maxBytes = Number(criteria?.max_file_size_bytes ?? 10485760);
  const findings: VerificationFinding[] = [];
  const uploaded = (documents ?? []) as any[];
  const normalise = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  if (!uploaded.length) findings.push({ code: "NO_DOCUMENTS", label: "Documents missing", detail: "Upload the required admission documents.", severity: "blocking" });
  for (const requiredType of required) if (!uploaded.some(doc => normalise(doc.document_type) === normalise(requiredType))) {
    findings.push({ code: "MISSING_DOCUMENT", label: requiredType, detail: requiredType + " has not been uploaded.", severity: "blocking" });
  }
  for (const doc of uploaded) {
    if (!doc.mime_type || !allowed.includes(doc.mime_type)) findings.push({ code: "UNSUPPORTED_FILE", label: doc.document_type, detail: "Replace this file with an accepted PDF, JPG or PNG.", severity: "blocking" });
    if (Number(doc.file_size_bytes ?? 0) > maxBytes) findings.push({ code: "FILE_TOO_LARGE", label: doc.document_type, detail: "This file exceeds the school's upload size limit.", severity: "blocking" });
    if (doc.status === "rejected") findings.push({ code: "PREVIOUSLY_REJECTED", label: doc.document_type, detail: "A school officer previously rejected this document.", severity: "review" });
  }
  if (criteria?.require_guardian_consent && application.learner_id) {
    const { data: learner } = await supabase.from("learners").select("consent_at").eq("id", application.learner_id).maybeSingle();
    if (!learner?.consent_at) findings.push({ code: "CONSENT_MISSING", label: "Guardian consent", detail: "Guardian consent is not recorded.", severity: "blocking" });
  }
  const outcome = findings.length ? "flagged" : "provisionally_verified";
  const message = outcome === "provisionally_verified"
    ? "Your documents passed ZeroQ's initial completeness checks. Your application is provisionally verified and awaits the school's final confirmation."
    : "Your application needs attention: " + findings.map(f => f.detail).join(" ") + " Upload corrected documents where resubmission is available, or present originals at the school.";
  const { error: runError } = await supabase.from("zeroq_verification_runs").upsert({
    application_id: applicationId, engine_version: "rules-v1", outcome, findings,
    student_message: message, processed_at: new Date().toISOString(),
  }, { onConflict: "application_id" });
  if (runError) throw new Error("Verification result could not be saved.");
  const { error: updateError } = await supabase.from("applications").update({
    verification_status: outcome, reserved_admission_number: application.application_number,
    verified_at: outcome === "provisionally_verified" ? new Date().toISOString() : null,
  }).eq("id", applicationId);
  if (updateError) throw new Error("Application verification status could not be updated.");
  await supabase.from("audit_logs").insert({
    actor_id: null, action: "rules_verification_completed", entity_type: "application",
    entity_id: applicationId, metadata: { outcome, finding_count: findings.length, engine_version: "rules-v1" },
  });
  return { outcome, findings, message };
}
