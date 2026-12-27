import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireRole } from "@/lib/supabase/require-user";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function normaliseKenyanPhone(value: string): string | null {
  const compact = value.replace(/[\s()-]/g, "");
  if (/^0[17]\d{8}$/.test(compact)) return `254${compact.slice(1)}`;
  if (/^\+254[17]\d{8}$/.test(compact)) return compact.slice(1);
  if (/^254[17]\d{8}$/.test(compact)) return compact;
  return null;
}

async function getOwnedApplication(applicationId: string, userId: string) {
  const supabase = await createClient();
  const { data: application, error } = await supabase.from("applications")
    .select("id,learner_id,application_number,status")
    .eq("id", applicationId).single();
  if (error || !application) return null;
  const { data: learner } = await supabase.from("learners")
    .select("id,parent_id,guardian_phone")
    .eq("id", application.learner_id).single();
  if (!learner || learner.parent_id !== userId) return null;
  return { application, learner, supabase };
}

export async function GET(request: NextRequest) {
  try {
    const { user } = await requireRole(["parent"]);
    const applicationId = request.nextUrl.searchParams.get("applicationId") ?? "";
    if (!/^[0-9a-f-]{36}$/i.test(applicationId)) return NextResponse.json({ error: "Invalid application." }, { status: 400 });
    const owned = await getOwnedApplication(applicationId, user.id);
    if (!owned) return NextResponse.json({ error: "Application not found." }, { status: 404 });
    const admin = createAdminClient();
    const { data: payment } = await admin.from("payment_transactions")
      .select("status,amount,receipt_number,created_at")
      .eq("application_id", applicationId).eq("payer_id", user.id)
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    return NextResponse.json({ payment: payment ?? null }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Please sign in to view payment status." }, { status: 401 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user } = await requireRole(["parent"]);
    const body = await request.json().catch(() => ({}));
    const applicationId = String(body.applicationId ?? "");
    if (!/^[0-9a-f-]{36}$/i.test(applicationId)) return NextResponse.json({ error: "Invalid application." }, { status: 400 });

    const owned = await getOwnedApplication(applicationId, user.id);
    if (!owned) return NextResponse.json({ error: "Application not found." }, { status: 404 });
    if (owned.application.status !== "accepted") return NextResponse.json({ error: "The school must accept this application before payment." }, { status: 409 });

    const { data: documents } = await owned.supabase.from("application_documents")
      .select("status").eq("application_id", applicationId);
    if (!documents?.length || documents.some(document => document.status !== "verified")) {
      return NextResponse.json({ error: "All admission documents must be verified before payment." }, { status: 409 });
    }

    const phone = normaliseKenyanPhone(String(body.phone ?? owned.learner.guardian_phone ?? ""));
    if (!phone) return NextResponse.json({ error: "Enter a valid Kenyan M-Pesa number." }, { status: 400 });

    const amountKes = Number(process.env.ZEROQ_ADMISSION_FEE_KES ?? "180");
    if (!Number.isSafeInteger(amountKes) || amountKes < 1 || amountKes > 100000) {
      return NextResponse.json({ error: "The admission fee is not configured correctly." }, { status: 500 });
    }

    const admin = createAdminClient();
    const { data: successfulPayment } = await admin.from("payment_transactions")
      .select("id,status,amount,provider_reference,receipt_number")
      .eq("application_id", applicationId).eq("payer_id", user.id).eq("status", "succeeded")
      .limit(1).maybeSingle();
    if (successfulPayment) {
      return NextResponse.json({ payment: successfulPayment, message: "This application has already been paid." });
    }
    const { data: pendingPayment } = await admin.from("payment_transactions")
      .select("id,status,amount,provider_reference,receipt_number")
      .eq("application_id", applicationId).eq("payer_id", user.id).eq("status", "pending")
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (pendingPayment) {
      return NextResponse.json({ payment: pendingPayment, message: "A payment attempt is already pending. Wait for its result before trying again." }, { status: 409 });
    }

    const apiKey = process.env.CYZORA_API_KEY;
    if (!apiKey) return NextResponse.json({ error: "Cyzora test credentials have not been added to the server yet." }, { status: 503 });

    const idempotencyKey = `zeroq_${crypto.randomUUID()}`;
    const { data: transaction, error: insertError } = await admin.from("payment_transactions").insert({
      application_id: applicationId,
      payer_id: user.id,
      provider: "cyzora",
      amount: amountKes,
      currency: "KES",
      status: "pending",
      idempotency_key: idempotencyKey,
      metadata: { application_id: applicationId, application_number: owned.application.application_number ?? applicationId },
    }).select("id,status,amount").single();
    if (insertError || !transaction) return NextResponse.json({ error: "Could not create the payment record." }, { status: 500 });

    const baseUrl = (process.env.CYZORA_API_BASE_URL ?? "https://api.cyzora.co.ke/api/v1").replace(/\/$/, "");
    let providerResponse: Response;
    try {
      providerResponse = await fetch(`${baseUrl}/charges`, {
        method: "POST",
        headers: {
          "X-API-Key": apiKey,
          "Idempotency-Key": idempotencyKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          amount: amountKes * 100,
          phone,
          account_ref: `ZEROQ-${owned.application.application_number ?? applicationId}`,
          metadata: { application_id: applicationId, transaction_id: transaction.id },
        }),
        signal: AbortSignal.timeout(20000),
      });
    } catch {
      // The provider may have received the request before the network timed out.
      // Keep the row pending so the user cannot accidentally create a second charge.
      return NextResponse.json({ payment: transaction, message: "The request is still being confirmed. Do not retry; ZeroQ will wait for Cyzora's signed result." }, { status: 202 });
    }

    const payload = await providerResponse.json().catch(() => ({}));
    const charge = payload.charge ?? payload;
    if (!providerResponse.ok) {
      if (providerResponse.status === 409 || providerResponse.status === 429 || providerResponse.status >= 500) {
        return NextResponse.json({ payment: transaction, message: "Cyzora is still processing this request. Please wait for the payment status to update." }, { status: 202 });
      }
      await admin.from("payment_transactions").update({ status: "failed", metadata: { application_id: applicationId, provider_error: String(payload.error ?? "Payment request rejected").slice(0, 300) } }).eq("id", transaction.id);
      return NextResponse.json({ error: payload.error ?? "Cyzora could not start the payment." }, { status: 502 });
    }
    if (!charge.reference) {
      return NextResponse.json({ payment: transaction, message: "Cyzora accepted the request but has not returned a reference yet. Wait for webhook confirmation." }, { status: 202 });
    }

    await admin.from("payment_transactions").update({
      provider_reference: String(charge.reference),
      provider_charge_id: charge.id ? String(charge.id) : null,
      metadata: { application_id: applicationId, provider_status: String(charge.status ?? "pending"), livemode: Boolean(charge.livemode) },
    }).eq("id", transaction.id);

    return NextResponse.json({
      payment: { ...transaction, status: "pending" },
      message: "M-Pesa prompt sent. Enter your PIN on your phone and keep this page open for confirmation.",
    }, { status: 202 });
  } catch {
    return NextResponse.json({ error: "Please sign in again and retry." }, { status: 401 });
  }
}
