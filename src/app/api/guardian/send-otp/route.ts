import { NextResponse } from "next/server";
import { sendGuardianOtp } from "@/lib/guardian-sms";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const required = ["zeroqId", "kjseaReference", "guardianName", "guardianRelationship", "guardianPhone"];
    if (required.some((key) => typeof body?.[key] !== "string" || !body[key].trim())) {
      return NextResponse.json({ error: "Complete all guardian details before requesting the code." }, { status: 400 });
    }
    const result = await sendGuardianOtp({
      zeroqId: body.zeroqId.trim(),
      kjseaReference: body.kjseaReference.trim(),
      guardianName: body.guardianName.trim(),
      guardianRelationship: body.guardianRelationship.trim(),
      guardianPhone: body.guardianPhone.trim(),
    });
    return NextResponse.json({ intakeId: result.intakeId, sent: true, provider: "Mobile Sasa" });
  } catch (error) {
    const message = error instanceof Error ? error.message : "The guardian SMS could not be sent. Please try again.";
    const status = /too many|valid Kenyan|complete/i.test(message) ? 429 : 502;
    return NextResponse.json({ error: message }, { status });
  }
}
