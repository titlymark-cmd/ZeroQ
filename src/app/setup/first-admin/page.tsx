import Link from "next/link";
import { redirect } from "next/navigation";
import { bootstrapFirstAdmin } from "@/app/setup/first-admin/actions";
import { requireUser } from "@/lib/supabase/require-user";

export default async function FirstAdminSetup({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const [{ user, profile }, params] = await Promise.all([requireUser(), searchParams]);
  if (profile.role === "platform_admin") redirect("/dashboard/staff");
  return <main className="grid min-h-screen place-items-center bg-[#07100d] px-5 py-10 text-[#f4f4ed]">
    <section className="w-full max-w-lg rounded-3xl border border-white/10 bg-white/[0.04] p-8">
      <Link href="/" className="text-sm font-semibold">zero<span className="text-emerald-300">q</span></Link>
      <p className="mt-8 text-xs font-semibold tracking-[.2em] text-emerald-300">INITIAL PLATFORM SETUP</p>
      <h1 className="mt-3 text-2xl font-semibold">Activate platform administrator</h1>
      <p className="mt-3 text-sm leading-6 text-white/60">This is a one-time setup step. Only the verified email address explicitly allowlisted by the ZeroQ owner can activate the first administrator account.</p>
      <p className="mt-5 rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-white/70">{user.email}</p>
      {params.error && <p role="alert" className="mt-4 rounded-xl bg-red-400/10 p-3 text-sm text-red-200">{params.error}</p>}
      <form action={bootstrapFirstAdmin} className="mt-6">
        <button className="w-full rounded-xl bg-emerald-300 px-4 py-3 text-sm font-semibold text-[#07100d]">Activate administrator access</button>
      </form>
      <p className="mt-4 text-xs leading-5 text-white/40">If this address has not been allowlisted, the operation will be rejected. No role is granted by signing up alone.</p>
    </section>
  </main>;
}
