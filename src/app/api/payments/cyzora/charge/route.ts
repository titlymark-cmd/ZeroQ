import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "edge";
export const dynamic = "force-dynamic";
const ADMISSION_FEE_KES = 200;

function normalisePhone(value: string) {
  const digits = value.replace(/[\\s()+-]/g, "");
  if (/^0[17]\\d{8}$/.test(digits)) return "254" + digits.slice(1);
  if (/^254[17]\\d{8}$/.test(digits)) return digits;
  return null;
}

export async function POST(request: Request) {
  try {
    const sessionClient = await createClient();
    const { data: { user } } = await sessionClient.auth.getUser();
    if (!user) return NextResponse.json({ error: "Sign in to pay the admission fee." }, { status: 401 });
    const { data: profile } = await sessionClient.from("profiles").select("role").eq("id", user.id).maybeSingle();
    if (profile?.role !== "parent") return NextResponse.json({ error: "Only a parent account can pay this fee." }, { status: 403 });
    const body = await request.json().catch(() => null);
    const applicationId = typeof body?.applicationId === "string" ? body.applicationId : "";
    const phone = typeof body?.phone === "string" ? normalisePhone(body.phone) : null;
    if (!/^[0-9a-f-]{36}$/i.test(applicationId) || !phone) {
      return NextResponse.json({ error: "Enter a valid application and Kenyan mobile number." }, { status: 400 });
    }

    const { data: application, error: applicationError } = await sessionClient
      .from("applications").select("id,school_id,status,learners!inner(parent_id)")
      .eq("id", applicationId).eq("learners.parent_id", user.id).maybeSingle();
    if (applicationError || !application) return NextResponse.json({ error: "Application not found for this parent." }, { status: 404 });
    if (["rejected", "withdrawn", "cancelled"].includes(application.status)) {
      return NextResponse.json({ error: "This application is not eligible for an admission-fee payment." }, { status: 409 });
    }

    const secret = process.env.CYZORA_SECRET_KEY;
    if (!secret) return NextResponse.json({ error: "Cyzora is not configured on the server." }, { status: 503 });
    const baseUrl = (process.env.CYZORA_API_BASE_URL || "https://api.cyzora.co.ke/api/v1").replace(/\\/$/, "");
    const admin = createAdminClient();

    const { data: alreadyPaid } = await admin.from("payment_transactions")
      .select("id,provider_reference,status,amount,receipt_number")
      .eq("application_id", applicationId).eq("payer_id", user.id)
      .eq("status", "succeeded")
      .order("verified_at", { ascending: false }).limit(1).maybeSingle();
    if (alreadyPaid) {
      return NextResponse.json({ paymentId: alreadyPaid.id, status: "succeeded", receiptNumber: alreadyPaid.receipt_number, alreadyPaid: true });
    }

    const { data: existing } = await admin.from("payment_transactions")
      .select("id,provider_reference,provider_charge_id,idempotency_key,status,amount")
      .eq("application_id", applicationId).eq("payer_id", user.id)
      .eq("provider", "cyzora").eq("status", "pending")
      .order("created_at", { ascending: false }).limit(1).maybeSingle();

    let payment = existing;
    if (!payment) {
      const { data, error } = await admin.from("payment_transactions").insert({
        application_id: applicationId, payer_id: user.id, provider: "cyzora",
        amount: ADMISSION_FEE_KES, currency: "KES", status: "pending",
        idempotency_key: "zeroq-admission-" + crypto.randomUUID(),
        metadata: { application_id: applicationId, payment_purpose: "admission_fee" },
      }).select("id,provider_reference,provider_charge_id,idempotency_key,status,amount").single();
      if (error || !data) return NextResponse.json({ error: "Could not create the payment record. Please retry." }, { status: 500 });
      payment = data;
    }

    if (payment.provider_reference) {
      return NextResponse.json({ paymentId: payment.id, status: payment.status, alreadyStarted: true });
    }

    const response = await fetch(baseUrl + "/charges", {
      method: "POST",
      headers: {
        "X-API-Key": secret,
        "Idempotency-Key": payment.idempotency_key || "zeroq-admission-" + payment.id,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: ADMISSION_FEE_KES * 100,
        phone,
        network: "mpesa",
        account_ref: "ZEROQ-ADM-" + payment.id,
        metadata: {
          payment_transaction_id: payment.id,
          application_id: applicationId,
          payment_purpose: "admission_fee",
        },
      }),
      cache: "no-store",
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status >= 400 && response.status < 500 && response.status !== 409 && response.status !== 429) {
        await admin.from("payment_transactions").update({ status: "failed" }).eq("id", payment.id).eq("status", "pending");
      }
      return NextResponse.json({ error: payload?.error || "Cyzora could not start the M-Pesa prompt.", code: payload?.code }, { status: response.status >= 400 && response.status < 600 ? response.status : 502 });
    }

    const charge = payload?.charge ?? payload;
    const providerReference = typeof charge?.reference === "string" ? charge.reference : null;
    if (!providerReference || !["pending", "succeeded"].includes(charge?.status)) {
      return NextResponse.json({ error: "Cyzora returned an unexpected charge response." }, { status: 502 });
    }
    const { error: updateError } = await admin.from("payment_transactions")
      .update({
        provider_reference: providerReference,
        provider_charge_id: typeof charge.id === "string" ? charge.id : null,
      })
      .eq("id", payment.id).eq("status", "pending");
    if (updateError) return NextResponse.json({ error: "Payment started but its reference could not be saved. Contact support before retrying." }, { status: 500 });

    return NextResponse.json({ paymentId: payment.id, status: charge.status, providerReference, message: "M-Pesa prompt initiated. Confirm the payment on your phone." });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not start the payment.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
