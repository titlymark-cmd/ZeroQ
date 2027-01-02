import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createOrReusePayment } from "@/lib/cyzora/payments";
import { cyzoraRequest, cyzoraErrorResponse, kesToCents, normaliseKenyanPhone } from "@/lib/cyzora/server";

export const dynamic = "force-dynamic";

async function resolveParent(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: NextResponse.json({ error: "Sign in to pay." }, { status: 401 }) };
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profile?.role !== "parent") return { error: NextResponse.json({ error: "Only a parent account can pay." }, { status: 403 }) };
  return { supabase, user };
}

export async function POST(request: Request) {
  try {
    const auth = await resolveParent(request);
    if ("error" in auth) return auth.error;
    const body = await request.json().catch(() => null);
    const applicationId = typeof body?.applicationId === "string" ? body.applicationId : "";
    const orderId = typeof body?.orderId === "string" ? body.orderId : "";
    const phone = typeof body?.phone === "string" ? normaliseKenyanPhone(body.phone) : null;
    const network = ["mpesa", "airtel", "tkash"].includes(body?.network) ? body.network : "mpesa";
    if (!!applicationId === !!orderId || !phone) {
      return NextResponse.json({ error: "Provide one valid applicationId or orderId and a Kenyan mobile number.", code: "invalid_payment_request" }, { status: 400 });
    }

    let amountKes = 200;
    let paymentTarget: { applicationId?: string; orderId?: string };
    if (applicationId) {
      const { data: application } = await auth.supabase.from("applications")
        .select("id,school_id,status,learner_id").eq("id", applicationId).maybeSingle();
      if (!application) return NextResponse.json({ error: "Application not found." }, { status: 404 });
      const { data: learner } = await auth.supabase.from("learners")
        .select("id").eq("id", application.learner_id).eq("parent_id", auth.user.id).maybeSingle();
      if (!learner) return NextResponse.json({ error: "Application does not belong to this parent." }, { status: 403 });
      if (["rejected", "withdrawn", "cancelled"].includes(application.status)) {
        return NextResponse.json({ error: "This application is not eligible for payment." }, { status: 409 });
      }
      paymentTarget = { applicationId };
    } else {
      const { data: order } = await auth.supabase.from("marketplace_orders")
        .select("id,buyer_user_id,goods_subtotal,delivery_amount,tax_amount,payment_status,status")
        .eq("id", orderId).eq("buyer_user_id", auth.user.id).maybeSingle();
      if (!order) return NextResponse.json({ error: "Marketplace order not found for this parent." }, { status: 404 });
      if (order.payment_status === "paid" || !["pending_payment"].includes(order.status)) {
        return NextResponse.json({ error: "This order cannot accept another payment." }, { status: 409 });
      }
      amountKes = Number(order.goods_subtotal) + Number(order.delivery_amount) + Number(order.tax_amount);
      paymentTarget = { orderId };
    }

    const amount = kesToCents(amountKes);
    if (!amount) return NextResponse.json({ error: "The payment total must be a positive whole-shilling amount." }, { status: 422 });
    const { payment, alreadyPaid } = await createOrReusePayment({
      payerId: auth.user.id, amountKes, ...paymentTarget,
      purpose: applicationId ? "admission_fee" : "marketplace_order",
    });
    if (alreadyPaid) return NextResponse.json({ paymentId: payment.id, status: "succeeded", alreadyPaid: true });
    if (Number(payment.amount) !== amountKes) {
      return NextResponse.json({ error: "The amount changed while a payment is pending. Contact support before retrying.", code: "payment_amount_changed" }, { status: 409 });
    }
    if (payment.provider_reference) return NextResponse.json({ paymentId: payment.id, reference: payment.provider_reference, status: payment.status, alreadyStarted: true });

    const admin = createAdminClient();
    if (orderId) {
      const { error: resetOrderError } = await admin.from("marketplace_orders").update({
        payment_provider: "cyzora", payment_reference: null, payment_status: "pending",
        updated_at: new Date().toISOString(),
      }).eq("id", orderId).eq("status", "pending_payment").in("payment_status", ["pending", "failed"]);
      if (resetOrderError) throw resetOrderError;
    }
    const idempotencyKey = payment.idempotency_key || "zeroq-payment-" + payment.id;
    const { error: metadataError } = await admin.from("payment_transactions").update({
      metadata: { ...(payment.metadata || {}), payment_method: "stk" },
    }).eq("id", payment.id).eq("status", "pending");
    if (metadataError) throw metadataError;
    let payload: Record<string, any>;
    try {
      const result = await cyzoraRequest("/charges", {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
        body: JSON.stringify({
          amount,
          phone,
          network,
          account_ref: applicationId ? "ZEROQ-ADM-" + payment.id : "ZEROQ-ORD-" + payment.id,
          metadata: {
            payment_transaction_id: payment.id,
            payment_purpose: applicationId ? "admission_fee" : "marketplace_order",
            ...(applicationId ? { application_id: applicationId } : { marketplace_order_id: orderId }),
          },
        }),
      });
      payload = result.payload;
    } catch (error) {
      const statusCode = typeof (error as any)?.status === "number" ? (error as any).status : 500;
      if (statusCode >= 400 && statusCode < 500 && ![409, 429].includes(statusCode)) {
        await admin.from("payment_transactions").update({ status: "failed" })
          .eq("id", payment.id).eq("status", "pending");
      }
      throw error;
    }
    const charge = payload.charge ?? payload;
    if (typeof charge.reference !== "string" || !["pending", "succeeded"].includes(charge.status)) {
      return NextResponse.json({ error: "Cyzora returned an unexpected charge response.", code: "invalid_provider_response" }, { status: 502 });
    }
    const { error: updateError } = await admin.from("payment_transactions").update({
      provider_reference: charge.reference,
      provider_charge_id: typeof charge.id === "string" ? charge.id : null,
    }).eq("id", payment.id).eq("status", "pending");
    if (updateError) throw updateError;
    if (orderId) {
      const { error: orderReferenceError } = await admin.from("marketplace_orders").update({
        payment_provider: "cyzora", payment_reference: charge.reference, payment_status: "pending",
        updated_at: new Date().toISOString(),
      }).eq("id", orderId).eq("status", "pending_payment").eq("payment_status", "pending");
      if (orderReferenceError) throw orderReferenceError;
    }
    return NextResponse.json({
      paymentId: payment.id,
      reference: charge.reference,
      status: charge.status,
      message: "M-Pesa prompt initiated. Confirm the payment on your phone.",
    });
  } catch (error) {
    const result = cyzoraErrorResponse(error);
    return NextResponse.json(result.body, { status: result.status });
  }
}
