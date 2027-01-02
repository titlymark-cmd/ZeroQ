import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "edge";
export const dynamic = "force-dynamic";

function toHex(bytes: ArrayBuffer) {
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
function constantTimeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}
async function verifySignature(rawBody: ArrayBuffer, signature: string, secret: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const digest = await crypto.subtle.sign("HMAC", key, rawBody);
  return constantTimeEqual(toHex(digest), signature.trim().toLowerCase());
}

export async function POST(request: Request) {
  const secret = process.env.CYZORA_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "Webhook is not configured." }, { status: 503 });
  const rawBody = await request.arrayBuffer();
  const signature = request.headers.get("X-Cyzora-Signature") || "";
  if (!signature || !(await verifySignature(rawBody, signature, secret))) {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
  }

  let event: any;
  try { event = JSON.parse(new TextDecoder().decode(rawBody)); }
  catch { return NextResponse.json({ error: "Invalid JSON." }, { status: 400 }); }

  const eventName = typeof event?.event === "string" ? event.event : "";
  if (eventName === "webhook.test") return NextResponse.json({ received: true, test: true });
  if (!["charge.succeeded", "charge.failed", "charge.expired"].includes(eventName)) {
    return NextResponse.json({ received: true, ignored: true });
  }
  const paymentId = event?.metadata?.payment_transaction_id;
  if (typeof paymentId !== "string" || !/^[0-9a-f-]{36}$/i.test(paymentId)) {
    return NextResponse.json({ error: "Missing payment transaction metadata." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: payment, error: readError } = await admin.from("payment_transactions")
    .select("id,application_id,amount,currency,status").eq("id", paymentId).maybeSingle();
  if (readError || !payment) return NextResponse.json({ error: "Payment transaction not found." }, { status: 404 });

  if (eventName === "charge.succeeded") {
    if (event?.account_ref !== "ZEROQ-ADM-" + payment.id ||
        event?.metadata?.application_id !== payment.application_id) {
      return NextResponse.json({ error: "Payment reference does not match this admission." }, { status: 409 });
    }
    const expectedCents = Math.round(Number(payment.amount) * 100);
    if (event.status !== "succeeded" || Number(event.amount) !== expectedCents || event.currency !== "KES") {
      return NextResponse.json({ error: "Payment amount, currency or status mismatch." }, { status: 409 });
    }
    if (!payment.application_id) return NextResponse.json({ error: "Admission application missing." }, { status: 409 });
    const { data: application, error: appError } = await admin.from("applications")
      .select("id,school_id").eq("id", payment.application_id).maybeSingle();
    if (appError || !application) return NextResponse.json({ error: "Admission application not found." }, { status: 404 });

    const providerReference = typeof event.reference === "string" ? event.reference :
      (typeof event.charge_id === "string" ? event.charge_id : null);
    const { error: updateError } = await admin.from("payment_transactions").update({
      status: "succeeded", provider_reference: providerReference,
      receipt_number: typeof event.mpesa_receipt === "string" ? event.mpesa_receipt : null,
      verified_at: new Date().toISOString(),
    }).eq("id", payment.id).neq("status", "succeeded");
    if (updateError) return NextResponse.json({ error: "Could not record payment." }, { status: 500 });

    const { error: settlementError } = await admin.from("school_admission_settlements").upsert({
      payment_transaction_id: payment.id, application_id: application.id, school_id: application.school_id,
      gross_admission_fee: 200, school_share_rate_bps: 1000, school_share_amount: 20, status: "accrued",
    }, { onConflict: "payment_transaction_id", ignoreDuplicates: true });
    if (settlementError) return NextResponse.json({ error: "Payment verified; school settlement posting will retry." }, { status: 500 });
    return NextResponse.json({ received: true, paid: true });
  }

  if (eventName === "charge.failed" && event.retryable === true) {
    return NextResponse.json({ received: true, retryable: true });
  }
  const { error } = await admin.from("payment_transactions").update({ status: "failed" })
    .eq("id", payment.id).eq("status", "pending");
  if (error) return NextResponse.json({ error: "Could not update payment status." }, { status: 500 });
  return NextResponse.json({ received: true, status: "failed" });
}
