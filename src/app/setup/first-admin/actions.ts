"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/supabase/require-user";

export async function bootstrapFirstAdmin() {
  await requireUser();
  const supabase = await createClient();
  const { error } = await supabase.rpc("zeroq_bootstrap_first_admin");
  if (error) {
    const message = error.message.includes("email_not_allowlisted")
      ? "This email is not on the one-time administrator allowlist."
      : error.message.includes("platform_admin_already_bootstrapped")
        ? "The first platform administrator has already been created."
        : error.message;
    redirect(`/setup/first-admin?error=${encodeURIComponent(message)}`);
  }
  redirect("/dashboard/staff?success=Platform%20administrator%20account%20activated");
}
