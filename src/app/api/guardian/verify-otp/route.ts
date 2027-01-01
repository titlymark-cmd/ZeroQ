import { NextResponse } from "next/server";
import { verifyGuardianOtp } from "@/lib/guardian-sms";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    if (typeof body?.intakeId !== "string" || typeof body?.phone !== "string" ||
        typeof body?.otp !== "string" || typeof body?.signatureName !== "string" ||
        typeof body?.declarationVersion !== "string") {
      return NextResponse.json({ error: "Enter the guardian code and electronic signature." }, { status: 400 });
    }
    await verifyGuardianOtp({
      intakeId: body.intakeId,
      phone: body.phone,
      otp: body.otp,
      signatureName: body.signatureName,
      declarationVersion: body.declarationVersion,
    });
    return NextResponse.json({ verified: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Guardian verification failed. Please try again.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
