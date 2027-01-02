import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createOrReusePayment } from "@/lib/cyzora/payments";
import { cyzoraRequest, cyzoraErrorResponse, kesToCents, normaliseKenyanPhone, zeroqSiteUrl } from "@/lib/cyzora/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Sign in to continue to checkout." }, { status: 401 });
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
    if (profile?.role !== "parent") return NextResponse.json({ error: "Only a parent account can pay." }, { status: 403 });

    const body = await request.json().catch(() => null);
    const applicationId = typeof body?.applicationId === "string" ? body.applicationId : "";
    const orderId = typeof body?.orderId === "string" ? body.orderId : "";
    const phone = typeof body?.phone === "string" ? normaliseKenyanPhone(body.phone) : null;
    if (!!applicationId === !!orderId) {
      return NextResponse.json({ error: "Provide exactly one applicationId or orderId." }, { status: 400 });
    }

    let amountKes = 200;
    let target: { applicationId?: string; orderId?: string };
    if (applicationId) {
      const { data: application } = await supabase.from("applications")
        .select("id,status,learner_id").eq("id", applicationId).maybeSingle();
      if (!application) return NextResponse.json({ error: "Application not found." }, { status: 404 });
      const { data: learner } = await supabase.from("learners").select("id")
        .eq("id", application.learner_id).eq("parent_id", user.id).maybeSingle();
      if (!learner) return NextResponse.json({ error: "Application does not belong to this parent." }, { status: 403 });
      if (["rejected", "withdrawn", "cancelled"].includes(application.status)) {
        return NextResponse.json({ error: "This application is not eligible for payment." }, { status: 409 });
      }
      target = { applicationId };
    } else {
      const { data: order } = await supabase.from("marketplace_orders")
        .select("id,goods_subtotal,delivery_amount,tax_amount,payment_status,status")
        .eq("id", orderId).eq("buyer_user_id", user.id).maybeSingle();
      if (!order) return NextResponse.json({ error: "Marketplace order not found." }, { status: 404 });
      if (order.payment_status === "paid" || order.status !== "pending_payment") {
        return NextResponse.json({ error: "This order cannot accept another payment." }, { status: 409 });
      }
      amountKes = Number(order.goods_subtotal) + Number(order.delivery_amount) + Number(order.tax_amount);
      target = { orderId };
    }

    const amount = kesToCents(amountKes);
    if (!amount) return NextResponse.json({ error: "The payment total must be a positive whole-shilling amount." }, { status: 422 });
    const { payment, alreadyPaid } = await createOrReusePayment({
      payerId: user.id, amountKes, ...target,
      purpose: applicationId ? "admission_fee" : "marketplace_order",
    });
    if (alreadyPaid) return NextResponse.json({ error: "This payment has already succeeded.", code: "already_paid" }, { status: 409 });
    if (Number(payment.amount) !== amountKes) {
      return NextResponse.json({ error: "The amount changed while a payment is pending. Contact support before retrying.", code: "payment_amount_changed" }, { status: 409 });
    }
    if (payment.provider_reference) {
      return NextResponse.json({
        paymentId: payment.id,
        reference: payment.provider_reference,
        status: payment.status,
        checkoutUrl: payment.metadata?.checkout_url ?? null,
        alreadyStarted: true,
      });
    }

    const siteUrl = zeroqSiteUrl();
    const admin = createAdminClient();
    if (orderId) {
      const { error: resetOrderError } = await admin.from("marketplace_orders").update({
        payment_provider: "cyzora", payment_reference: null, payment_status: "pending",
        updated_at: new Date().toISOString(),
      }).eq("id", orderId).eq("status", "pending_payment").in("payment_status", ["pending", "failed"]);
      if (resetOrderError) throw resetOrderError;
    }
    const { error: methodError } = await admin.from("payment_transactions").update({
      metadata: { ...(payment.metadata || {}), payment_method: "hosted_checkout" },
    }).eq("id", payment.id).eq("status", "pending");
    if (methodError) throw methodError;
    let payload: Record<string, any>;
    try {
      const result = await cyzoraRequest("/transactions/initialize", {
        method: "POST",
        headers: { "Idempotency-Key": payment.idempotency_key || "zeroq-checkout-" + payment.id },
        body: JSON.stringify({
          amount,
          account_ref: applicationId ? "ZEROQ-ADM-" + payment.id : "ZEROQ-ORD-" + payment.id,
          description: applicationId ? "ZeroQ admission processing fee" : "ZeroQ Campus Market order",
          callback_url: siteUrl + "/api/payments/cyzora/callback",
          cancel_url: siteUrl + "/dashboard?payment=cancelled",
          ...(phone ? { customer_phone: phone } : {}),
          metadata: {
            payment_transaction_id: payment.id,
            payment_purpose: applicationId ? "admission_fee" : "marketplace_order",
            ...(applicationId ? { application_id: applicationId } : { marketplace_order_id: orderId }),
          },
          expires_in: 1800,
        }),
      });
      payload = result.payload;
    } catch (error) {
      const statusCode = typeof (error as any)?.status === "number" ? (error as any).status : 500;
      if (statusCode >= 400 && statusCode < 500 && ![409, 429].includes(statusCode)) {
        await createAdminClient().from("payment_transactions").update({ status: "failed" })
          .eq("id", payment.id).eq("status", "pending");
      }
      throw error;
    }
    if (typeof payload.reference !== "string" || typeof payload.checkout_url !== "string") {
      return NextResponse.json({ error: "Cyzora returned an unexpected checkout response.", code: "invalid_provider_response" }, { status: 502 });
    }
    const checkoutUrl = new URL(payload.checkout_url);
    if (checkoutUrl.protocol !== "https:" || checkoutUrl.hostname !== "checkout.cyzora.co.ke") {
      return NextResponse.json({ error: "Cyzora returned an untrusted checkout URL.", code: "invalid_checkout_url" }, { status: 502 });
    }

    const { error: paymentError } = await admin.from("payment_transactions").update({
      provider_reference: payload.reference,
      metadata: {
        ...((payment.metadata || {}) as Record<string, string>),
        payment_method: "hosted_checkout",
        checkout_url: payload.checkout_url,
      },
    }).eq("id", payment.id).eq("status", "pending");
    if (paymentError) throw paymentError;
    if (orderId) {
      const { error: orderError } = await admin.from("marketplace_orders").update({
        payment_provider: "cyzora", payment_reference: payload.reference, updated_at: new Date().toISOString(),
      }).eq("id", orderId).eq("payment_status", "pending");
      if (orderError) throw orderError;
    }
    return NextResponse.json({
      paymentId: payment.id,
      reference: payload.reference,
      checkoutUrl: payload.checkout_url,
      status: payload.status,
      expiresAt: payload.expires_at,
    });
  } catch (error) {
    const result = cyzoraErrorResponse(error);
    return NextResponse.json(result.body, { status: result.status });
  }
}
