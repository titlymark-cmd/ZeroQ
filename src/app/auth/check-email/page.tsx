import Link from "next/link";

export default function CheckEmailPage() {
  return <main className="min-h-screen grid place-items-center bg-[#07100d] px-5 text-[#f4f4ed]">
    <section className="w-full max-w-md rounded-3xl border border-white/10 bg-white/[0.04] p-8 text-center shadow-2xl">
      <div className="mx-auto mb-5 grid h-14 w-14 place-items-center rounded-2xl bg-emerald-400/10 text-emerald-300 text-2xl">✓</div>
      <p className="text-xs font-semibold tracking-[.22em] text-emerald-300">ZEROQ ACCOUNT</p>
      <h1 className="mt-3 text-3xl font-semibold">Check your email</h1>
      <p className="mt-3 text-sm leading-6 text-white/65">We’ve sent a confirmation link if the address can receive mail. Open it to verify your account and continue to your dashboard.</p>
      <Link className="mt-7 inline-flex rounded-xl bg-emerald-300 px-5 py-3 text-sm font-semibold text-[#07100d]" href="/login">Back to sign in</Link>
    </section>
  </main>;
}
