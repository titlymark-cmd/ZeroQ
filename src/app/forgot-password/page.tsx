import Link from "next/link";
import { requestPasswordReset } from "@/app/auth/actions";

export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ sent?: string }> }) {
  const params = await searchParams;
  return <main className="min-h-screen grid place-items-center bg-[#07100d] px-5 py-10 text-[#f4f4ed]"><section className="w-full max-w-md rounded-3xl border border-white/10 bg-white/[0.04] p-8 shadow-2xl">
    <Link href="/" className="text-sm font-semibold">zero<span className="text-emerald-300">q</span></Link>
    <h1 className="mt-8 text-3xl font-semibold">Reset your password</h1>
    <p className="mt-2 text-sm text-white/60">Enter the email address on your account. We’ll send a reset link if it exists.</p>
    {params.sent && <p className="mt-5 rounded-xl bg-emerald-400/10 p-3 text-sm text-emerald-200">If that account exists, a reset link has been sent.</p>}
    <form action={requestPasswordReset} className="mt-7 space-y-4"><label className="block text-sm text-white/75">Email<input required type="email" name="email" className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-white outline-none focus:border-emerald-300" /></label><button className="w-full rounded-xl bg-emerald-300 px-4 py-3 font-semibold text-[#07100d]">Send reset link</button></form>
    <Link href="/login" className="mt-5 inline-block text-sm text-emerald-300">Back to sign in</Link>
  </section></main>;
}
