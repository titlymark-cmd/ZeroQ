import Link from "next/link";
import { signOut } from "@/app/auth/actions";
import { createReportingSlot, reviewApplication, reviewDocument, scanAdmissionPass, assignStaffToSchool } from "@/app/dashboard/staff-actions";
import { requireRole } from "@/lib/supabase/require-user";
import { createClient } from "@/lib/supabase/server";

type Params = { error?: string; success?: string; scan?: string };

export default async function StaffDashboard({ searchParams }: { searchParams: Promise<Params> }) {
  const [{ user, profile }, params, supabase] = await Promise.all([
    requireRole(["school_admin", "teacher", "gate_officer", "platform_admin"]),
    searchParams,
    createClient(),
  ]);
  const { data: staffMemberships } = await supabase.from("school_staff")
    .select("school_id,role,schools(id,name,county)")
    .eq("user_id", user.id).eq("active", true);
  const { data: adminSchools } = profile.role === "platform_admin"
    ? await supabase.from("schools").select("id,name,county").eq("is_active", true).order("name")
    : { data: null };
  const memberships = profile.role === "platform_admin"
    ? (adminSchools ?? []).map(s => ({ school_id: s.id, role: "school_admin", schools: s }))
    : (staffMemberships ?? []);
  const schoolIds = memberships.map(m => m.school_id);
  const isAdmin = profile.role === "platform_admin" || profile.role === "school_admin";
  const canScan = profile.role === "school_admin" || profile.role === "gate_officer";

  const { data: applications } = schoolIds.length
    ? await supabase.from("applications")
      .select("id,school_id,learner_id,status,application_number,created_at,decision_note")
      .in("school_id", schoolIds).order("created_at", { ascending: false }).limit(100)
    : { data: [] as any[] };
  const learnerIds = [...new Set((applications ?? []).map(a => a.learner_id))];
  const { data: learners } = learnerIds.length
    ? await supabase.from("learners").select("id,first_name,last_name,zeroq_id,kjsea_reference,boarding_preference,career_interests").in("id", learnerIds)
    : { data: [] as any[] };
  const applicationIds = (applications ?? []).map(a => a.id);
  const { data: documents } = applicationIds.length
    ? await supabase.from("application_documents").select("id,application_id,document_type,status,original_filename,review_note").in("application_id", applicationIds)
    : { data: [] as any[] };
  const { data: slots } = schoolIds.length
    ? await supabase.from("reporting_slots").select("id,school_id,starts_at,ends_at,capacity").in("school_id", schoolIds).order("starts_at")
    : { data: [] as any[] };

  const scanParts = params.scan?.split("|") ?? [];
  return <main className="min-h-screen bg-[#07100d] px-4 py-7 text-[#f4f4ed] sm:px-6"><div className="mx-auto max-w-6xl">
    <header className="flex items-center justify-between border-b border-white/10 pb-5"><Link href="/" className="text-lg font-semibold">zero<span className="text-emerald-300">q</span></Link><div className="flex items-center gap-4"><span className="hidden text-sm text-white/50 sm:block">{user.email}</span><form action={signOut}><button className="rounded-lg border border-white/15 px-4 py-2 text-sm">Sign out</button></form></div></header>
    <section className="py-9"><p className="text-xs font-semibold tracking-[.2em] text-emerald-300">SCHOOL OPERATIONS</p><h1 className="mt-2 text-3xl font-semibold">Admissions workspace</h1><p className="mt-2 text-sm text-white/55">Review applications, verify documents and manage reporting appointments.</p></section>
    {params.error && <p role="alert" className="mb-4 rounded-xl bg-red-400/10 p-3 text-sm text-red-200">{params.error}</p>}
    {params.success && <p role="status" className="mb-4 rounded-xl bg-emerald-400/10 p-3 text-sm text-emerald-200">{params.success}</p>}
    {params.scan && <div className="mb-5 rounded-xl border border-white/10 bg-white/[0.04] p-4"><b className="capitalize">Scan result: {scanParts[0]}</b><p className="mt-1 text-sm text-white/60">{scanParts.slice(1).join(" · ") || "No additional details"}</p></div>}
    <div className="grid gap-5 lg:grid-cols-[1.2fr_.8fr]">
      <section className="rounded-2xl border border-white/10 bg-white/[0.035] p-5"><div className="flex items-center justify-between"><h2 className="text-lg font-semibold">Applications queue</h2><span className="text-xs text-white/45">{applications?.length ?? 0} records</span></div>
        {!applications?.length ? <p className="mt-5 text-sm text-white/50">No applications are assigned to your staff account yet.</p> : <div className="mt-4 space-y-4">{applications.map(app=>{const learner=learners?.find(l=>l.id===app.learner_id);const docs=(documents??[]).filter(d=>d.application_id===app.id);return <article key={app.id} className="rounded-xl border border-white/10 bg-black/20 p-4"><div className="flex flex-wrap items-start justify-between gap-2"><div><b>{learner?.first_name} {learner?.last_name}</b><p className="mt-1 text-xs text-white/45">{app.application_number ?? app.id} · {learner?.zeroq_id ?? "Learner ID pending"}</p><p className="mt-1 text-xs text-white/45">{learner?.kjsea_reference ? `KJSEA: ${learner.kjsea_reference} · ` : ""}{learner?.boarding_preference ?? "Boarding preference not set"}</p></div><span className="rounded-full bg-white/10 px-3 py-1 text-xs capitalize text-emerald-200">{app.status.replace("_"," ")}</span></div>
          {docs.map(doc=><div key={doc.id} className="mt-3 rounded-lg border border-white/10 p-3"><div className="flex justify-between gap-2 text-xs"><span>{doc.document_type} · {doc.original_filename}</span><span className="capitalize text-white/50">{doc.status}</span></div>{isAdmin && <form action={reviewDocument} className="mt-2 flex flex-wrap gap-2"><input type="hidden" name="documentId" value={doc.id}/><input name="note" placeholder="Review note (optional)" defaultValue={doc.review_note ?? ""} className="min-w-0 flex-1 rounded-md bg-black/30 px-2 py-2 text-xs"/><button name="status" value="verified" className="rounded-md bg-emerald-300 px-3 py-2 text-xs font-semibold text-[#07100d]">Verify</button><button name="status" value="rejected" className="rounded-md border border-red-400/30 px-3 py-2 text-xs text-red-200">Reject</button></form>}</div>)}
          {isAdmin && <form action={reviewApplication} className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]"><input type="hidden" name="applicationId" value={app.id}/><select name="status" defaultValue={app.status} className="rounded-lg border border-white/10 bg-[#101b16] px-3 py-2 text-xs"><option value="under_review">Under review</option><option value="needs_correction">Needs correction</option><option value="accepted">Accept</option><option value="waitlisted">Waitlist</option><option value="rejected">Reject</option></select><input name="note" defaultValue={app.decision_note ?? ""} placeholder="Decision note (optional)" className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs"/><button className="rounded-lg bg-emerald-300 px-3 py-2 text-xs font-semibold text-[#07100d]">Save review</button></form>}
        </article>})}</div>}
      </section>
      <aside className="space-y-5">
        {canScan && <section className="rounded-2xl border border-white/10 bg-white/[0.035] p-5"><h2 className="text-lg font-semibold">Gate pass verification</h2><p className="mt-1 text-sm text-white/50">Enter the 10-character token from a learner’s admission pass.</p>{!memberships?.length ? <p className="mt-4 text-sm text-amber-200">Your account has no active school assignment.</p> : <form action={scanAdmissionPass} className="mt-4 space-y-3"><select required name="schoolId" className="w-full rounded-lg border border-white/10 bg-[#101b16] px-3 py-3 text-sm">{memberships.map(m=><option key={m.school_id} value={m.school_id}>{(m.schools as any)?.name ?? "Assigned school"}</option>)}</select><input required name="token" minLength={10} maxLength={10} pattern="[A-Za-z0-9]{10}" placeholder="ADMISSION TOKEN" className="w-full rounded-lg border border-white/10 bg-black/30 px-3 py-3 font-mono text-center tracking-[.2em] text-white"/><button className="w-full rounded-lg bg-emerald-300 px-4 py-3 text-sm font-semibold text-[#07100d]">Verify pass</button></form>}</section>}
        {isAdmin && <section className="rounded-2xl border border-white/10 bg-white/[0.035] p-5"><h2 className="text-lg font-semibold">Create reporting slot</h2><p className="mt-1 text-sm text-white/50">Set a future admission reporting window and capacity.</p>{!memberships?.length ? <p className="mt-4 text-sm text-amber-200">Assign this account to a school first.</p> : <form action={createReportingSlot} className="mt-4 space-y-3"><select required name="schoolId" className="w-full rounded-lg border border-white/10 bg-[#101b16] px-3 py-3 text-sm">{memberships.map(m=><option key={m.school_id} value={m.school_id}>{(m.schools as any)?.name ?? "Assigned school"}</option>)}</select><label className="block text-xs text-white/60">Starts<input required type="datetime-local" name="startsAt" className="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-white"/></label><label className="block text-xs text-white/60">Ends<input required type="datetime-local" name="endsAt" className="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-white"/></label><label className="block text-xs text-white/60">Capacity<input required type="number" name="capacity" min="1" max="500" defaultValue="40" className="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-white"/></label><button className="w-full rounded-lg bg-emerald-300 px-4 py-3 text-sm font-semibold text-[#07100d]">Create slot</button></form>}</section>}
        {profile.role === "platform_admin" && <section className="rounded-2xl border border-emerald-300/20 bg-emerald-300/[0.04] p-5"><h2 className="text-lg font-semibold">Assign school staff</h2><p className="mt-1 text-sm text-white/50">The person must already have a ZeroQ account. They will receive their role and school access immediately.</p><form action={assignStaffToSchool} className="mt-4 grid gap-3 sm:grid-cols-3"><input required type="email" name="email" placeholder="Staff account email" className="rounded-lg border border-white/10 bg-black/30 px-3 py-3 text-sm text-white"/><select required name="schoolId" className="rounded-lg border border-white/10 bg-[#101b16] px-3 py-3 text-sm">{memberships.map(m=><option key={m.school_id} value={m.school_id}>{(m.schools as any)?.name ?? "School"}</option>)}</select><select required name="role" className="rounded-lg border border-white/10 bg-[#101b16] px-3 py-3 text-sm"><option value="school_admin">School admin</option><option value="teacher">Teacher</option><option value="gate_officer">Gate officer</option></select><button className="rounded-lg bg-emerald-300 px-4 py-3 text-sm font-semibold text-[#07100d] sm:col-span-3">Assign staff account</button></form></section>}
      <section className="rounded-2xl border border-white/10 bg-white/[0.035] p-5"><h2 className="text-lg font-semibold">Reporting schedule</h2>{!slots?.length ? <p className="mt-3 text-sm text-white/50">No reporting slots yet.</p> : <div className="mt-3 space-y-2">{slots.map(slot=><div key={slot.id} className="rounded-lg bg-black/20 p-3 text-xs"><b>{new Date(slot.starts_at).toLocaleString("en-KE",{dateStyle:"medium",timeStyle:"short",timeZone:"Africa/Nairobi"})}</b><p className="mt-1 text-white/50">Capacity: {slot.capacity} · Ends {new Date(slot.ends_at).toLocaleTimeString("en-KE",{timeStyle:"short",timeZone:"Africa/Nairobi"})}</p></div>)}</div>}</section>
      </aside>
    </div>
  </div></main>;
}
