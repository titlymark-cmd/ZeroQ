import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { acceptSchoolInvitation } from "@/app/school-invitation/actions";

type Params = { invite?: string; error?: string };

export default async function AcceptSchoolInvitation({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const invitationId = params.invite ?? "";
  const validId = /^[0-9a-f-]{36}$/i.test(invitationId);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const next = validId ? `/school-invitation/accept?invite=${invitationId}` : "/";
  return <main className="grid min-h-screen place-items-center bg-[#07100d] px-4 py-12 text-[#f4f4ed]">
    <section className="w-full max-w-lg rounded-3xl border border-emerald-300/20 bg-white/[0.04] p-7 shadow-2xl">
      <Link href="/" className="text-sm font-semibold">zero<span className="text-emerald-300">q</span></Link>
      <p className="mt-8 text-xs font-semibold tracking-[.2em] text-emerald-300">SCHOOL ACCOUNT ACTIVATION</p>
      <h1 className="mt-3 text-3xl font-semibold">Set up your ZeroQ access</h1>
      <p className="mt-3 text-sm leading-6 text-white/60">Create a password to activate the school account invited by your school or the ZeroQ platform team. Your school role is assigned by the invitation, not selected here.</p>
      {params.error && <p role="alert" className="mt-5 rounded-xl bg-red-400/10 p-3 text-sm text-red-200">{params.error}</p>}
      {!validId ? <p className="mt-5 rounded-xl border border-amber-300/20 bg-amber-300/[0.06] p-3 text-sm text-amber-100">This invitation link is missing or invalid. Ask the ZeroQ administrator to send a fresh invitation.</p>
      : !user ? <div className="mt-6"><p className="text-sm text-white/60">Open the secure invitation link from your email or SMS to verify your invited email address first.</p><Link className="mt-5 block rounded-xl bg-emerald-300 px-4 py-3 text-center text-sm font-semibold text-[#07100d]" href={`/login?next=${encodeURIComponent(next)}`}>Continue to secure sign in</Link></div>
      : <><p className="mt-5 rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-white/70">Invited email: <b>{user.email}</b></p>
        <form action={acceptSchoolInvitation} className="mt-6 space-y-4">
          <input type="hidden" name="invitationId" value={invitationId}/>
          <label className="block text-sm text-white/70">Create password<input required minLength={10} maxLength={128} type="password" name="password" autoComplete="new-password" className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-white" placeholder="At least 10 characters"/></label>
          <label className="block text-sm text-white/70">Confirm password<input required minLength={10} maxLength={128} type="password" name="confirmation" autoComplete="new-password" className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-white" placeholder="Enter it again"/></label>
          <button className="w-full rounded-xl bg-emerald-300 px-4 py-3 font-semibold text-[#07100d]">Activate school account</button>
        </form>
      </>}
      <p className="mt-5 text-xs leading-5 text-white/40">Invitations are single-use, tied to the invited email address and expire after seven days.</p>
    </section>
  </main>;
}
