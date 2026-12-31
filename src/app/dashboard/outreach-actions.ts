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

export async function sendSchoolOutreach(messageTemplate: string, confirmed: boolean) {
  const { user } = await requireRole(["platform_admin"]);
  if (!confirmed) return { ok: false, message: "Confirm that these are authorised institutional contacts before sending." };
  const template = messageTemplate.trim();
  if (template.length < 20 || template.length > 1000 || !template.includes("{{school_name}}")) {
    return { ok: false, message: "Message must be 20–1,000 characters and include {{school_name}} for personalisation." };
  }
  const mobileSasaKey = process.env.MOBILESASA_API_KEY ?? process.env.MOBILESASA_TOKEN;
  const mobileSasaSender = process.env.MOBILESASA_SENDER_ID;
  if (!mobileSasaKey || !mobileSasaSender) {
    return { ok: false, message: "MobileSasa is not configured on this Cloudflare deployment. Check the MOBILESASA_API_KEY and MOBILESASA_SENDER_ID secret bindings." };
  }
  const db = adminDb();
  const { data: recentTests, error: testAuditError } = await db.from("audit_logs")
    .select("id,metadata").eq("actor_id", user.id).eq("action", "school_outreach_test_sms")
    .gte("created_at", new Date(Date.now() - 30 * 60 * 1000).toISOString()).limit(20);
  if (testAuditError) return { ok: false, message: "Could not verify the required test-send audit record. Bulk sending is blocked." };
  if (!recentTests?.some((entry: any) => entry.metadata?.provider_accepted === true)) {
    return { ok: false, message: "Send and confirm one successful test SMS first. Bulk outreach remains locked until the test is accepted." };
  }
  const { data: contacts, error } = await db.from("school_outreach_contacts")
    .select("id,school_name,phone").eq("opted_out", false).neq("sms_status", "accepted")
    .order("created_at", { ascending: true }).limit(20);
  if (error) return { ok: false, message: `Could not load recipients: ${error.message}` };
  if (!contacts?.length) return { ok: false, message: "There are no eligible unsent contacts in the list." };

  let accepted = 0;
  let failed = 0;
  const errors: string[] = [];
  for (const contact of contacts) {
  const message = template.replace(/{{\s*school_name\s*}}/g, contact.school_name);
    try {
      const response = await fetch("https://api.mobilesasa.com/v1/send/message", {
        method: "POST",
        headers: { Authorization: `Bearer ${mobileSasaKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ senderID: mobileSasaSender, phone: contact.phone, message }),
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
  await db.from("school_outreach_campaign_logs").insert({
    created_by: user.id, message_template: template, total_recipients: contacts.length,
    accepted_count: accepted, failed_count: failed,
  });
  await db.from("audit_logs").insert({
    actor_id: user.id, action: "school_outreach_campaign_sent", entity_type: "school_outreach_campaign",
    metadata: { total: contacts.length, accepted, failed },
  });
  return { ok: true, message: `Provider accepted ${accepted} of ${contacts.length} messages; ${failed} failed. Acceptance is not handset delivery confirmation. ${contacts.length === 20 ? "This safe batch reached its 20-recipient limit; review results before sending another batch." : ""}`, errors: errors.slice(0, 8) };
}


export async function sendSingleTestSms(contactId: string, messageTemplate: string, confirmed: boolean) {
  const { user } = await requireRole(["platform_admin"]);
  if (!confirmed) return { ok: false, message: "Confirm the single test recipient before sending." };
  if (!contactId || contactId.length > 100) return { ok: false, message: "Choose one valid test contact." };
  const template = messageTemplate.trim();
  if (template.length < 1 || template.length > 1000 || !template.includes("{{school_name}}")) {
    return { ok: false, message: "Message must be 1–1,000 characters and include {{school_name}}." };
  }
  const mobileSasaKey = process.env.MOBILESASA_API_KEY ?? process.env.MOBILESASA_TOKEN;
  const mobileSasaSender = process.env.MOBILESASA_SENDER_ID;
  if (!mobileSasaKey || !mobileSasaSender) return { ok: false, message: "MobileSasa is not configured. Check the Cloudflare API-key and sender-ID bindings." };
  const db = adminDb();
  const { data: contact, error } = await db.from("school_outreach_contacts")
    .select("id,school_name,phone,opted_out").eq("id", contactId).maybeSingle();
  if (error || !contact) return { ok: false, message: "The selected contact could not be found." };
  if (contact.opted_out) return { ok: false, message: "This contact has opted out and cannot receive a test SMS." };
  const message = template.replace(/{{\s*school_name\s*}}/g, contact.school_name);
  try {
    const response = await fetch("https://api.mobilesasa.com/v1/send/message", {
      method: "POST",
      headers: { Authorization: `Bearer ${mobileSasaKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ senderID: mobileSasaSender, phone: contact.phone, message }),
      cache: "no-store",
    });
    const body: any = await response.json().catch(() => ({}));
    const ok = response.ok && body?.status !== false;
    await db.from("audit_logs").insert({
      actor_id: user.id, action: "school_outreach_test_sms", entity_type: "school_outreach_contact",
      entity_id: contact.id, metadata: { provider_accepted: ok, provider_message: String(body?.message ?? response.statusText).slice(0, 300) },
    });
    return { ok, message: ok ? `MobileSasa accepted the test SMS for ${contact.school_name}. Check the recipient handset for delivery.` : `MobileSasa rejected the test SMS: ${String(body?.message ?? response.statusText).slice(0, 300)}` };
  } catch (err) {
    const detail = err instanceof Error ? err.message : "Network error";
    return { ok: false, message: `MobileSasa request failed: ${detail}` };
  }
}