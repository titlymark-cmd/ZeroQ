import Link from "next/link";
import { redirect } from "next/navigation";
import { signOut } from "@/app/auth/actions";
import { AdmissionPassButton } from "@/app/dashboard/pass-button";
import { SearchableSchoolSelect } from "@/components/searchable-school-select";
import { addLearner, createDraftApplication, uploadApplicationDocument, submitApplication, bookReportingSlot, cancelReportingSlot } from "@/app/dashboard/actions";
import { requireUser } from "@/lib/supabase/require-user";
import { createClient } from "@/lib/supabase/server";
import "./parent-reference.css";

type Search = { error?: string; success?: string; application?: string; passwordUpdated?: string; track?: string };

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Search> }) {
  const [{ user, profile }, params, supabase] = await Promise.all([requireUser(), searchParams, createClient()]);

  if (profile.role !== "parent") redirect("/dashboard/staff");

  const [{ data: learners }, { data: schools }, { data: periods }] = await Promise.all([
    supabase.from("learners").select("id,first_name,middle_name,last_name,upi_number,county,zeroq_id,created_at").order("created_at",{ascending:false}),
    supabase.from("schools").select("id,name,county").eq("is_active",true).eq("verified",true).order("name"),
    supabase.from("admissions_periods").select("id,name,academic_year").eq("status","open").order("created_at",{ascending:false}),
  ]);
  const learnerIds = (learners ?? []).map(x => x.id);
  const { data: applications } = learnerIds.length
    ? await supabase.from("applications").select("id,learner_id,school_id,admissions_period_id,status,application_number,verification_status,reserved_admission_number,admission_number,stream_name,created_at,schools(name),admissions_periods(name,academic_year)").in("learner_id",learnerIds).order("created_at",{ascending:false})
    : { data: [] as any[] };
  const applicationIds = (applications ?? []).map(x => x.id);
  const schoolIds = [...new Set((applications ?? []).map(x => x.school_id))];
  const { data: slots } = schoolIds.length
    ? await supabase.from("reporting_slots").select("id,school_id,starts_at,ends_at,capacity").in("school_id", schoolIds).gt("starts_at", new Date().toISOString()).order("starts_at")
    : { data: [] as any[] };
  const { data: bookings } = applicationIds.length
    ? await supabase.from("slot_bookings").select("id,slot_id,application_id,reporting_slots(starts_at,ends_at)").in("application_id", applicationIds)
    : { data: [] as any[] };
  const { data: documents } = applicationIds.length
    ? await supabase.from("application_documents").select("id,application_id,document_type,status,original_filename,created_at").in("application_id",applicationIds).order("created_at",{ascending:false})
    : { data: [] as any[] };
  const { data: verificationRuns } = applicationIds.length
    ? await supabase.from("zeroq_verification_runs").select("application_id,outcome,findings,student_message,processed_at").in("application_id",applicationIds)
    : { data: [] as any[] };
  const trackId = (params.track ?? "").trim().toUpperCase();
  const validTrackId = /^ZQ-[A-Z0-9-]{4,32}$/.test(trackId);
  const { data: trackingRows, error: trackingError } = validTrackId
    ? await supabase.rpc("zeroq_track", { p_zeroq_id: trackId })
    : { data: null, error: null };

  const featuredApplication = (applications ?? [])[0];
  const featuredLearner = featuredApplication ? (learners ?? []).find(item => item.id === featuredApplication.learner_id) : (learners ?? [])[0];
  const featuredDocuments = featuredApplication ? (documents ?? []).filter(item => item.application_id === featuredApplication.id) : [];
  const completedDocuments = featuredDocuments.filter(item => item.status === "verified" || item.status === "submitted").length;
  const admissionStage = !featuredApplication || featuredApplication.status === "draft" ? 0
    : featuredApplication.status === "accepted" ? 3
    : completedDocuments > 0 ? 1 : 0;
  const stageLabels = ["Applied", "Documents", "School review", "Admitted"];
  return <main className="parent-portal min-h-screen bg-[#07100d] px-4 py-7 text-[#f4f4ed] sm:px-6">
    <div className="mx-auto max-w-6xl">
      <header className="portal-header flex items-center justify-between border-b border-white/10 pb-5"><Link href="/" className="brand auth-brand" aria-label="ZeroQ home"><span className="brand-symbol"><img src="/images/zeroq-icon.webp" alt="" /></span><span className="brand-word">Zero<span>Q</span><small>ADMISSIONS, MADE CLEAR</small></span></Link><div className="flex items-center gap-4"><span className="hidden text-sm text-white/55 sm:block">{user.email}</span><form action={signOut}><button className="rounded-lg border border-white/15 px-4 py-2 text-sm hover:border-emerald-300">Sign out</button></form></div></header>
      <section className="portal-intro py-9"><p className="text-xs font-semibold tracking-[.2em] text-emerald-300">PARENT / GUARDIAN PORTAL</p><h1 className="mt-2 text-3xl font-semibold">Good day{profile.full_name ? `, ${profile.full_name.split(" ")[0]}` : ""}.</h1><p className="mt-2 text-sm text-white/55">Manage learner profiles and follow their senior school applications.</p></section>
      {featuredLearner && <section className="parent-reference-home">
        <div className="parent-reference-greeting"><div><p>Good evening,</p><h2>Karibu, Parent <span aria-hidden="true">👋</span></h2><small>Track your child’s admission</small></div><span className="parent-live-pill">PARENT</span></div>
        <div className="parent-child-card"><span className="parent-child-avatar">{(featuredLearner.first_name?.[0] ?? "L")+(featuredLearner.last_name?.[0] ?? "")}</span><div><b>{featuredLearner.first_name} {featuredLearner.last_name}</b><small>{featuredApplication ? ((featuredApplication.schools as any)?.name ?? "School application") : "Learner profile"}{featuredApplication?.admission_number ? ` · Adm No. ${featuredApplication.admission_number}` : ""}</small></div><span className="parent-child-status">{featuredApplication ? String(featuredApplication.status).replaceAll("_"," ") : "Profile"}</span></div>
        {featuredApplication && <section className="parent-progress-card"><div className="parent-section-heading"><b>Admission Progress</b><span>Stage {admissionStage+1} of 4</span></div><div className="parent-progress-steps">{stageLabels.map((label,index)=><div key={label} className={`parent-progress-step ${index<=admissionStage?"is-done":""} ${index===admissionStage?"is-current":""}`}><i>{index<admissionStage?"✓":index+1}</i><b>{label}</b><small>{index<admissionStage?"Done":index===admissionStage?"Current":"Pending"}</small></div>)}</div><div className="parent-progress-note">You are here: <b>{stageLabels[admissionStage]}</b></div></section>}
        {featuredApplication && <section className="parent-documents-card"><div className="parent-section-heading"><b>Documents</b><span>{featuredDocuments.length} received</span></div>{featuredDocuments.length ? featuredDocuments.map(doc=><div className="parent-document-row" key={doc.id}><span className={doc.status==="verified"?"is-verified":"is-pending"}>{doc.status==="verified"?"✓":"!"}</span><b>{doc.document_type.replaceAll("_"," ")}</b><small>{doc.status==="verified"?"Verified":String(doc.status).replaceAll("_"," ")}</small></div>) : <p className="parent-empty-docs">No documents uploaded for this application yet.</p>}</section>}
        <section className="parent-fees-placeholder"><div><b>Fees & payment</b><small>School fee balances will appear here when the school payment schedule is connected.</small></div><span>Not connected</span></section>
      </section>}
      {params.error && <p role="alert" className="mb-5 rounded-xl border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-200">{params.error}</p>}
      {params.success && <p role="status" className="mb-5 rounded-xl border border-emerald-400/20 bg-emerald-400/10 p-3 text-sm text-emerald-200">{params.success}</p>}
      {params.passwordUpdated && <p className="mb-5 rounded-xl bg-emerald-400/10 p-3 text-sm text-emerald-200">Your password has been updated.</p>}
      {params.track && <section className="portal-panel mb-6 rounded-2xl border border-emerald-300/20 bg-emerald-300/[0.04] p-5">
        <p className="text-xs font-semibold tracking-[.18em] text-emerald-300">APPLICATION TRACKING</p>
        <h2 className="mt-2 text-lg font-semibold">Tracking {trackId || "learner"}</h2>
        {!validTrackId ? <p className="mt-2 text-sm text-amber-200">Enter a valid ZeroQ ID to view its progress.</p>
          : trackingError ? <p className="mt-2 text-sm text-red-200">We could not retrieve this record. Please try again.</p>
          : Array.isArray(trackingRows) && trackingRows.length > 0 ? <div className="mt-4 grid gap-3 sm:grid-cols-2">{trackingRows.map((row: any, index: number) => <article key={row.application_number ?? index} className="rounded-xl border border-white/10 bg-black/20 p-4">
            <b>{row.school ?? "School application"}</b>
            <p className="mt-2 text-xs capitalize text-emerald-200">{String(row.status ?? "in progress").replaceAll("_", " ")}</p>
            <p className="mt-1 text-xs text-white/45">{row.application_number ?? "Application reference pending"}</p>
            {row.slot_starts_at && <p className="mt-2 text-xs text-white/60">Reporting: {new Date(row.slot_starts_at).toLocaleString("en-KE", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi" })}</p>}
          </article>)}</div>
          : <p className="mt-2 text-sm text-white/55">No application is linked to this ID in your account yet. Check the ID or sign in with the guardian account that created the learner profile.</p>}
      </section>}
      <div className="grid gap-6 lg:grid-cols-[.85fr_1.15fr]">
        <section className="portal-panel h-fit rounded-2xl border border-white/10 bg-white/[0.035] p-5">
          <h2 className="text-lg font-semibold">Add a learner</h2><p className="mt-1 text-sm text-white/50">Create a learner profile before starting an application.</p>
          <form action={addLearner} className="mt-5 space-y-3">
            <div className="grid grid-cols-2 gap-3"><label className="text-xs text-white/65">First name<input required name="firstName" maxLength={80} className="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-white" /></label><label className="text-xs text-white/65">Last name<input required name="lastName" maxLength={80} className="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-white" /></label></div>
            <label className="block text-xs text-white/65">Middle name (optional)<input name="middleName" maxLength={80} className="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-white" /></label>
            <div className="grid grid-cols-2 gap-3"><label className="text-xs text-white/65">Date of birth<input type="date" name="dateOfBirth" className="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-white" /></label><label className="text-xs text-white/65">Gender<select name="gender" defaultValue="" className="mt-1 w-full rounded-lg border border-white/10 bg-[#101b16] px-3 py-2.5 text-sm text-white"><option value="">Select</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option><option value="prefer_not_to_say">Prefer not to say</option></select></label></div>
            <label className="block text-xs text-white/65">UPI number (optional)<input name="upiNumber" maxLength={80} className="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-white" /></label>
            <label className="block text-xs text-white/65">County<input name="county" maxLength={80} className="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-white" /></label>
            <label className="block text-xs text-white/65">KJSEA assessment reference (optional)<input name="kjseaReference" maxLength={80} className="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-white" /></label>
            <div className="grid grid-cols-2 gap-3"><label className="text-xs text-white/65">Guardian name<input name="guardianName" maxLength={100} className="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-white" /></label><label className="text-xs text-white/65">Relationship<select name="guardianRelationship" defaultValue="" className="mt-1 w-full rounded-lg border border-white/10 bg-[#101b16] px-3 py-2.5 text-sm text-white"><option value="">Select</option><option>Parent</option><option>Guardian</option><option>Other</option></select></label></div>
            <label className="block text-xs text-white/65">Guardian phone<input name="guardianPhone" type="tel" placeholder="07XXXXXXXX or +2547XXXXXXXX" className="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-white" /></label>
            <label className="block text-xs text-white/65">Boarding preference<select name="boardingPreference" defaultValue="" className="mt-1 w-full rounded-lg border border-white/10 bg-[#101b16] px-3 py-2.5 text-sm text-white"><option value="">Not selected</option><option>Boarding</option><option>Day</option><option>Either</option></select></label>
            <label className="block text-xs text-white/65">Career interests (optional)<textarea name="careerInterests" maxLength={300} rows={2} className="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-white" /></label>
            <label className="flex items-start gap-2 text-xs leading-5 text-white/60"><input required type="checkbox" name="consent" className="mt-1 accent-emerald-300" /><span>I confirm that I am the parent or authorised guardian and consent to ZeroQ processing this learner’s information for admissions purposes.</span></label>
            <button className="w-full rounded-lg bg-emerald-300 px-4 py-3 text-sm font-semibold text-[#07100d]">Save learner</button>
          </form>
        </section>
        <section className="space-y-5">
          <div className="portal-panel rounded-2xl border border-white/10 bg-white/[0.035] p-5"><div className="flex items-center justify-between"><h2 className="text-lg font-semibold">Learner profiles</h2><span className="text-xs text-white/45">{learners?.length ?? 0} saved</span></div>
            {!learners?.length ? <p className="mt-5 text-sm text-white/50">No learners added yet. Add a learner to begin.</p> : <div className="mt-4 divide-y divide-white/10">{learners.map(learner=><div key={learner.id} className="py-3"><b>{learner.first_name} {learner.middle_name ?? ""} {learner.last_name}</b><p className="mt-1 text-xs text-white/45">{learner.upi_number ? `UPI: ${learner.upi_number} · ` : ""}{learner.county ?? "County not added"}{learner.zeroq_id ? ` · ${learner.zeroq_id}` : ""}</p></div>)}</div>}
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.035] p-5"><h2 className="text-lg font-semibold">Start an application</h2><p className="mt-1 text-sm text-white/50">Choose a learner, an active admissions period and a participating school.</p>
            {!learners?.length || !schools?.length || !periods?.length ? <p className="mt-4 rounded-xl bg-black/20 p-4 text-sm text-white/50">{!learners?.length ? "Add a learner first." : !schools?.length ? "No participating schools have been published yet." : "There is no open admissions period at the moment."}</p> : <form action={createDraftApplication} className="mt-4 grid gap-3 sm:grid-cols-3"><select required name="learnerId" className="rounded-lg border border-white/10 bg-[#101b16] px-3 py-3 text-sm"><option value="">Select learner</option>{learners.map(l=><option key={l.id} value={l.id}>{l.first_name} {l.last_name}</option>)}</select><SearchableSchoolSelect schools={schools ?? []} name="schoolId" placeholder="Search and choose a school…" required/><select required name="periodId" className="rounded-lg border border-white/10 bg-[#101b16] px-3 py-3 text-sm"><option value="">Admissions period</option>{periods.map(p=><option key={p.id} value={p.id}>{p.name} · {p.academic_year}</option>)}</select><button className="rounded-lg bg-emerald-300 px-4 py-3 text-sm font-semibold text-[#07100d] sm:col-span-3">Create draft application</button></form>}
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.035] p-5"><h2 className="text-lg font-semibold">Applications</h2>
            {!applications?.length ? <p className="mt-4 text-sm text-white/50">No applications yet.</p> : <div className="mt-4 space-y-4">{applications.map(app=>{const learner=learners?.find(l=>l.id===app.learner_id);const docs=(documents??[]).filter(d=>d.application_id===app.id);const booking=(bookings??[]).find(b=>b.application_id===app.id);const appSlots=(slots??[]).filter(s=>s.school_id===app.school_id);return <article key={app.id} className="rounded-xl border border-white/10 bg-black/20 p-4"><div className="flex flex-wrap items-start justify-between gap-2"><div><b>{learner?.first_name} {learner?.last_name}</b><p className="mt-1 text-xs text-white/50">{(app.schools as any)?.name ?? "School"} · {(app.admissions_periods as any)?.academic_year ?? "Admissions"}</p></div><span className="rounded-full bg-white/10 px-3 py-1 text-xs capitalize text-emerald-200">{app.status.replace("_"," ")}</span></div><p className="mt-3 text-xs text-white/45">{app.application_number ?? "Draft · Not submitted"} · {docs.length} document(s)</p>
              {app.verification_status && app.verification_status!=="not_run" && <div className="mt-3 rounded-lg border border-white/10 bg-white/[0.035] p-3"><p className={app.verification_status==="provisionally_verified"?"text-xs font-semibold text-emerald-300":"text-xs font-semibold text-amber-300"}>{app.verification_status.replaceAll("_"," ")}</p><p className="mt-1 text-xs leading-5 text-white/60">{verificationRuns?.find(r=>r.application_id===app.id)?.student_message ?? "Your application is being processed."}</p>{app.reserved_admission_number && <p className="mt-2 text-[11px] text-white/40">Reserved reference: {app.reserved_admission_number}</p>}</div>}
              {app.verification_status==="flagged" && <form action={uploadApplicationDocument} encType="multipart/form-data" className="mt-3 grid gap-2 rounded-lg border border-amber-300/20 bg-amber-300/[0.04] p-3"><input type="hidden" name="applicationId" value={app.id}/><b className="text-xs text-amber-200">Resubmit a corrected document</b><input required name="documentType" placeholder="Document type e.g. Birth Certificate" className="w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs text-white"/><input required type="file" name="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" className="w-full text-xs text-white/60"/><button className="rounded-lg bg-emerald-300 px-3 py-2.5 text-xs font-semibold text-[#07100d]">Upload correction</button></form>}
              {app.status==="draft" && <div className="mt-4 grid gap-3 md:grid-cols-2"><form action={uploadApplicationDocument} encType="multipart/form-data" className="space-y-2"><input type="hidden" name="applicationId" value={app.id}/><input required name="documentType" placeholder="Document type e.g. assessment report" className="w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs text-white"/><input required type="file" name="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" className="w-full text-xs text-white/60"/><button className="rounded-lg border border-white/15 px-3 py-2 text-xs hover:border-emerald-300">Upload document</button></form><form action={submitApplication} className="flex items-end"><input type="hidden" name="applicationId" value={app.id}/><button disabled={!docs.length} className="w-full rounded-lg bg-emerald-300 px-3 py-2.5 text-xs font-semibold text-[#07100d] disabled:cursor-not-allowed disabled:opacity-40">Submit application</button></form></div>}
              {docs.length>0 && <ul className="mt-3 space-y-1">{docs.map(d=><li key={d.id} className="text-xs text-white/55">{d.document_type} · {d.status}</li>)}</ul>}
              {app.status==="accepted" && docs.length>0 && docs.every(d=>d.status==="verified") && <AdmissionPassButton applicationId={app.id} />}
              {app.status==="accepted" && <div className="mt-3 rounded-lg border border-white/10 bg-white/[0.025] p-3"><p className="text-xs font-semibold text-white/75">Reporting appointment</p>{booking ? <><p className="mt-2 text-xs text-emerald-200">Booked: {new Date((booking.reporting_slots as any)?.starts_at ?? "").toLocaleString("en-KE",{dateStyle:"medium",timeStyle:"short",timeZone:"Africa/Nairobi"})}</p><form action={cancelReportingSlot} className="mt-2"><input type="hidden" name="applicationId" value={app.id}/><button className="rounded-md border border-white/15 px-3 py-2 text-xs">Cancel appointment</button></form></> : appSlots.length ? <form action={bookReportingSlot} className="mt-2 flex flex-wrap gap-2"><input type="hidden" name="applicationId" value={app.id}/><select required name="slotId" className="min-w-0 flex-1 rounded-md border border-white/10 bg-[#101b16] px-3 py-2 text-xs">{appSlots.map(slot=><option key={slot.id} value={slot.id}>{new Date(slot.starts_at).toLocaleString("en-KE",{dateStyle:"medium",timeStyle:"short",timeZone:"Africa/Nairobi"})} · Capacity {slot.capacity}</option>)}</select><button className="rounded-md bg-emerald-300 px-3 py-2 text-xs font-semibold text-[#07100d]">Book slot</button></form> : <p className="mt-2 text-xs text-white/45">No reporting slots have been published for this school yet.</p>}</div>}
            </article>})}</div>}
          </div>
        </section>
      </div>
      <footer className="mt-10 border-t border-white/10 pt-5 text-xs text-white/35">ZeroQ · Secure admissions workspace</footer>
    </div>
  </main>;
}
