import { NextResponse } from "next/server";
import { verifyCyzoraPayment } from "@/lib/cyzora/settlement";
import { zeroqSiteUrl } from "@/lib/cyzora/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const site = zeroqSiteUrl();
  const url = new URL(request.url);
  const reference = url.searchParams.get("reference");
  if (!reference) return NextResponse.redirect(site + "/dashboard?payment=verification_required");
  try {
    // The callback query string is untrusted. Only the server-to-server verify
    // response can advance the local payment state.
    const result = await verifyCyzoraPayment(reference);
    if (result.status === "succeeded") return NextResponse.redirect(site + "/dashboard?payment=verified");
    if (result.status === "failed" || result.status === "expired") {
      return NextResponse.redirect(site + "/dashboard?payment=failed");
    }
    return NextResponse.redirect(site + "/dashboard?payment=pending");
  } catch {
    return NextResponse.redirect(site + "/dashboard?payment=verification_pending");
  }
}
