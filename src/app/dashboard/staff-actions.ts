"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/supabase/require-user";

const REVIEW_STATUSES = new Set(["under_review", "needs_correction", "accepted", "waitlisted", "rejected"]);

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
  const { error } = await supabase.from("application_documents")
    .update({ status, review_note: note || null, reviewed_by: user.id, reviewed_at: new Date().toISOString() })
    .eq("id", documentId);
  if (error) redirect(`/dashboard/staff?error=${encodeURIComponent(error.message)}`);
  revalidatePath("/dashboard/staff");
  redirect("/dashboard/staff?success=Document%20review%20saved");
}

export async function createReportingSlot(formData: FormData) {
  await requireRole(["school_admin", "platform_admin"]);
  const schoolId = String(formData.get("schoolId") ?? "");
  const startsAt = String(formData.get("startsAt") ?? "");
  const endsAt = String(formData.get("endsAt") ?? "");
  const capacity = Number(formData.get("capacity"));
  const start = Date.parse(startsAt);
  const end = Date.parse(endsAt);
  if (!/^[0-9a-f-]{36}$/i.test(schoolId) || !Number.isFinite(start) || !Number.isFinite(end) ||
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
  await requireRole(["gate_officer", "school_admin"]);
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
  revalidatePath("/dashboard/staff");
  redirect("/dashboard/staff?success=Staff%20assignment%20saved");
}
