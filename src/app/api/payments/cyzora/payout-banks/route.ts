import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { cyzoraRequest, cyzoraErrorResponse } from "@/lib/cyzora/server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
    if (profile?.role !== "platform_admin") return NextResponse.json({ error: "Platform administrator access required." }, { status: 403 });
    const { payload } = await cyzoraRequest("/payout-banks", { method: "GET" });
    return NextResponse.json(payload);
  } catch (error) {
    const result = cyzoraErrorResponse(error);
    return NextResponse.json(result.body, { status: result.status });
  }
}
