import { createAdminClient } from "@/lib/supabase/admin";
import { cyzoraRequest } from "@/lib/cyzora/server";

type PaymentRow = {
  id: string;
  application_id: string | null;
  payer_id: string;
  amount: number | string;
  currency: string;
  status: string;
  metadata: Record<string, string> | null;
};

export async function applyVerifiedCyzoraCharge(payment: PaymentRow, event: Record<string, any>) {
  const amountCents = Math.round(Number(payment.amount) * 100);
  if (!Number.isSafeInteger(amountCents) || Number(event.amount) !== amountCents || event.currency !== "KES" || event.status !== "succeeded") {
    throw new Error("Cyzora verified amount, currency or status does not match the local payment.");
  }

  const admin = createAdminClient();
  const providerReference = typeof event.reference === "string" ? event.reference : null;
  const providerChargeId = typeof event.charge_id === "string" ? event.charge_id : null;
  const { error: paymentError } = await admin.from("payment_transactions").update({
    status: "succeeded",
    provider_reference: providerReference,
    provider_charge_id: providerChargeId,
    receipt_number: typeof event.mpesa_receipt === "string" ? event.mpesa_receipt : null,
    verified_at: new Date().toISOString(),
  }).eq("id", payment.id).in("status", ["pending", "failed"]);
  if (paymentError) throw paymentError;

  const orderId = payment.metadata?.marketplace_order_id;
  if (orderId) {
    const { data: order, error: orderReadError } = await admin.from("marketplace_orders")
      .select("id,order_number,goods_subtotal,delivery_amount,tax_amount,payment_status,status")
      .eq("id", orderId).maybeSingle();
    if (orderReadError || !order) throw new Error("Marketplace order for this payment was not found.");
    const expectedCents = Math.round((Number(order.goods_subtotal) + Number(order.delivery_amount) + Number(order.tax_amount)) * 100);
    if (expectedCents !== amountCents) throw new Error("Marketplace order total does not match the verified payment.");
    if (order.payment_status !== "paid") {
      const requiresReview = order.status === "cancelled" || order.status === "disputed";
      const nextOrderStatus = requiresReview ? "disputed" : order.status === "pending_payment" ? "paid" : order.status;
      const { data: updated, error: orderError } = await admin.from("marketplace_orders")
        .update({
          payment_provider: "cyzora",
          payment_reference: providerReference,
          payment_status: "paid",
          status: nextOrderStatus,
          updated_at: new Date().toISOString(),
        })
        .eq("id", order.id).in("payment_status", ["pending", "failed"])
        .select("id").maybeSingle();
      if (orderError) throw orderError;
      if (updated) {
        const { error: eventError } = await admin.from("marketplace_order_events").insert({
          order_id: order.id,
          event_type: "payment_succeeded",
          metadata: { provider: "cyzora", reference: providerReference, amount_cents: amountCents, requires_review: order.status === "cancelled" || order.status === "disputed" },
        });
        if (eventError) throw eventError;
      }
    }
  }

  return { paymentId: payment.id, providerReference, orderId: orderId || null };
}

export async function verifyCyzoraPayment(reference: string) {
  const admin = createAdminClient();
  const { data: payment, error } = await admin.from("payment_transactions")
    .select("id,application_id,payer_id,amount,currency,status,metadata,provider_charge_id")
    .eq("provider", "cyzora").eq("provider_reference", reference).maybeSingle();
  if (error || !payment) throw new Error("No local ZeroQ payment matches this Cyzora reference.");

  const isStk = payment.metadata?.payment_method === "stk";
  if (isStk && !payment.provider_charge_id) {
    throw new Error("Cyzora has not returned a charge ID yet. Wait for its signed webhook before verifying again.");
  }
  const endpoint = isStk
    ? "/charges/" + encodeURIComponent(payment.provider_charge_id)
    : "/transactions/verify/" + encodeURIComponent(reference);
  const { payload } = await cyzoraRequest(endpoint, { method: "GET" });
  const verified = payload.charge ?? payload.transaction ?? payload;
  if (verified.status === "succeeded") {
    if (verified.reference && verified.reference !== reference) throw new Error("Cyzora verification reference mismatch.");
    const expectedAccountRef = payment.metadata?.payment_purpose === "admission_fee" ? "ZEROQ-ADM-" + payment.id : "ZEROQ-ORD-" + payment.id;
    if (verified.account_ref && verified.account_ref !== expectedAccountRef) throw new Error("Cyzora verification account reference mismatch.");
    await applyVerifiedCyzoraCharge(payment as PaymentRow, {
      ...verified,
      status: "succeeded",
      reference,
      amount: verified.amount,
      currency: verified.currency,
    });
  } else if (verified.status === "failed" || verified.status === "expired") {
    await admin.from("payment_transactions").update({ status: "failed" })
      .eq("id", payment.id).eq("status", "pending");
    const orderId = payment.metadata?.marketplace_order_id;
    if (orderId) {
      await admin.from("marketplace_orders").update({
        payment_status: "failed", updated_at: new Date().toISOString(),
      }).eq("id", orderId).eq("payment_reference", reference).eq("payment_status", "pending");
    }
  }
  return { status: verified.status, paymentId: payment.id, provider: "cyzora" };
}
