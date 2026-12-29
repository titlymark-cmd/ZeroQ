"use server";

import { createClient as createAdminClient } from "@supabase/supabase-js";
import { requireRole } from "@/lib/supabase/require-user";

function adminDb() {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("Server-side Supabase admin configuration is missing.");
  return createAdminClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

function normalizePhone(value: string) {
  const cleaned = value.replace(/[\s()-]/g, "");
  if (/^0[17]\d{8}$/.test(cleaned)) return `+254${cleaned.slice(1)}`;
  if (/^254[17]\d{8}$/.test(cleaned)) return `+${cleaned}`;
  if (/^\+254[17]\d{8}$/.test(cleaned)) return cleaned;
  return null;
}

export async function importSchoolContacts(raw: string) {
  await requireRole(["platform_admin"]);
  if (!raw || raw.length > 250_000) return { ok: false, message: "Paste a valid vCard list (maximum 250 KB)." };
  const blocks = raw.split(/BEGIN:VCARD/i).slice(1);
  const rows: { school_name: string; phone: string; category: string; verification_status: string }[] = [];
  let invalid = 0;
  for (const block of blocks) {
    const nameLine = block.match(/^\s*FN(?:;[^:]*)?:(.*)$/im)?.[1]?.trim();
    const phoneLine = block.match(/^\s*TEL(?:;[^:]*)?:(.*)$/im)?.[1]?.trim();
    if (!nameLine || !phoneLine) { invalid++; continue; }
    const schoolName = nameLine.replace(/\\,/g, ",").replace(/\\;/g, ";").replace(/\\n/gi, " ").replace(/\s+/g, " ").trim();
    const phone = normalizePhone(phoneLine);
    if (!phone || schoolName.length < 2 || schoolName.length > 180) { invalid++; continue; }
    const category = /\bC1\b/i.test(schoolName) ? "C1 National" : /\bC2\b/i.test(schoolName) ? "C2 Extra County" : "Unclassified";
    const cleanName = schoolName.replace(/\s+C[12]\s+(National|Extra County).*$/i, "").trim();
    rows.push({ school_name: cleanName, phone, category, verification_status: "pending" });
  }
  if (!rows.length) return { ok: false, message: "No valid vCards found. Each contact needs FN and TEL fields." };
  const db = adminDb();
  let inserted = 0;
  for (let i = 0; i < rows.length; i += 100) {
    const batch = rows.slice(i, i + 100);
    const { data, error } = await db.from("school_outreach_contacts").upsert(batch, { onConflict: "school_name,phone", ignoreDuplicates: true }).select("id");
    if (error) return { ok: false, message: `Import stopped: ${error.message}. ${inserted} records imported before the error.` };
    inserted += data?.length ?? 0;
  }
  const { count } = await db.from("school_outreach_contacts").select("id", { count: "exact", head: true });
  return { ok: true, message: `Import complete. ${inserted} new contacts saved; ${rows.length - inserted} were already present; ${invalid} entries were skipped. Total saved contacts: ${count ?? "—"}.` };
}

export async function setSchoolContactVerified(contactId: string) {
  const { user } = await requireRole(["platform_admin"]);
  if (!/^[0-9a-f-]{36}$/i.test(contactId)) return { ok: false, message: "Invalid contact record." };
  const db = adminDb();
  const { data, error } = await db.from("school_outreach_contacts")
    .update({ verification_status: "verified" })
    .eq("id", contactId)
    .eq("verification_status", "pending")
    .select("id,school_name,opted_out")
    .maybeSingle();
  if (error) return { ok: false, message: `Could not verify contact: ${error.message}` };
  if (!data) return { ok: false, message: "This contact is no longer pending verification. Refresh the directory." };
  const { error: auditError } = await db.from("audit_logs").insert({
    actor_id: user.id, action: "school_outreach_contact_verified", entity_type: "school_outreach_contact",
    entity_id: data.id, metadata: { school_name: data.school_name, opted_out: data.opted_out },
  });
  if (auditError) console.error("[ZeroQ] Contact verification audit failed:", auditError.message);
  return { ok: true, message: data.opted_out ? "Contact verified, but it remains opted out and cannot receive SMS." : "Contact verified. It is now eligible for review before outreach." };
}

export async function optOutSchoolContact(contactId: string) {
  const { user } = await requireRole(["platform_admin"]);
  if (!/^[0-9a-f-]{36}$/i.test(contactId)) return { ok: false, message: "Invalid contact record." };
  const db = adminDb();
  const { data, error } = await db.from("school_outreach_contacts")
    .update({ opted_out: true })
    .eq("id", contactId)
    .eq("opted_out", false)
    .select("id,school_name")
    .maybeSingle();
  if (error) return { ok: false, message: `Could not update opt-out status: ${error.message}` };
  if (!data) return { ok: false, message: "This contact is already opted out or no longer exists." };
  const { error: auditError } = await db.from("audit_logs").insert({
    actor_id: user.id, action: "school_outreach_contact_opted_out", entity_type: "school_outreach_contact",
    entity_id: data.id, metadata: { school_name: data.school_name },
  });
  if (auditError) console.error("[ZeroQ] Contact opt-out audit failed:", auditError.message);
  return { ok: true, message: "Contact opted out and excluded from future outreach." };
}

export async function sendSchoolOutreach(messageTemplate: string, confirmed: boolean) {
  const { user } = await requireRole(["platform_admin"]);
  if (!confirmed) return { ok: false, message: "Confirm that these are authorised institutional contacts before sending." };
  const template = messageTemplate.trim();
  if (template.length < 20 || template.length > 1000 || !template.includes("{{school_name}}")) {
    return { ok: false, message: "Message must be 20–1,000 characters and include {{school_name}} for personalisation." };
  }
  const mobileSasaToken = process.env.MOBILESASA_TOKEN ?? process.env.MOBILESASA_API_KEY;
  if (!mobileSasaToken || !process.env.MOBILESASA_SENDER_ID) {
    return { ok: false, message: "MobileSasa is not configured. Add MOBILESASA_API_KEY (or MOBILESASA_TOKEN) and MOBILESASA_SENDER_ID to Vercel production environment variables." };
  }
  const db = adminDb();
  const { data: contacts, error } = await db.from("school_outreach_contacts")
    .select("id,school_name,phone")
    .eq("verification_status", "verified")
    .eq("opted_out", false)
    .eq("sms_status", "not_sent")
    .order("created_at", { ascending: true }).limit(300);
  if (error) return { ok: false, message: `Could not load verified recipients: ${error.message}` };
  if (!contacts?.length) return { ok: false, message: "No verified, non-opted-out contacts are ready. Verify each school contact before sending." };

  let accepted = 0;
  let failed = 0;
  const errors: string[] = [];
  for (const contact of contacts) {
    const { data: claimed, error: claimError } = await db.from("school_outreach_contacts")
      .update({ sms_status: "sending", last_sms_at: new Date().toISOString(), last_sms_error: null })
      .eq("id", contact.id)
      .eq("verification_status", "verified")
      .eq("opted_out", false)
      .eq("sms_status", "not_sent")
      .select("id")
      .maybeSingle();
    if (claimError) {
      failed++;
      errors.push(`${contact.school_name}: Could not reserve recipient: ${claimError.message}`);
      continue;
    }
    if (!claimed) continue;
    const message = template.replace(/{{\s*school_name\s*}}/g, contact.school_name);
    try {
      const response = await fetch("https://api.mobilesasa.com/v1/send/message", {
        method: "POST",
        headers: { Authorization: `Bearer ${mobileSasaToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ senderID: process.env.MOBILESASA_SENDER_ID, phone: contact.phone, message }),
        cache: "no-store",
      });
      const body: any = await response.json().catch(() => ({}));
      const ok = response.ok && body?.status !== false;
      await db.from("school_outreach_contacts").update({
        sms_status: ok ? "accepted" : "failed",
        last_sms_at: new Date().toISOString(),
        last_sms_error: ok ? null : String(body?.message ?? response.statusText).slice(0, 500),
      }).eq("id", contact.id);
      if (ok) accepted++;
      else { failed++; errors.push(`${contact.school_name}: ${body?.message ?? response.statusText}`); }
    } catch (err) {
      failed++;
      const message = err instanceof Error ? err.message : "Network error";
      await db.from("school_outreach_contacts").update({ sms_status: "failed", last_sms_at: new Date().toISOString(), last_sms_error: message.slice(0, 500) }).eq("id", contact.id);
      errors.push(`${contact.school_name}: ${message}`);
    }
  }
  const attempted = accepted + failed;
  const { error: campaignLogError } = await db.from("school_outreach_campaign_logs").insert({
    created_by: user.id, message_template: template, total_recipients: attempted,
    accepted_count: accepted, failed_count: failed,
  });
  const { error: auditError } = await db.from("audit_logs").insert({
    actor_id: user.id, action: "school_outreach_campaign_sent", entity_type: "school_outreach_campaign",
    metadata: { total: attempted, accepted, failed },
  });
  if (campaignLogError) console.error("[ZeroQ] Outreach campaign log failed:", campaignLogError.message);
  if (auditError) console.error("[ZeroQ] Outreach audit log failed:", auditError.message);
  return { ok: true, message: `Provider accepted ${accepted} of ${attempted} verified messages; ${failed} failed. Acceptance is not handset delivery confirmation. ${attempted === 300 ? "The batch limit was reached; review remaining verified contacts before sending again." : ""}`, errors: errors.slice(0, 8) };
}
