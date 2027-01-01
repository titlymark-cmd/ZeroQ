import { createClient } from "@supabase/supabase-js";
import { getCloudflareContext } from "@opennextjs/cloudflare";

const CONSENT_VERSION = "2026-12-24-v1";

async function runtime() {
  const { env } = await getCloudflareContext({ async: true });
  const e = env as Record<string, string | undefined>;
  const url = e.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = e.SUPABASE_SERVICE_ROLE_KEY;
  const mobileSasaToken = e.MOBILESASA_API_KEY;
  if (!url || !serviceKey || !mobileSasaToken) {
    throw new Error("Guardian SMS service is not fully configured. Check the ZeroQ server secrets.");
  }
  return {
    e,
    supabase: createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }),
    mobileSasaToken,
  };
}

function normalizeKenyanPhone(value: string) {
  const digits = value.replace(/\D/g, "");
  if (/^0[17]\d{8}$/.test(digits)) return "+254" + digits.slice(1);
  if (/^254[17]\d{8}$/.test(digits)) return "+" + digits;
  if (/^\+254[17]\d{8}$/.test(value.trim())) return value.trim();
  throw new Error("Enter a valid Kenyan mobile number, for example 0712345678.");
}

async function codeHash(code: string, phone: string, intakeId: string, pepper: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pepper), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const data = new TextEncoder().encode([intakeId, phone, code].join(":"));
  const signature = await crypto.subtle.sign("HMAC", key, data);
  return Array.from(new Uint8Array(signature), b => b.toString(16).padStart(2, "0")).join("");
}

export async function sendGuardianOtp(input: {
  zeroqId: string; kjseaReference: string; guardianName: string;
  guardianRelationship: string; guardianPhone: string;
}) {
  const { e, supabase, mobileSasaToken } = await runtime();
  const phone = normalizeKenyanPhone(input.guardianPhone);
  const { data: saved, error: saveError } = await supabase.rpc("zeroq_add_guardian_contact", {
    p_zeroq_id: input.zeroqId,
    p_kjsea_reference: input.kjseaReference,
    p_guardian_name: input.guardianName,
    p_guardian_relationship: input.guardianRelationship,
    p_guardian_phone: phone,
  });
  if (saveError || !saved?.id) throw new Error(saveError?.message || "Could not save guardian details.");
  const intakeId = String(saved.id);

  const { count } = await supabase.from("guardian_sms_otps").select("id", { count: "exact", head: true })
    .eq("intake_id", intakeId).gte("created_at", new Date(Date.now() - 15 * 60_000).toISOString());
  if ((count ?? 0) >= 5) throw new Error("Too many code requests. Please wait 15 minutes before requesting another code.");

  const code = crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000;
  const otp = String(code).padStart(6, "0");
  const hash = await codeHash(otp, phone, intakeId, e.SUPABASE_SERVICE_ROLE_KEY!);
  const { data: otpRow, error: otpSaveError } = await supabase.from("guardian_sms_otps").insert({
    intake_id: intakeId, phone_e164: phone, code_hash: hash,
    expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
  }).select("id").single();
  if (otpSaveError || !otpRow) throw new Error("Could not prepare the verification code. Please try again.");

  const senderID = e.MOBILESASA_SENDER_ID || "MOBILESASA";
  const sms = await fetch("https://api.mobilesasa.com/v1/send/message", {
    method: "POST",
    headers: { Authorization: "Bearer " + mobileSasaToken, "Content-Type": "application/json" },
    body: JSON.stringify({
      senderID, phone,
      message: "Your ZeroQ guardian verification code is " + otp + ". It expires in 10 minutes. Do not share this code unless you are approving this learner's admission.",
    }),
  });
  const smsResult = await sms.json().catch(() => ({})) as { status?: boolean; responseCode?: string; message?: string; messageId?: string };
  if (!sms.ok || smsResult.status !== true) {
    await supabase.from("guardian_sms_otps").delete().eq("id", otpRow.id);
    const reason = smsResult.message || "Mobile Sasa did not accept the SMS.";
    throw new Error(reason + (smsResult.responseCode ? " (Mobile Sasa " + smsResult.responseCode + ")" : ""));
  }
  await supabase.from("guardian_sms_otps").update({ mobilesasa_message_id: smsResult.messageId ?? null }).eq("id", otpRow.id);
  return { intakeId, phone, messageId: smsResult.messageId ?? null };
}

export async function verifyGuardianOtp(input: {
  intakeId: string; phone: string; otp: string; signatureName: string; declarationVersion: string;
}) {
  const { e, supabase } = await runtime();
  const phone = normalizeKenyanPhone(input.phone);
  if (!/^[0-9]{6}$/.test(input.otp)) throw new Error("Enter the six-digit code sent to the guardian.");
  if (input.declarationVersion !== CONSENT_VERSION) throw new Error("The consent declaration has changed. Refresh and try again.");
  const hash = await codeHash(input.otp, phone, input.intakeId, e.SUPABASE_SERVICE_ROLE_KEY!);
  const { data, error } = await supabase.rpc("zeroq_verify_guardian_sms_otp", {
    p_intake_id: input.intakeId,
    p_phone_e164: phone,
    p_code_hash: hash,
    p_signature_name: input.signatureName,
    p_declaration_version: input.declarationVersion,
  });
  if (error || data !== true) throw new Error(error?.message || "Guardian verification could not be completed.");
  return true;
}
