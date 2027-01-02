import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyCyzoraPayment } from "@/lib/cyzora/settlement";
import { cyzoraErrorResponse } from "@/lib/cyzora/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Sign in to verify this payment." }, { status: 401 });
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
    if (!profile || !["parent", "platform_admin"].includes(profile.role)) {
      return NextResponse.json({ error: "Not authorised to verify payments." }, { status: 403 });
    }
    const body = await request.json().catch(() => null);
    const reference = typeof body?.reference === "string" ? body.reference.trim() : "";
    if (!reference || reference.length > 120) return NextResponse.json({ error: "A valid Cyzora reference is required." }, { status: 400 });

    const admin = createAdminClient();
    const { data: payment } = await admin.from("payment_transactions")
      .select("id,payer_id").eq("provider", "cyzora").eq("provider_reference", reference).maybeSingle();
    if (!payment) return NextResponse.json({ error: "Payment reference not found." }, { status: 404 });
    if (profile.role === "parent" && payment.payer_id !== user.id) {
      return NextResponse.json({ error: "This payment does not belong to you." }, { status: 403 });
    }
    const result = await verifyCyzoraPayment(reference);
    return NextResponse.json(result);
  } catch (error) {
    const result = cyzoraErrorResponse(error);
    return NextResponse.json(result.body, { status: result.status });
  }
}
