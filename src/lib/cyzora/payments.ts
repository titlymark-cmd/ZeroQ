import { createAdminClient } from "@/lib/supabase/admin";

export async function createOrReusePayment(input: {
  payerId: string;
  amountKes: number;
  applicationId?: string;
  orderId?: string;
  purpose: "admission_fee" | "marketplace_order";
}) {
  const admin = createAdminClient();
  let paidQuery = admin.from("payment_transactions").select("id,status,provider_reference,receipt_number,amount,idempotency_key,provider_charge_id,metadata")
    .eq("payer_id", input.payerId).eq("provider", "cyzora").eq("status", "succeeded");
  let pendingQuery = admin.from("payment_transactions").select("id,status,provider_reference,receipt_number,amount,idempotency_key,provider_charge_id,metadata")
    .eq("payer_id", input.payerId).eq("provider", "cyzora").eq("status", "pending");

  if (input.applicationId) {
    paidQuery = paidQuery.eq("application_id", input.applicationId);
    pendingQuery = pendingQuery.eq("application_id", input.applicationId);
  } else if (input.orderId) {
    paidQuery = paidQuery.eq("metadata->>marketplace_order_id", input.orderId);
    pendingQuery = pendingQuery.eq("metadata->>marketplace_order_id", input.orderId);
  }
  const { data: paid, error: paidError } = await paidQuery.order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (paidError) throw paidError;
  if (paid) return { payment: paid, alreadyPaid: true };

  const { data: pending, error: pendingError } = await pendingQuery.order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (pendingError) throw pendingError;
  if (pending) return { payment: pending, alreadyPaid: false };

  const metadata: Record<string, string> = { payment_purpose: input.purpose };
  if (input.applicationId) metadata.application_id = input.applicationId;
  if (input.orderId) metadata.marketplace_order_id = input.orderId;

  const { data: created, error: createError } = await admin.from("payment_transactions").insert({
    application_id: input.applicationId ?? null,
    payer_id: input.payerId,
    provider: "cyzora",
    amount: input.amountKes,
    currency: "KES",
    status: "pending",
    idempotency_key: "zeroq-" + input.purpose + "-" + crypto.randomUUID(),
    metadata,
  }).select("id,status,provider_reference,receipt_number,amount,idempotency_key,provider_charge_id,metadata").single();

  if (createError || !created) {
    // A concurrent request may have created the unique pending payment first.
    let retryQuery = admin.from("payment_transactions").select("id,status,provider_reference,receipt_number,amount,idempotency_key,provider_charge_id,metadata")
      .eq("payer_id", input.payerId).eq("provider", "cyzora").eq("status", "pending");
    if (input.applicationId) retryQuery = retryQuery.eq("application_id", input.applicationId);
    else if (input.orderId) retryQuery = retryQuery.eq("metadata->>marketplace_order_id", input.orderId);
    const { data: raced } = await retryQuery.order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (raced) return { payment: raced, alreadyPaid: false };
    throw createError || new Error("Could not create a local payment transaction.");
  }
  return { payment: created, alreadyPaid: false };
}
