import Link from "next/link";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/supabase/require-user";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { SchoolOutreachPanel } from "./outreach-panel";

export default async function SchoolOutreachPage() {
  await requireRole(["platform_admin"]);
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) redirect("/dashboard/staff?error=Outreach%20database%20configuration%20is%20missing");
  const db = createAdminClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  const [{ data: contacts }, { data: logs }, { count }] = await Promise.all([
    db.from("school_outreach_contacts").select("id,school_name,phone,category,verification_status,sms_status,opted_out").order("school_name").limit(500),
    db.from("school_outreach_campaign_logs").select("id,total_recipients,accepted_count,failed_count,created_at").order("created_at", { ascending: false }).limit(10),
    db.from("school_outreach_contacts").select("id", { count: "exact", head: true }),
  ]);
  return <main className="min-h-screen bg-[#07100d] px-4 py-7 text-[#f4f4ed] sm:px-6"><div className="mx-auto max-w-6xl">
    <header className="flex items-center justify-between border-b border-white/10 pb-5"><Link href="/dashboard/staff" className="text-lg font-semibold">Zero<span className="text-emerald-300">Q</span> <span className="text-xs font-normal text-white/40">ADMIN</span></Link><Link href="/dashboard/staff" className="rounded-lg border border-white/15 px-4 py-2 text-sm">Back to dashboard</Link></header>
    <section className="py-8"><p className="text-xs font-semibold tracking-[.2em] text-emerald-300">PLATFORM ADMIN · OUTREACH</p><h1 className="mt-2 text-3xl font-semibold">School outreach</h1><p className="mt-2 max-w-2xl text-sm text-white/55">Import school vCards once, write one message and personalise it automatically for each school.</p></section>
    <SchoolOutreachPanel initialContacts={contacts ?? []} totalCount={count ?? 0} />
    <section className="mt-8 rounded-2xl border border-white/10 bg-white/[0.035] p-5"><h2 className="text-lg font-semibold">Recent campaign activity</h2>{!logs?.length ? <p className="mt-3 text-sm text-white/45">No campaigns sent yet.</p> : <div className="mt-4 space-y-2">{logs.map(log=><div key={log.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/20 p-3 text-sm"><span>{new Date(log.created_at).toLocaleString("en-KE",{dateStyle:"medium",timeStyle:"short",timeZone:"Africa/Nairobi"})}</span><span className="text-emerald-200">{log.accepted_count} accepted</span><span className="text-red-200">{log.failed_count} failed</span><span className="text-white/45">{log.total_recipients} attempted</span></div>)}</div>}</section>
    <p className="mt-8 text-xs text-white/35">ZeroQ · Outreach sends are logged. MobileSasa acceptance does not prove delivery to a handset.</p>
  </div></main>;
}
