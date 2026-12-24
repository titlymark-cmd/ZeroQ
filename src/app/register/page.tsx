import Link from "next/link";
import { signUp } from "@/app/auth/actions";

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const params = await searchParams;
  return <main className="min-h-screen grid place-items-center bg-[#07100d] px-5 py-10 text-[#f4f4ed]">
    <section className="w-full max-w-md rounded-3xl border border-white/10 bg-white/[0.04] p-8 shadow-2xl">
      <Link href="/" className="brand auth-brand" aria-label="ZeroQ home"><span className="brand-symbol"><img src="/images/zeroq-icon.webp" alt="" /></span><span className="brand-word">Zero<span>Q</span><small>ADMISSIONS, MADE CLEAR</small></span></Link>
      <p className="mt-8 text-xs font-semibold tracking-[.22em] text-emerald-300">PARENT / GUARDIAN ACCOUNT</p>
      <h1 className="mt-3 text-3xl font-semibold">Create your account</h1>
      <p className="mt-2 text-sm text-white/60">Use your own contact details to manage a learner’s application.</p>
      {params.error && <p role="alert" className="mt-5 rounded-xl border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-200">{params.error}</p>}
      <form action={signUp} className="mt-7 space-y-4">
        <label className="block text-sm text-white/75">Full name<input required minLength={2} maxLength={100} name="fullName" autoComplete="name" className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-white outline-none focus:border-emerald-300" /></label>
        <label className="block text-sm text-white/75">Email<input required type="email" name="email" autoComplete="email" className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-white outline-none focus:border-emerald-300" /></label>
        <label className="block text-sm text-white/75">Phone number <span className="text-white/40">(optional)</span><input type="tel" name="phone" autoComplete="tel" className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-white outline-none focus:border-emerald-300" /></label>
        <label className="block text-sm text-white/75">Password<input required type="password" name="password" minLength={10} autoComplete="new-password" className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-white outline-none focus:border-emerald-300" /><small className="mt-1 block text-white/40">At least 10 characters.</small></label>
        <button className="w-full rounded-xl bg-emerald-300 px-4 py-3 font-semibold text-[#07100d]">Create account</button>
      </form>
      <p className="mt-5 text-sm text-white/55">Already registered? <Link href="/login" className="text-emerald-300">Sign in</Link></p>
    </section>
  </main>;
}
