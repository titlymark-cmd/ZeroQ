"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function acceptSchoolInvitation(formData: FormData) {
  const invitationId = String(formData.get("invitationId") ?? "");
  const password = String(formData.get("password") ?? "");
  const confirmation = String(formData.get("confirmation") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(invitationId)) redirect("/login?error=Invalid%20school%20invitation");
  if (password.length < 10 || password.length > 128) {
    redirect(`/school-invitation/accept?invite=${invitationId}&error=Password%20must%20be%20at%20least%2010%20characters`);
  }
  if (password !== confirmation) {
    redirect(`/school-invitation/accept?invite=${invitationId}&error=Passwords%20do%20not%20match`);
  }
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user || !user.email_confirmed_at) {
    redirect(`/login?next=${encodeURIComponent(`/school-invitation/accept?invite=${invitationId}`)}&error=Open%20the%20invitation%20link%20from%20your%20email%20or%20SMS%20first`);
  }
  const { error: passwordError } = await supabase.auth.updateUser({ password });
  if (passwordError) {
    redirect(`/school-invitation/accept?invite=${invitationId}&error=${encodeURIComponent(passwordError.message)}`);
  }
  const { error } = await supabase.rpc("zeroq_accept_school_invitation", { p_invitation_id: invitationId });
  if (error) {
    redirect(`/school-invitation/accept?invite=${invitationId}&error=${encodeURIComponent(error.message)}`);
  }
  redirect("/dashboard/staff?success=Your%20school%20account%20is%20active.%20Welcome%20to%20ZeroQ.");
}
