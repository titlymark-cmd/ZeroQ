import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { applyVerifiedCyzoraCharge } from "@/lib/cyzora/settlement";

export const dynamic = "force-dynamic";

function toHex(bytes: ArrayBuffer) {
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
}
function constantTimeEqual(left: string, right: string) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index++) difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return difference === 0;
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

  let event: Record<string, any>;
  try {
    event = JSON.parse(new TextDecoder().decode(rawBody));
  } catch {
    return NextResponse.json({ error: "Invalid webhook JSON." }, { status: 400 });
  }

  const eventName = typeof event.event === "string" ? event.event : "";
  const headerEvent = request.headers.get("X-Cyzora-Event");
  if (!headerEvent || headerEvent !== eventName) {
    return NextResponse.json({ error: "Webhook event header is missing or does not match its body." }, { status: 400 });
  }
  if (eventName === "webhook.test") return NextResponse.json({ received: true, test: true });
  const admin = createAdminClient();

  if (eventName === "charge.succeeded") {
    const paymentId = event.metadata?.payment_transaction_id;
    if (typeof paymentId !== "string") return NextResponse.json({ error: "Payment transaction metadata is required." }, { status: 400 });
    const { data: payment, error } = await admin.from("payment_transactions")
      .select("id,application_id,payer_id,amount,currency,status,metadata,provider_reference")
      .eq("id", paymentId).eq("provider", "cyzora").maybeSingle();
    if (error || !payment) return NextResponse.json({ error: "ZeroQ payment transaction was not found." }, { status: 404 });
    if (event.reference && payment.provider_reference && event.reference !== payment.provider_reference) {
      return NextResponse.json({ error: "Cyzora reference does not match the local payment." }, { status: 409 });
    }
    if (event.metadata?.payment_purpose !== payment.metadata?.payment_purpose) {
      return NextResponse.json({ error: "Payment purpose does not match." }, { status: 409 });
    }
    const expectedAccountRef = payment.metadata?.payment_purpose === "admission_fee"
      ? "ZEROQ-ADM-" + payment.id
      : "ZEROQ-ORD-" + payment.id;
    if (event.account_ref !== expectedAccountRef) {
      return NextResponse.json({ error: "Payment account reference does not match." }, { status: 409 });
    }
    if (payment.metadata?.application_id && event.metadata?.application_id !== payment.metadata.application_id) {
      return NextResponse.json({ error: "Admission reference does not match." }, { status: 409 });
    }
    if (payment.metadata?.marketplace_order_id && event.metadata?.marketplace_order_id !== payment.metadata.marketplace_order_id) {
      return NextResponse.json({ error: "Marketplace order reference does not match." }, { status: 409 });
    }
    try {
      await applyVerifiedCyzoraCharge(payment, event);
      return NextResponse.json({ received: true, paid: true });
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : "Could not apply verified payment." }, { status: 500 });
    }
  }

  if (eventName === "charge.failed" || eventName === "charge.expired") {
    if (eventName === "charge.failed" && event.retryable === true) {
      return NextResponse.json({ received: true, retryable: true });
    }
    const paymentId = event.metadata?.payment_transaction_id;
    if (typeof paymentId !== "string") return NextResponse.json({ error: "Payment transaction metadata is required." }, { status: 400 });
    const { data: payment, error } = await admin.from("payment_transactions")
      .select("id,metadata,status,provider_reference").eq("id", paymentId).eq("provider", "cyzora").maybeSingle();
    if (error || !payment) return NextResponse.json({ error: "ZeroQ payment transaction was not found." }, { status: 404 });
    const expectedAccountRef = payment.metadata?.payment_purpose === "admission_fee"
      ? "ZEROQ-ADM-" + payment.id
      : "ZEROQ-ORD-" + payment.id;
    if (payment.metadata?.payment_purpose !== event.metadata?.payment_purpose ||
        (event.reference && payment.provider_reference && event.reference !== payment.provider_reference) ||
        (event.account_ref && event.account_ref !== expectedAccountRef)) {
      return NextResponse.json({ error: "Failed-payment event does not match the local payment." }, { status: 409 });
    }
    if (payment.status === "succeeded") return NextResponse.json({ received: true, alreadyPaid: true });

    const { error: paymentError } = await admin.from("payment_transactions").update({ status: "failed" })
      .eq("id", payment.id).eq("status", "pending");
    if (paymentError) return NextResponse.json({ error: "Could not update payment status." }, { status: 500 });

    const orderId = payment.metadata?.marketplace_order_id;
    if (orderId) {
      const failedReference = typeof event.reference === "string" ? event.reference : payment.provider_reference;
      const { data: order, error: orderError } = failedReference
        ? await admin.from("marketplace_orders")
            .update({ payment_status: "failed", updated_at: new Date().toISOString() })
            .eq("id", orderId).eq("payment_reference", failedReference).eq("payment_status", "pending").select("id").maybeSingle()
        : { data: null, error: null };
      if (orderError) return NextResponse.json({ error: "Could not update order payment status." }, { status: 500 });
      if (order) {
        const { error: eventError } = await admin.from("marketplace_order_events").insert({
          order_id: orderId, event_type: "payment_failed",
          metadata: { provider: "cyzora", event: eventName, code: event.code ?? null },
        });
        if (eventError) return NextResponse.json({ error: "Could not record order payment event." }, { status: 500 });
      }
    }
    return NextResponse.json({ received: true, status: "failed" });
  }

  if (eventName === "payout.paid" || eventName === "payout.failed") {
    const payoutId = event.payout_id;
    if (typeof payoutId !== "string") return NextResponse.json({ error: "Payout ID is required." }, { status: 400 });
    const { data: existingPayout, error: readError } = await admin.from("cyzora_payouts")
      .select("id,amount_cents,status").eq("provider_payout_id", payoutId).maybeSingle();
    if (readError) return NextResponse.json({ error: "Could not read payout record." }, { status: 500 });
    if (!existingPayout) return NextResponse.json({ error: "Payout record was not found." }, { status: 404 });
    if (Number(event.amount) !== Number(existingPayout.amount_cents)) {
      return NextResponse.json({ error: "Payout webhook amount does not match the local payout." }, { status: 409 });
    }
    if (Number.isSafeInteger(event.fee) && Number.isSafeInteger(event.total) &&
        event.total !== Number(event.amount) + Number(event.fee)) {
      return NextResponse.json({ error: "Payout webhook total does not match amount plus fee." }, { status: 409 });
    }
    const nextStatus = eventName === "payout.paid" ? "paid" : "failed";
    const { error: updateError } = await admin.from("cyzora_payouts").update({
      status: nextStatus,
      failure_code: eventName === "payout.failed" && typeof event.code === "string" ? event.code : null,
      provider_transaction_id: typeof event.transaction_id === "string" ? event.transaction_id : null,
      fee_cents: Number.isSafeInteger(event.fee) ? event.fee : undefined,
      total_cents: Number.isSafeInteger(event.total) ? event.total : undefined,
      updated_at: new Date().toISOString(),
    }).eq("id", existingPayout.id).neq("status", "paid");
    if (updateError) return NextResponse.json({ error: "Could not update payout status." }, { status: 500 });
    return NextResponse.json({ received: true, status: nextStatus });
  }

  // Direct-payment events are intentionally acknowledged but not applied:
  // ZeroQ has not enabled Cyzora direct-to-merchant channel payments.
  return NextResponse.json({ received: true, ignored: true });
}
