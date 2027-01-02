import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { cyzoraRequest, cyzoraErrorResponse } from "@/lib/cyzora/server";

export const dynamic = "force-dynamic";

async function sha256(value: string) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

function validDestination(body: any) {
  if (typeof body.channel_id === "string" && body.channel_id.trim()) {
    return { destinationType: "channel", payload: { channel_id: body.channel_id.trim() }, hint: "saved-channel" };
  }
  const type = body.destination_type || (typeof body.phone === "string" ? "mobile" : undefined);
  if (type === "mobile" && typeof body.phone === "string" && /^(?:254[17]\d{8}|0[17]\d{8})$/.test(body.phone.replace(/[\s()+-]/g, ""))) {
    const digits = body.phone.replace(/[\s()+-]/g, "");
    return { destinationType: type, payload: { destination_type: type, phone: digits }, hint: "••••" + digits.slice(-4) };
  }
  if (type === "till" && typeof body.short_code === "string" && /^\d{5,7}$/.test(body.short_code)) {
    return { destinationType: type, payload: { destination_type: type, short_code: body.short_code }, hint: "till •••" + body.short_code.slice(-3) };
  }
  if (type === "paybill" && typeof body.short_code === "string" && /^\d{5,7}$/.test(body.short_code) &&
      typeof body.account_ref === "string" && body.account_ref.trim()) {
    return { destinationType: type, payload: { destination_type: type, short_code: body.short_code, account_ref: body.account_ref.trim() }, hint: "paybill •••" + body.short_code.slice(-3) };
  }
  if (type === "bank" && typeof body.bank_code === "string" && body.bank_code.trim() &&
      typeof body.account_number === "string" && body.account_number.trim() &&
      typeof body.account_name === "string" && body.account_name.trim()) {
    return {
      destinationType: type,
      payload: { destination_type: type, bank_code: body.bank_code.trim(), account_number: body.account_number.trim(), account_name: body.account_name.trim() },
      hint: "bank ••••" + body.account_number.slice(-4),
    };
  }
  return null;
}

async function requirePlatformAdmin() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: NextResponse.json({ error: "Sign in required." }, { status: 401 }) };
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profile?.role !== "platform_admin") return { error: NextResponse.json({ error: "Platform administrator access required." }, { status: 403 }) };
  return { user };
}

export async function GET(request: Request) {
  const auth = await requirePlatformAdmin();
  if ("error" in auth) return auth.error;
  const key = new URL(request.url).searchParams.get("idempotencyKey");
  if (!key) return NextResponse.json({ error: "idempotencyKey is required." }, { status: 400 });
  const { data, error } = await createAdminClient().from("cyzora_payouts")
    .select("*").eq("idempotency_key", key).maybeSingle();
  if (error) return NextResponse.json({ error: "Could not load payout status." }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Payout not found." }, { status: 404 });
  return NextResponse.json({ payout: data });
}

export async function POST(request: Request) {
  try {
    const auth = await requirePlatformAdmin();
    if ("error" in auth) return auth.error;
    const { user } = auth;
    const body = await request.json().catch(() => null);
    const idempotencyKey = request.headers.get("Idempotency-Key");
    if (typeof idempotencyKey !== "string" || !/^[A-Za-z0-9._:-]{8,120}$/.test(idempotencyKey)) {
      return NextResponse.json({ error: "Send a stable Idempotency-Key for this payout." }, { status: 400 });
    }
    const amount = body?.amount;
    if (!Number.isSafeInteger(amount) || amount < 3000 || amount % 100 !== 0) {
      return NextResponse.json({ error: "Payout amount must be at least 3000 cents and a whole-shilling multiple." }, { status: 422 });
    }
    const destination = validDestination(body);
    if (!destination) return NextResponse.json({ error: "Destination details are invalid." }, { status: 422 });
    if (body?.confirmFee !== true) {
      return NextResponse.json({ error: "Preview the current fee and confirm it before creating this payout.", code: "fee_confirmation_required" }, { status: 409 });
    }

    const { payload: balances } = await cyzoraRequest("/wallets", { method: "GET" });
    const wallet = body.wallet || (balances.api_payout_wallet === "payouts" ? "payouts" : "collections");
    if (!["collections", "payouts"].includes(wallet)) return NextResponse.json({ error: "Unsupported wallet." }, { status: 422 });
    let destinationName = destination.destinationType;
    if (destination.destinationType === "bank") {
      const { payload: bankDirectory } = await cyzoraRequest("/payout-banks", { method: "GET" });
      const bankExists = (bankDirectory.banks || []).some((bank: any) => bank.code === destination.payload.bank_code);
      if (!bankExists) return NextResponse.json({ error: "Choose a bank code returned by Cyzora's payout-banks directory." }, { status: 422 });
    }
    if (destination.destinationType === "channel") {
      const { payload: saved } = await cyzoraRequest("/payout-channels", { method: "GET" });
      const channel = (saved.channels || []).find((item: any) => item.channel_id === destination.payload.channel_id);
      if (!channel || channel.status !== "verified") {
        return NextResponse.json({ error: "Saved payout channel must exist and be verified." }, { status: 422 });
      }
      destinationName = channel.type;
    }
    const feeQuery = new URLSearchParams({ amount: String(amount), wallet, destination: destinationName });
    const { payload: preview } = await cyzoraRequest("/payouts/fee-preview?" + feeQuery.toString(), { method: "GET" });
    const confirmedFee = body.confirmedFeeCents;
    if (!Number.isSafeInteger(confirmedFee) || Number(preview.fee) !== confirmedFee) {
      return NextResponse.json({ error: "The payout fee changed. Review the latest fee preview before confirming.", code: "fee_preview_changed", feePreview: preview }, { status: 409 });
    }

    const requestShape = JSON.stringify({ amount, wallet, destination: destination.payload });
    const fingerprint = await sha256(requestShape);
    const admin = createAdminClient();
    let { data: record, error: recordError } = await admin.from("cyzora_payouts")
      .select("*").eq("idempotency_key", idempotencyKey).maybeSingle();
    if (recordError) throw recordError;
    if (record && record.request_fingerprint !== fingerprint) {
      return NextResponse.json({ error: "This Idempotency-Key was already used for a different payout request." }, { status: 409 });
    }
    if (record && record.status !== "pending") return NextResponse.json({ payout: record, alreadyStarted: true });
    if (!record) {
      const { data, error } = await admin.from("cyzora_payouts").insert({
        created_by: user.id,
        idempotency_key: idempotencyKey,
        request_fingerprint: fingerprint,
        amount_cents: amount,
        wallet,
        destination_type: destination.destinationType,
        destination_hint: destination.hint,
        status: "pending",
      }).select("*").single();
      if (error || !data) {
        const { data: raced } = await admin.from("cyzora_payouts").select("*").eq("idempotency_key", idempotencyKey).maybeSingle();
        if (!raced) throw error || new Error("Could not create payout audit record.");
        record = raced;
        if (record.request_fingerprint !== fingerprint) return NextResponse.json({ error: "This Idempotency-Key was already used for a different payout request." }, { status: 409 });
        if (record.status !== "pending") return NextResponse.json({ payout: record, alreadyStarted: true });
      } else record = data;
    }

    let payload: Record<string, any>;
    try {
      const result = await cyzoraRequest("/payouts", {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
        body: JSON.stringify({ amount, wallet, ...destination.payload }),
      });
      payload = result.payload;
    } catch (error) {
      const statusCode = typeof (error as any)?.status === "number" ? (error as any).status : 500;
      const errorCode = typeof (error as any)?.code === "string" ? (error as any).code : null;
      if (statusCode >= 400 && statusCode < 500 && ![409, 429].includes(statusCode)) {
        await admin.from("cyzora_payouts").update({
          status: "failed", failure_code: errorCode, updated_at: new Date().toISOString(),
        }).eq("id", record.id).eq("status", "pending");
      }
      throw error;
    }
    const status = ["requested", "processing", "paid", "failed"].includes(payload.status) ? payload.status : "processing";
    const holdUntil = typeof payload.hold_until === "string" ? payload.hold_until : null;
    const { data: updated, error: updateError } = await admin.from("cyzora_payouts").update({
      provider_payout_id: typeof payload.id === "string" ? payload.id : null,
      fee_cents: Number.isSafeInteger(payload.fee) ? payload.fee : Number(preview.fee),
      total_cents: Number.isSafeInteger(payload.total) ? payload.total : amount + Number(preview.fee),
      wallet: payload.wallet || wallet,
      status,
      hold_until: holdUntil,
      updated_at: new Date().toISOString(),
    }).eq("id", record.id).select("*").single();
    if (updateError) throw updateError;
    return NextResponse.json({ payout: updated, provider: payload });
  } catch (error) {
    const result = cyzoraErrorResponse(error);
    return NextResponse.json(result.body, { status: result.status });
  }
}
