"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { requireRole } from "@/lib/supabase/require-user";

function redirectInviteError(message: string, tab = "access"): never {
  redirect(`/dashboard/staff?tab=${tab}&error=${encodeURIComponent(message)}`);
}

function normalizeKenyanPhone(value: string) {
  const phone = value.replace(/[\s()-]/g, "");
  if (/^0[17]\d{8}$/.test(phone)) return `+254${phone.slice(1)}`;
  if (/^254[17]\d{8}$/.test(phone)) return `+${phone}`;
  if (/^\+254[17]\d{8}$/.test(phone)) return phone;
  return null;
}

export async function sendSchoolInvitation(formData: FormData) {
  const { user, profile } = await requireRole(["platform_admin", "school_admin"]);
  const schoolId = String(formData.get("schoolId") ?? "");
  const contactName = String(formData.get("contactName") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const phone = normalizeKenyanPhone(String(formData.get("phone") ?? ""));
  const role = String(formData.get("role") ?? "school_admin");
  const channel = String(formData.get("channel") ?? "email");
  const confirmed = formData.get("confirmSend") === "on";
  const validId = /^[0-9a-f-]{36}$/i.test(schoolId);
  if (!confirmed) redirectInviteError("Tick the confirmation box before sending this invitation.", profile.role === "school_admin" ? "staff" : "access");
  if (!validId || contactName.length < 2 || contactName.length > 120 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !phone ||
      !["school_admin", "teacher", "gate_officer"].includes(role) ||
      !["both", "email", "sms"].includes(channel)) {
    redirectInviteError("Check the school, contact details and delivery method. Use a valid Kenyan mobile number.", profile.role === "school_admin" ? "staff" : "access");
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://zeroq.titlymark.workers.dev";
  const mobileSasaToken = process.env.MOBILESASA_TOKEN ?? process.env.MOBILESASA_API_KEY;
  const wantsEmail = channel === "both" || channel === "email";
  const wantsSms = channel === "both" || channel === "sms";
  if (!supabaseUrl || !serviceKey) redirectInviteError("Server setup is missing the Supabase admin key. No invitation was sent.", profile.role === "school_admin" ? "staff" : "access");

  const admin = createAdminClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  if (profile.role === "school_admin") {
    if (role !== "teacher" || channel !== "sms") redirectInviteError("School administrators can invite teachers by SMS only.", profile.role === "school_admin" ? "staff" : "access");
    const { data: membership } = await admin.from("school_staff").select("id")
      .eq("school_id", schoolId).eq("user_id", user.id).eq("role", "school_admin").eq("active", true).maybeSingle();
    if (!membership) redirectInviteError("You can only invite teachers to a school you administer.", profile.role === "school_admin" ? "staff" : "access");
  }

  const { data: school, error: schoolError } = await admin.from("schools")
    .select("id,name,is_active").eq("id", schoolId).maybeSingle();
  if (schoolError) {
    console.error("[ZeroQ] Invitation school lookup failed:", { code: schoolError.code, message: schoolError.message });
    redirectInviteError("ZeroQ could not verify this school against its configured database. No invitation was sent. Please contact the platform administrator.", profile.role === "school_admin" ? "staff" : "access");
  }
  if (!school) {
    redirectInviteError("This school could not be found in the invitation service database. No invitation was sent.", profile.role === "school_admin" ? "staff" : "access");
  }
  if (!school.is_active) {
    redirectInviteError("This school is currently inactive. Ask a ZeroQ platform administrator to activate it before inviting staff.", profile.role === "school_admin" ? "staff" : "access");
  }

  const { data: invitation, error: insertError } = await admin.from("school_invitations").insert({
    school_id: schoolId, contact_name: contactName, email, phone, role,
    invited_by: user.id, status: "pending",
    expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
  }).select("id").single();
  if (insertError || !invitation) {
    redirectInviteError(insertError?.message ?? "Could not create the invitation record.", profile.role === "school_admin" ? "staff" : "access");
  }

  const acceptPath = `/school-invitation/accept?invite=${invitation.id}`;
  const redirectTo = `${appUrl}/auth/callback?next=${encodeURIComponent(acceptPath)}`;
  const linkOptions = {
    redirectTo,
    data: { full_name: contactName, phone, account_type: "school_staff_invite" },
  };
  let { data: generated, error: linkError } = await admin.auth.admin.generateLink({
    type: "invite", email, options: linkOptions,
  });
  // A representative may already have a ZeroQ account. In that case issue a one-time sign-in link,
  // then the same invitation acceptance flow assigns the school-specific role.
  if (linkError?.message.toLowerCase().includes("already") || linkError?.message.toLowerCase().includes("registered")) {
    const existing = await admin.auth.admin.generateLink({ type: "magiclink", email, options: linkOptions });
    generated = existing.data;
    linkError = existing.error;
  }
  if (linkError || !generated?.properties?.action_link) {
    await admin.from("school_invitations").update({ status: "failed", last_delivery_error: linkError?.message ?? "Invite link generation failed" }).eq("id", invitation.id);
    redirectInviteError(linkError?.message ?? "Could not generate the secure invitation link.", profile.role === "school_admin" ? "staff" : "access");
  }

  const emailActionLink = generated.properties.action_link;
  let smsActionLink = emailActionLink;
  const failures: string[] = [];
  if (wantsEmail && wantsSms) {
    const smsLink = await admin.auth.admin.generateLink({
      type: "magiclink", email, options: { redirectTo },
    });
    if (smsLink.error || !smsLink.data?.properties?.action_link) {
      failures.push(`SMS link: ${smsLink.error?.message ?? "could not create a separate SMS activation link"}`);
      smsActionLink = "";
    } else {
      smsActionLink = smsLink.data.properties.action_link;
    }
  }
  let emailSentAt: string | null = null;
  let smsSentAt: string | null = null;
  let smsMessageId: string | null = null;

  if (wantsEmail) {
    if (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL) {
      failures.push("Email: configure RESEND_API_KEY and a verified RESEND_FROM_EMAIL in Vercel");
    } else try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: process.env.RESEND_FROM_EMAIL,
          reply_to: "titlymark@gmail.com",
          to: [email],
          subject: `Your ZeroQ school access invitation — ${school.name}`,
          html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#17251e"><h2>Welcome to ZeroQ</h2><p>Hello ${contactName.replace(/[&<>"]/g, "")},</p><p>You have been invited to set up your ${role.replaceAll("_", " ")} account for <b>${school.name.replace(/[&<>"]/g, "")}</b>.</p><p>This invitation link expires in 7 days and can only be used by the invited email address.</p><p><a href="${emailActionLink}" style="display:inline-block;background:#a7f3d0;color:#062d20;padding:14px 22px;border-radius:10px;text-decoration:none;font-weight:bold">Activate school account</a></p><p>If you were not expecting this invitation, you can ignore this message.</p><p>ZeroQ Admissions</p></div>`,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) failures.push(`Email: ${body?.message ?? response.statusText}`);
      else emailSentAt = new Date().toISOString();
    } catch (error) {
      failures.push(`Email: ${error instanceof Error ? error.message : "delivery failed"}`);
    }
  }

  if (wantsSms) {
    if (!mobileSasaToken || !process.env.MOBILESASA_SENDER_ID) {
      failures.push("SMS: MobileSasa business activation and sender configuration are still pending");
    } else try {
      const response = await fetch("https://api.mobilesasa.com/v1/send/message", {
        method: "POST",
        headers: { Authorization: `Bearer ${mobileSasaToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          senderID: process.env.MOBILESASA_SENDER_ID,
          phone,
          message: `ZeroQ: You are invited to set up ${role.replaceAll("_", " ")} access for ${school.name}. Activate securely: ${smsActionLink} (expires in 7 days).`,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || body?.status === false) failures.push(`SMS: ${body?.message ?? response.statusText}`);
      else { smsSentAt = new Date().toISOString(); smsMessageId = body?.messageId ?? null; }
    } catch (error) {
      failures.push(`SMS: ${error instanceof Error ? error.message : "delivery failed"}`);
    }
  }

  const delivered = Boolean(emailSentAt || smsSentAt);
  const { data: savedInvitation, error: saveDeliveryError } = await admin.from("school_invitations").update({
    status: delivered ? "pending" : "failed",
    email_sent_at: emailSentAt,
    sms_sent_at: smsSentAt,
    sms_message_id: smsMessageId,
    last_delivery_error: failures.length ? failures.join(" | ").slice(0, 1000) : null,
  }).eq("id", invitation.id).select("id").single();
  if (saveDeliveryError || !savedInvitation) {
    console.error("[ZeroQ] Invitation delivery status could not be saved:", saveDeliveryError);
    redirectInviteError(delivered
      ? "The delivery provider accepted the message, but ZeroQ could not save its delivery status. Check the invitation record before retrying."
      : "ZeroQ could not save the failed delivery status. No message was confirmed as sent.", profile.role === "school_admin" ? "staff" : "access");
  }
  await admin.from("audit_logs").insert({
    actor_id: user.id, action: "school_invitation_created", entity_type: "school_invitation",
    entity_id: invitation.id, metadata: { school_id: schoolId, email, role, email_sent: Boolean(emailSentAt), sms_sent: Boolean(smsSentAt) },
  });

  if (!delivered) redirectInviteError(`Invitation created but NOT delivered. ${failures.join(" | ") || "No delivery channel accepted the message."}`, profile.role === "school_admin" ? "staff" : "access");
  revalidatePath("/dashboard/staff");
  const status = failures.length ? "Invitation%20sent%20through%20one%20channel%3B%20the%20other%20channel%20needs%20attention" : "School%20activation%20invitation%20sent";
  redirect(`/dashboard/staff?tab=${profile.role === "school_admin" ? "staff" : "access"}&success=${status}`);
}
