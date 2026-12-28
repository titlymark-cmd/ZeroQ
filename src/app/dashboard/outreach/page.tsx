import Link from "next/link";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/supabase/require-user";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { SchoolOutreachPanel } from "./outreach-panel";
import "./outreach.css";

export default async function SchoolOutreachPage() {
  await requireRole(["platform_admin"]);
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) redirect("/dashboard/staff?error=Outreach%20database%20configuration%20is%20missing");
  const db = createAdminClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  const [contactsResult, logsResult, totalResult, eligibleResult, acceptedResult, failedResult, optedOutResult] = await Promise.all([
    db.from("school_outreach_contacts").select("id,school_name,phone,category,verification_status,sms_status,opted_out,last_sms_at,last_sms_error").order("school_name").limit(500),
    db.from("school_outreach_campaign_logs").select("id,total_recipients,accepted_count,failed_count,created_at").order("created_at", { ascending: false }).limit(10),
    db.from("school_outreach_contacts").select("id", { count: "exact", head: true }),
    db.from("school_outreach_contacts").select("id", { count: "exact", head: true }).eq("opted_out", false).neq("sms_status", "accepted"),
    db.from("school_outreach_contacts").select("id", { count: "exact", head: true }).eq("sms_status", "accepted"),
    db.from("school_outreach_contacts").select("id", { count: "exact", head: true }).eq("sms_status", "failed"),
    db.from("school_outreach_contacts").select("id", { count: "exact", head: true }).eq("opted_out", true),
  ]);
  const metrics = {
    total: totalResult.count ?? 0,
    eligible: eligibleResult.count ?? 0,
    accepted: acceptedResult.count ?? 0,
    failed: failedResult.count ?? 0,
    optedOut: optedOutResult.count ?? 0,
  };
  return <main className="outreach-page">
    <div className="outreach-shell">
      <header className="outreach-topbar">
        <Link href="/dashboard/staff" className="outreach-brand">Zero<span>Q</span><small>PLATFORM</small></Link>
        <Link href="/dashboard/staff" className="outreach-back">← Dashboard</Link>
      </header>
      <section className="outreach-hero">
        <div><p className="outreach-kicker">SCHOOL ACQUISITION · CRM</p><h1>Outreach workspace</h1><p>Build your school network, run carefully controlled campaigns and track onboarding progress.</p></div>
        <span className="outreach-hero-mark">ZQ<span>↗</span></span>
      </section>
      <SchoolOutreachPanel initialContacts={contactsResult.data ?? []} totalCount={metrics.total} metrics={metrics} />
      <section className="outreach-history">
        <div className="outreach-section-heading"><div><p className="outreach-kicker">CAMPAIGN LOG</p><h2>Recent activity</h2></div><span>{logsResult.data?.length ?? 0} latest campaigns</span></div>
        {!logsResult.data?.length ? <div className="outreach-empty">No campaigns have been sent yet. Your first campaign will appear here.</div> : <div className="outreach-log-list">{logsResult.data.map(log=><article key={log.id} className="outreach-log-row"><div className="outreach-log-date"><b>{new Date(log.created_at).toLocaleDateString("en-KE",{day:"numeric",month:"short",year:"numeric",timeZone:"Africa/Nairobi"})}</b><small>{new Date(log.created_at).toLocaleTimeString("en-KE",{hour:"2-digit",minute:"2-digit",timeZone:"Africa/Nairobi"})}</small></div><div className="outreach-log-stat"><b>{log.total_recipients}</b><small>Attempted</small></div><div className="outreach-log-stat is-good"><b>{log.accepted_count}</b><small>Accepted</small></div><div className="outreach-log-stat is-bad"><b>{log.failed_count}</b><small>Failed</small></div><div className="outreach-log-progress"><span style={{width:`${log.total_recipients ? Math.round(log.accepted_count / log.total_recipients * 100) : 0}%`}}/></div></article>)}</div>}
        <p className="outreach-footnote">MobileSasa provider acceptance is not proof of delivery to a handset. Use the school contact list to manage follow-up and verify onboarding directly.</p>
      </section>
    </div>
  </main>;
}
