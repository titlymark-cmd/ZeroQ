import { redirect } from "next/navigation";
import Link from "next/link";
import { ParentAuthShell } from "@/components/parent-auth-shell";
import { AdminSetupForm } from "@/components/admin-setup-form";
import { createAdminClient } from "@/lib/supabase/admin";
export const dynamic = "force-dynamic";
export default async function AdminSetupPage({ searchParams }: { searchParams: Promise<{ key?: string }> }) {
  const { key = "" } = await searchParams;
  const expected = process.env.ZEROQ_ADMIN_SETUP_TOKEN || "";
  if (!expected || key.length !== expected.length || key !== expected) redirect("/login");
  const admin = createAdminClient();
  const { count, error } = await admin.from("profiles").select("id", { count: "exact", head: true }).eq("role", "platform_admin");
  if (error || (count ?? 0) > 0) redirect("/login");
  const { data: allowed, error: allowError } = await admin.schema("zeroq_private").from("platform_admin_bootstrap_allowlist").select("email").limit(1).maybeSingle();
  if (allowError || !allowed?.email) redirect("/login");
  return <ParentAuthShell eyebrow="ONE-TIME SETUP" title="Set up your ZeroQ admin account." description="Create the platform administrator account. This private setup page will lock as soon as your account is activated." footer={<><Link href="/login">Return to school login</Link></>}><AdminSetupForm token={key} allowedEmail={allowed.email} /></ParentAuthShell>;
}
