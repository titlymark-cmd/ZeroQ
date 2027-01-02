import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { cyzoraRequest, cyzoraErrorResponse } from "@/lib/cyzora/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
    if (profile?.role !== "platform_admin") return NextResponse.json({ error: "Platform administrator access required." }, { status: 403 });

    const url = new URL(request.url);
    const amount = Number(url.searchParams.get("amount"));
    const destination = url.searchParams.get("destination") || "mobile";
    let wallet = url.searchParams.get("wallet");
    if (!Number.isSafeInteger(amount) || amount < 3000 || amount % 100 !== 0) {
      return NextResponse.json({ error: "Amount must be at least 3000 cents and a whole-shilling multiple." }, { status: 422 });
    }
    if (!["mobile", "till", "paybill", "bank"].includes(destination)) {
      return NextResponse.json({ error: "Unsupported payout destination." }, { status: 422 });
    }
    if (!wallet) {
      const { payload: balances } = await cyzoraRequest("/wallets", { method: "GET" });
      wallet = balances.api_payout_wallet === "payouts" ? "payouts" : "collections";
    }
    if (!["collections", "payouts"].includes(wallet)) return NextResponse.json({ error: "Unsupported wallet." }, { status: 422 });
    const query = new URLSearchParams({ amount: String(amount), wallet, destination });
    const { payload } = await cyzoraRequest("/payouts/fee-preview?" + query.toString(), { method: "GET" });
    return NextResponse.json(payload);
  } catch (error) {
    const result = cyzoraErrorResponse(error);
    return NextResponse.json(result.body, { status: result.status });
  }
}
