import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Sign in to view payment status." }, { status: 401 });
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
    if (profile?.role !== "parent") return NextResponse.json({ error: "Not authorised." }, { status: 403 });
    const applicationId = new URL(request.url).searchParams.get("applicationId") || "";
    if (!/^[0-9a-f-]{36}$/i.test(applicationId)) return NextResponse.json({ error: "Invalid application." }, { status: 400 });
    const fields = "id,status,amount,currency,receipt_number,verified_at,created_at";
    const { data: paid, error: paidError } = await supabase.from("payment_transactions")
      .select(fields).eq("application_id", applicationId).eq("payer_id", user.id)
      .eq("status", "succeeded").order("verified_at", { ascending: false }).limit(1).maybeSingle();
    if (paidError) return NextResponse.json({ error: "Could not load payment status." }, { status: 500 });
    if (paid) return NextResponse.json({ payment: paid });
    const { data, error } = await supabase.from("payment_transactions")
      .select(fields).eq("application_id", applicationId).eq("payer_id", user.id).eq("provider", "cyzora")
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (error) return NextResponse.json({ error: "Could not load payment status." }, { status: 500 });
    return NextResponse.json({ payment: data ?? null });
  } catch {
    return NextResponse.json({ error: "Not authorised." }, { status: 401 });
  }
}
