import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { User } from "@supabase/supabase-js";

export type ZeroQRole = "parent" | "learner" | "school_admin" | "teacher" | "gate_officer" | "platform_admin";

export async function requireUser(): Promise<{ user: User; profile: { id: string; full_name: string | null; phone: string | null; role: ZeroQRole } }> {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) redirect("/login");

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id,full_name,phone,role")
    .eq("id", user.id)
    .single();

  if (profileError || !profile) redirect("/login?error=Your%20profile%20could%20not%20be%20loaded");
  return { user, profile: profile as { id: string; full_name: string | null; phone: string | null; role: ZeroQRole } };
}

export async function requireRole(roles: ZeroQRole[]) {
  const result = await requireUser();
  if (!roles.includes(result.profile.role)) redirect("/dashboard?error=You%20do%20not%20have%20permission");
  return result;
}
