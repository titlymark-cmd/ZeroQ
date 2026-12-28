import { NextRequest, NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function validSignature(rawBody: string, signature: string, secret: string): boolean {
  if (!/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest();
  const received = Buffer.from(signature, "hex");
  return received.length === expected.length && timingSafeEqual(received, expected);
}

export async function POST(request: NextRequest) {
  const secret = process.env.CYZORA_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "Webhook secret is not configured." }, { status: 503 });

  const rawBody = await request.text();
  const signature = request.headers.get("x-cyzora-signature") ?? "";
  if (!validSignature(rawBody, signature, secret)) {
    return NextResponse.json({ error: "Invalid Cyzora signature." }, { status: 401 });
  }

  let event: any;
  try { event = JSON.parse(rawBody); }
  catch { return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 }); }

  const eventName = String(event.event ?? request.headers.get("x-cyzora-event") ?? "");
  if (eventName === "webhook.test") return NextResponse.json({ received: true, test: true });
  if (!["charge.succeeded", "charge.failed", "charge.expired"].includes(eventName)) {
    return NextResponse.json({ received: true, ignored: true });
  }

  const reference = String(event.reference ?? "");
  if (!reference) return NextResponse.json({ error: "Missing charge reference." }, { status: 400 });

  const admin = createAdminClient();
  let { data: transaction, error } = await admin.from("payment_transactions")
    .select("id,amount,status,provider_reference")
    .eq("provider", "cyzora").eq("provider_reference", reference).maybeSingle();
  if (error) return NextResponse.json({ error: "Could not locate payment record." }, { status: 500 });
  // The signed webhook can arrive before the charge-creation response is saved.
  // Match our transaction_id metadata as a safe fallback for that race.
  const transactionId = String(event.metadata?.transaction_id ?? "");
  if (!transaction && /^[0-9a-f-]{36}$/i.test(transactionId)) {
    const fallback = await admin.from("payment_transactions")
      .select("id,amount,status,provider_reference")
      .eq("provider", "cyzora").eq("id", transactionId).maybeSingle();
    transaction = fallback.data;
    error = fallback.error;
  }
  if (error) return NextResponse.json({ error: "Could not locate payment record." }, { status: 500 });
  if (!transaction) return NextResponse.json({ received: true, unmatched: true });

  if (eventName === "charge.succeeded") {
    const expectedCents = Math.round(Number(transaction.amount) * 100);
    if (Number(event.amount) !== expectedCents || String(event.currency ?? "KES") !== "KES") {
      return NextResponse.json({ error: "Payment amount or currency does not match the application fee." }, { status: 400 });
    }
    if (transaction.status === "succeeded") return NextResponse.json({ received: true, duplicate: true });

    const { error: updateError } = await admin.from("payment_transactions").update({
      status: "succeeded",
      provider_reference: reference,
      provider_charge_id: event.charge_id ? String(event.charge_id) : null,
      receipt_number: event.mpesa_receipt ? String(event.mpesa_receipt).slice(0, 80) : null,
      verified_at: new Date().toISOString(),
      metadata: { webhook_event: eventName, livemode: Boolean(event.livemode), channel: event.channel ?? null },
    }).eq("id", transaction.id).neq("status", "succeeded");
    if (updateError && updateError.code !== "23505") return NextResponse.json({ error: "Could not confirm payment." }, { status: 500 });
    return NextResponse.json({ received: true });
  }

  if (transaction.status !== "succeeded") {
    const { error: updateError } = await admin.from("payment_transactions").update({
      status: "failed",
      provider_reference: reference,
      provider_charge_id: event.charge_id ? String(event.charge_id) : null,
      metadata: { webhook_event: eventName, failure_reason: String(event.reason ?? event.message ?? eventName).slice(0, 300) },
    }).eq("id", transaction.id).neq("status", "succeeded");
    if (updateError) return NextResponse.json({ error: "Could not update payment status." }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}
