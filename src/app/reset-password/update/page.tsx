import Link from "next/link";
import { updatePassword } from "@/app/auth/actions";

export default async function UpdatePasswordPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const params = await searchParams;
  return <main className="min-h-screen grid place-items-center bg-[#07100d] px-5 py-10 text-[#f4f4ed]"><section className="w-full max-w-md rounded-3xl border border-white/10 bg-white/[0.04] p-8 shadow-2xl">
    <Link href="/" className="text-sm font-semibold">zero<span className="text-emerald-300">q</span></Link>
    <h1 className="mt-8 text-3xl font-semibold">Choose a new password</h1>
    {params.error && <p role="alert" className="mt-5 rounded-xl bg-red-400/10 p-3 text-sm text-red-200">{params.error}</p>}
    <form action={updatePassword} className="mt-7 space-y-4"><label className="block text-sm text-white/75">New password<input required type="password" name="password" minLength={10} autoComplete="new-password" className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-white outline-none focus:border-emerald-300" /></label><button className="w-full rounded-xl bg-emerald-300 px-4 py-3 font-semibold text-[#07100d]">Update password</button></form>
  </section></main>;
}
