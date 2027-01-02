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
    const url = new URL(request.url);
    const applicationId = url.searchParams.get("applicationId") || "";
    const orderId = url.searchParams.get("orderId") || "";
    if (!!applicationId === !!orderId) return NextResponse.json({ error: "Provide one applicationId or orderId." }, { status: 400 });
    const fields = "id,status,amount,currency,receipt_number,provider_reference,verified_at,created_at,metadata";
    let cyzoraQuery = supabase.from("payment_transactions").select(fields)
      .eq("payer_id", user.id).eq("provider", "cyzora");
    let paidQuery = supabase.from("payment_transactions").select(fields)
      .eq("payer_id", user.id).eq("status", "succeeded");
    if (applicationId) {
      const { data: app } = await supabase.from("applications").select("id,learner_id").eq("id", applicationId).maybeSingle();
      if (!app) return NextResponse.json({ error: "Application not found." }, { status: 404 });
      const { data: learner } = await supabase.from("learners").select("id").eq("id", app.learner_id).eq("parent_id", user.id).maybeSingle();
      if (!learner) return NextResponse.json({ error: "Not authorised." }, { status: 403 });
      cyzoraQuery = cyzoraQuery.eq("application_id", applicationId);
      paidQuery = paidQuery.eq("application_id", applicationId);
    } else {
      const { data: order } = await supabase.from("marketplace_orders").select("id").eq("id", orderId).eq("buyer_user_id", user.id).maybeSingle();
      if (!order) return NextResponse.json({ error: "Order not found." }, { status: 404 });
      cyzoraQuery = cyzoraQuery.eq("metadata->>marketplace_order_id", orderId);
      paidQuery = paidQuery.eq("metadata->>marketplace_order_id", orderId);
    }
    const { data: paid, error: paidError } = await paidQuery.order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (paidError) return NextResponse.json({ error: "Could not load payment status." }, { status: 500 });
    if (paid) return NextResponse.json({ payment: { ...paid, payment_method: paid.metadata?.payment_method ?? null, metadata: undefined } });
    const { data, error } = await cyzoraQuery.order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (error) return NextResponse.json({ error: "Could not load payment status." }, { status: 500 });
    return NextResponse.json({ payment: data ? { ...data, payment_method: data.metadata?.payment_method ?? null, metadata: undefined } : null });
  } catch {
    return NextResponse.json({ error: "Not authorised." }, { status: 401 });
  }
}
