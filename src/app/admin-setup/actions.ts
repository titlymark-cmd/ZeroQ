"use server";
import { timingSafeEqual } from "node:crypto";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
type State = { error?: string };
function tokenMatches(value: string) {
  const expected = process.env.ZEROQ_ADMIN_SETUP_TOKEN || "";
  if (!expected || !value || expected.length !== value.length) return false;
  return timingSafeEqual(Buffer.from(expected), Buffer.from(value));
}
export async function completeAdminSetup(_previous: State, formData: FormData): Promise<State> {
  const token = String(formData.get("setupToken") ?? "");
  const fullName = String(formData.get("fullName") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const phone = String(formData.get("phone") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");
  if (!tokenMatches(token)) return { error: "This setup link is invalid or has expired. Use the normal login page." };
  if (fullName.length < 2 || fullName.length > 100) return { error: "Enter your full name." };
  if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email) || email.length > 254) return { error: "Enter a valid email address." };
  if (phone.length > 24) return { error: "Enter a valid phone number." };
  if (password.length < 12 || password.length > 128) return { error: "Use a password with at least 12 characters." };
  if (password !== confirmPassword) return { error: "The passwords do not match." };
  const admin = createAdminClient();
  const { count: adminCount, error: countError } = await admin.from("profiles").select("id", { count: "exact", head: true }).eq("role", "platform_admin");
  if (countError || (adminCount ?? 0) > 0) return { error: "Administrator setup has already been completed. Please sign in." };
  const { data: allowed, error: allowError } = await admin.schema("zeroq_private").from("platform_admin_bootstrap_allowlist").select("email").eq("email", email).maybeSingle();
  if (allowError || !allowed) return { error: "This email address is not authorised for the one-time administrator setup." };
  const { data: listed, error: listError } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (listError) return { error: "We could not verify the account. Please try again." };
  const existing = listed.users.find((user) => user.email?.toLowerCase() === email);
  let userId = existing?.id;
  if (existing) {
    const { error } = await admin.auth.admin.updateUserById(existing.id, { password, email_confirm: true, user_metadata: { ...(existing.user_metadata ?? {}), full_name: fullName, phone } });
    if (error) return { error: "We could not update this account. Please try again." };
  } else {
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: fullName, phone, account_type: "platform_admin" } });
    if (error || !data.user) return { error: "We could not create this account. Please try again." };
    userId = data.user.id;
  }
  if (!userId) return { error: "Account setup could not be completed." };
  const supabase = await createClient();
  const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
  if (signInError) return { error: "The account was prepared, but sign-in failed. Please use the password recovery link and try again." };
  const { data: bootstrapped, error: bootstrapError } = await supabase.rpc("zeroq_bootstrap_first_admin");
  if (bootstrapError || bootstrapped !== true) {
    await supabase.auth.signOut({ scope: "local" });
    return { error: "The administrator could not be activated. The one-time setup remains protected; please contact support." };
  }
  await admin.from("profiles").update({ full_name: fullName, phone }).eq("id", userId);
  redirect("/dashboard/staff");
}
