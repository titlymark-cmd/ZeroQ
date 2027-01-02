"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://zeroq.titlymark.workers.dev").replace(/\\/+$/, "");

function safeNextPath(value: FormDataEntryValue | null, fallback = "/dashboard") {
  const path = typeof value === "string" ? value : "";
  return path.startsWith("/") && !path.startsWith("//") ? path : fallback;
}

export async function signUp(formData: FormData) {
  const fullName = String(formData.get("fullName") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const phone = String(formData.get("phone") ?? "").trim();
  const accountType = String(formData.get("accountType") ?? "guardian");

  if (fullName.length < 2 || fullName.length > 100) redirect("/register?error=Enter%20your%20full%20name");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) redirect("/register?error=Enter%20a%20valid%20email");
  if (password.length < 10 || password.length > 128) redirect("/register?error=Password%20must%20be%20at%20least%2010%20characters");
  if (phone && phone.length > 24) redirect("/register?error=Enter%20a%20valid%20phone%20number");

  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullName, phone, account_type: accountType === "school" ? "school_staff_applicant" : "guardian" },
      emailRedirectTo: `${(process.env.NEXT_PUBLIC_SITE_URL || "https://zero-q-nova-elimu-pro.vercel.app").replace(/\/+$/, "")}/auth/callback?next=/dashboard`,
    },
  });

  if (error) redirect(`/register?error=${encodeURIComponent(error.message)}`);
  redirect("/auth/check-email");
}

export async function signIn(_previousState: { error?: string }, formData: FormData): Promise<{ error?: string }> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const next = safeNextPath(formData.get("next"));

  if (!email || !password) return { error: "Enter your email address and password." };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    console.error("ZeroQ sign-in failed:", error.message);
    return { error: "Email or password is incorrect. Check your details or reset your password and try again." };
  }

  // Only the database-allowlisted owner can bootstrap the first platform admin.
  const { data: bootstrapped, error: bootstrapError } = await supabase.rpc("zeroq_bootstrap_first_admin");
  if (!bootstrapError && bootstrapped === true) redirect("/dashboard/staff");
  redirect(next);
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login");
}

export async function requestPasswordReset(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!email) redirect("/forgot-password?sent=1");

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${SITE_URL}/auth/callback?next=/reset-password/update`,
  });
  if (error) {
    console.error("ZeroQ password recovery request failed:", error.message);
    redirect("/forgot-password?error=Unable%20to%20send%20the%20reset%20email.%20Please%20try%20again%20later.");
  }
  // Avoid disclosing whether an account exists.
  redirect("/forgot-password?sent=1");
}
export async function updatePassword(formData: FormData) {
  const password = String(formData.get("password") ?? "");
  if (password.length < 10 || password.length > 128) {
    redirect("/reset-password/update?error=Password%20must%20be%20at%20least%2010%20characters");
  }

  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) redirect("/login?error=Your%20reset%20link%20has%20expired");

  const { error } = await supabase.auth.updateUser({ password });
  if (error) redirect(`/reset-password/update?error=${encodeURIComponent(error.message)}`);
  redirect("/dashboard?passwordUpdated=1");
}
