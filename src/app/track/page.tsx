import Link from "next/link";
import { redirect } from "next/navigation";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

type TrackingRecord = {
  school: string;
  status: string;
  application_number: string | null;
  slot_starts_at: string | null;
};

type SearchParams = { zeroqId?: string };

const statusCopy: Record<string, { title: string; detail: string }> = {
  draft: { title: "Draft saved", detail: "Your application has been created but has not yet been submitted." },
  submitted: { title: "Application submitted", detail: "Your application has been received and is awaiting review." },
  under_review: { title: "Under review", detail: "The school admissions team is reviewing the application." },
  needs_correction: { title: "Action required", detail: "Please sign in to your guardian account and review the school's correction note." },
  accepted: { title: "Accepted", detail: "The application has been accepted. Check your guardian dashboard for the next steps." },
  waitlisted: { title: "Waitlisted", detail: "The application is currently on the school's waiting list." },
  rejected: { title: "Decision recorded", detail: "A decision has been recorded. Sign in to your guardian account for any available details." },
  withdrawn: { title: "Withdrawn", detail: "This application has been withdrawn." },
};

export default async function TrackPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const [params, supabase] = await Promise.all([searchParams, createClient()]);
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/track");
  const { data: profile, error: profileError } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profileError || profile?.role !== "parent") redirect("/dashboard?error=Guardian%20access%20is%20required%20to%20track%20learners");
  const zeroqId = (params.zeroqId ?? "").trim().toUpperCase().slice(0, 40);
  let records: TrackingRecord[] = [];
  let lookupError = "";

  if (zeroqId) {
    const { data, error } = await supabase.rpc("zeroq_track", { p_zeroq_id: zeroqId });
    if (error) lookupError = "We could not retrieve this learner's applications. Please try again.";
    else if (Array.isArray(data)) records = data as TrackingRecord[];
  }

  return (
    <main className="min-h-screen bg-[#04130d] px-4 py-8 text-[#effbf3] sm:px-6">
      <div className="mx-auto max-w-3xl">
        <header className="flex items-center justify-between border-b border-white/10 pb-5">
          <Link href="/" className="text-xl font-extrabold tracking-tight">Zero<span className="text-[#39D353]">Q</span></Link>
          <nav className="flex items-center gap-4 text-sm text-white/60">
            <Link href="/dashboard" className="hover:text-[#39D353]">Guardian dashboard</Link>
            <Link href="/" className="hover:text-[#39D353]">Home</Link>
          </nav>
        </header>

        <section className="py-10">
          <p className="text-xs font-bold tracking-[.22em] text-[#39D353]">LEARNER APPLICATION TRACKING</p>
          <h1 className="mt-3 text-4xl font-extrabold tracking-tight sm:text-5xl">Your journey,<br/><span className="text-[#39D353]">clearly in view.</span></h1>
          <p className="mt-4 max-w-xl text-sm leading-7 text-white/60">Enter the ZeroQ ID for a learner already linked to your guardian account. For privacy, tracking is only available after you sign in with the authorised guardian account.</p>
        </section>

        <form method="get" className="rounded-2xl border border-[#39D353]/20 bg-white/[0.035] p-5 shadow-2xl sm:p-7">
          <label htmlFor="zeroqId" className="block text-sm font-semibold text-white/80">Learner ZeroQ ID</label>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row">
            <input id="zeroqId" name="zeroqId" required maxLength={40} defaultValue={zeroqId} placeholder="e.g. ZQ-2027-000001" className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/30 px-4 py-3 font-mono text-sm uppercase tracking-wider text-white outline-none focus:border-[#39D353]"/>
            <button type="submit" className="rounded-xl bg-[#39D353] px-6 py-3 text-sm font-bold text-[#04130d] transition hover:bg-[#7af08b]">Check progress</button>
          </div>
          <p className="mt-3 text-xs text-white/40">Your ZeroQ ID appears on the learner profile in your guardian dashboard.</p>
        </form>

        {lookupError && <p role="alert" className="mt-5 rounded-xl border border-red-400/20 bg-red-400/10 p-4 text-sm text-red-200">{lookupError}</p>}
        {zeroqId && !lookupError && records.length === 0 && <div className="mt-5 rounded-xl border border-white/10 bg-white/[0.03] p-5"><h2 className="font-semibold">No applications found</h2><p className="mt-2 text-sm leading-6 text-white/55">We couldn't find applications for this ZeroQ ID under your guardian account. Check the ID or confirm that this learner is linked to your account.</p></div>}

        {records.length > 0 && <section className="mt-7 space-y-4" aria-live="polite">
          <div className="flex items-center justify-between"><h2 className="text-lg font-bold">Application updates</h2><span className="text-xs text-white/40">{records.length} record(s)</span></div>
          {records.map((record, index) => {
            const state = statusCopy[record.status] ?? { title: record.status.replaceAll("_", " "), detail: "Your application status has been updated." };
            return <article key={record.application_number ?? index} className="rounded-2xl border border-white/10 bg-white/[0.035] p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><p className="text-xs tracking-wide text-white/40">SCHOOL</p><h3 className="mt-1 text-lg font-bold">{record.school}</h3><p className="mt-1 text-xs text-white/40">{record.application_number ?? "Application reference pending"}</p></div>
                <span className="rounded-full border border-[#39D353]/30 bg-[#39D353]/10 px-3 py-1.5 text-xs font-semibold capitalize text-[#8cf49b]">{state.title}</span>
              </div>
              <p className="mt-4 text-sm leading-6 text-white/65">{state.detail}</p>
              {record.slot_starts_at && <div className="mt-4 rounded-xl border border-[#39D353]/20 bg-[#39D353]/[0.06] p-3"><p className="text-xs font-semibold text-[#8cf49b]">REPORTING APPOINTMENT</p><p className="mt-1 text-sm text-white/80">{new Date(record.slot_starts_at).toLocaleString("en-KE", { dateStyle: "full", timeStyle: "short", timeZone: "Africa/Nairobi" })}</p></div>}
            </article>;
          })}
        </section>}

        <footer className="mt-10 border-t border-white/10 pt-5 text-xs text-white/35">ZeroQ · Learner information is only shown to the linked guardian account.</footer>
      </div>
    </main>
  );
}
