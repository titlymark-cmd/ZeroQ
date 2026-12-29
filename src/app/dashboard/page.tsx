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
    supabase.from("learners").select("id,first_name,middle_name,last_name,upi_number,county,zeroq_id,created_at").eq("parent_id", user.id).order("created_at",{ascending:false}),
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
  const { data: payments } = applicationIds.length
    ? await supabase.from("payment_transactions").select("application_id,amount,currency,status,receipt_number,created_at").eq("payer_id", user.id).in("application_id", applicationIds).order("created_at", { ascending: false })
    : { data: [] as any[] };
  const { data: schoolCriteria } = schoolIds.length
    ? await supabase.from("zeroq_verification_criteria").select("school_id,required_document_types").in("school_id", schoolIds).eq("active", true)
    : { data: [] as any[] };
  const { data: defaultCriteria } = await supabase.from("zeroq_verification_criteria")
    .select("required_document_types").is("school_id", null).eq("active", true).maybeSingle();
  const trackId = (params.track ?? "").trim().toUpperCase();
  const validTrackId = /^ZQ-[A-Z0-9-]{4,32}$/.test(trackId);
  const { data: trackingRows, error: trackingError } = validTrackId
    ? await supabase.rpc("zeroq_track", { p_zeroq_id: trackId })
    : { data: null, error: null };

  const featuredApplication = (applications ?? [])[0];
  const featuredLearner = featuredApplication ? (learners ?? []).find(item => item.id === featuredApplication.learner_id) : (learners ?? [])[0];
  const featuredDocuments = featuredApplication ? (documents ?? []).filter(item => item.application_id === featuredApplication.id) : [];
  const completedDocuments = featuredDocuments.length;
  const paidTotal = (payments ?? []).filter(item => item.status === "succeeded").reduce((sum, item) => sum + Number(item.amount ?? 0), 0);
  const admissionStage = featuredApplication?.status === "accepted" ? 3 : paidTotal > 0 ? 2 : completedDocuments > 0 ? 1 : 0;
  const stageLabels = ["Applied", "Documents", "Fees", "Admitted"];
  const money = new Intl.NumberFormat("en-KE", { style: "currency", currency: "KES", maximumFractionDigits: 0 });
  const requiredDocs = (schoolCriteria ?? []).find(item => item.school_id === featuredApplication?.school_id)?.required_document_types
    ?? defaultCriteria?.required_document_types
    ?? ["Official Grade 10 Admission Letter", "KJSEA Results Slip", "Birth Certificate", "Learner Passport Photo"];
  const optionalDocs = ["Previous School Report", "School Leaving Certificate", "Medical Form", "Pathway & Subject Combination Form", "Parent/Guardian ID", "Fee Payment Receipt", "Bursary/Scholarship Approval", "Special Needs / Medical Supporting Document", "Parent/Guardian Passport Photo"];
  const documentOptions = [...new Set([...requiredDocs, ...optionalDocs])];
  const normalizeDocumentType = (value: string) => value.toLowerCase().replaceAll("_", " ").replaceAll("&", "and").replace(/[^a-z0-9]+/g, " ").trim();
  return <main id="home" className="parent-portal min-h-screen px-4 pb-28 pt-4 text-[#f4f4ed] sm:px-6">
    <div className="mx-auto max-w-5xl">
      <header className="parent-topbar flex items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-3" aria-label="ZeroQ home">
          <span className="parent-logo-mark"><img src="/images/zeroq-icon.webp" alt="" /></span>
          <span className="parent-logo-word">ZEROQ<small>COMMAND CENTRE</small></span>
          <span className="parent-role-pill"><i/> PARENT</span>
        </Link>
        <div className="flex items-center gap-2">
          <span className="hidden max-w-[180px] truncate text-xs text-white/50 sm:block">{user.email}</span>
          <form action={signOut}><button aria-label="Sign out" className="parent-icon-button">↗</button></form>
        </div>
      </header>

      <section className="parent-welcome">
        <p>Good day,</p>
        <h1>Karibu, {profile.full_name?.split(" ")[0] || "Parent"} <span>👋</span></h1>
        <p className="parent-welcome-sub">Track your child’s admission</p>
      </section>

      {featuredLearner && <section className="parent-child-card">
        <span className="parent-child-avatar">{(featuredLearner.first_name?.[0] ?? "L")+(featuredLearner.last_name?.[0] ?? "")}</span>
        <div className="parent-child-info"><b>{featuredLearner.first_name} {featuredLearner.last_name}</b><small>{featuredApplication ? ((featuredApplication.schools as any)?.name ?? "School application") : "Learner profile"}{featuredApplication?.admission_number ? ` · Adm No. ${featuredApplication.admission_number}` : ""}</small></div>
        <span className="parent-child-status">{stageLabels[admissionStage]} <span>⌄</span></span>
        <a className="parent-switch-link" href="#admission">Switch <span>›</span></a>
      </section>}

      {params.error && <p role="alert" className="my-4 rounded-xl border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-200">{params.error}</p>}
      {params.success && <p role="status" className="my-4 rounded-xl border border-lime-300/20 bg-lime-300/10 p-3 text-sm text-lime-100">{params.success}</p>}
      {params.passwordUpdated && <p className="my-4 rounded-xl bg-lime-300/10 p-3 text-sm text-lime-100">Your password has been updated.</p>}

      <section className="parent-dashboard-stack" aria-label="Admission overview">
        <article className="parent-dashboard-card parent-progress-card">
          <div className="parent-card-heading"><div><span className="parent-card-icon">▥</span><b>Admission Progress</b></div><span>Stage {admissionStage+1} of 4</span></div>
          {featuredApplication ? <>
            <div className="parent-progress-track">
              {stageLabels.map((label,index)=><div key={label} className={`parent-progress-step ${index<admissionStage?"is-done":""} ${index===admissionStage?"is-current":""}`}>
                <i>{index<admissionStage ? "✓" : index===admissionStage ? (index===2?"◈":index+1) : ""}</i><b>{label}</b><small>{index<admissionStage?"Done":index===admissionStage?"Current":"Pending"}</small>
              </div>)}
            </div>
            <div className="parent-progress-note"><span>⌖</span><p>You are here: <b>{stageLabels[admissionStage]} stage</b></p><small>{3-admissionStage} {3-admissionStage===1?"step":"steps"} to go</small></div>
          </> : <p className="parent-card-empty">Create an application to start tracking admission progress.</p>}
        </article>

        <article className="parent-dashboard-card parent-documents-card">
          <div className="parent-card-heading"><div><span className="parent-card-icon">▤</span><b>Documents</b></div><span>{requiredDocs.filter(type=>featuredDocuments.some(doc=>normalizeDocumentType(doc.document_type)===normalizeDocumentType(type))).length} of {requiredDocs.length} required received</span></div>
          {featuredApplication ? <div className="parent-document-list">
            {requiredDocs.map(type=>{const doc=featuredDocuments.find(item=>normalizeDocumentType(item.document_type)===normalizeDocumentType(type));const verified=doc?.status==="verified";const rejected=doc?.status==="rejected";return <div className="parent-document-row" key={type}><span className={verified?"is-verified":"is-missing"}>{verified?"✓":rejected?"!":"!"}</span><b>{type}</b><small className={verified?"is-sent":"is-missing-text"}>{verified?"Verified ✓":rejected?"Correction needed":"Missing / under review"}</small></div>})}
            {optionalDocs.filter(type=>featuredDocuments.some(doc=>normalizeDocumentType(doc.document_type)===normalizeDocumentType(type))).map(type=>{const doc=featuredDocuments.find(item=>normalizeDocumentType(item.document_type)===normalizeDocumentType(type));return <div className="parent-document-row" key={type}><span className={doc?.status==="verified"?"is-verified":"is-missing"}>{doc?.status==="verified"?"✓":"!"}</span><b>{type} <small>(optional)</small></b><small className={doc?.status==="verified"?"is-sent":"is-missing-text"}>{doc?.status==="verified"?"Verified ✓":String(doc?.status??"pending").replaceAll("_"," ")}</small></div>})}
            {featuredDocuments.filter(doc=>!requiredDocs.some(type=>type.toLowerCase()===doc.document_type.toLowerCase().replaceAll("_"," "))).map(doc=><div className="parent-document-row" key={doc.id}><span className={doc.status==="verified"?"is-verified":"is-missing"}>{doc.status==="verified"?"✓":"!"}</span><b>{doc.document_type.replaceAll("_"," ")}</b><small className={doc.status==="verified"?"is-sent":"is-missing-text"}>{doc.status==="verified"?"Sent ✓":String(doc.status).replaceAll("_"," ")}</small></div>)}
          </div> : <p className="parent-card-empty">Your document checklist will appear after an application is created.</p>}
          {featuredApplication && <Link href="#admission" className="parent-outline-action"><span>⇧</span> Upload Missing</Link>}
        </article>

        <article className="parent-dashboard-card parent-fees-card">
          <div className="parent-card-heading"><div><span className="parent-card-icon">▱</span><b>Fees</b></div><span>{(featuredApplication?.admissions_periods as any)?.academic_year ?? "Current term"}</span></div>
          <div className="parent-fee-values">
            <div><small>Paid</small><strong>{money.format(paidTotal)}</strong><em>✓ Confirmed payments</em></div>
            <div><small>Balance</small><strong className="parent-fee-balance">Not available</strong><em>School fee schedule pending</em></div>
          </div>
          <div className="parent-fee-progress"><i style={{width:paidTotal>0?"100%":"0%"}}/></div>
          <div className="parent-fee-caption">{paidTotal>0?"Payments recorded":"No confirmed payments yet"} <span>Balance requires school invoice</span></div>
          <button type="button" disabled className="parent-pay-button" title="Payment will be enabled when the school publishes its fee schedule">▦ &nbsp; Pay Balance</button>
        </article>
      </section>

      <section id="admission" className="parent-secondary-section">
        <div className="parent-section-title"><span>ADMISSION WORKSPACE</span><h2>Manage learners & applications</h2><p>Add a learner, upload documents and follow school decisions.</p></div>
        <div className="parent-admission-grid">
          <section className="parent-dashboard-card parent-form-card">
            <h3>Add a learner</h3><p>Create a learner profile before starting an application.</p>
            <form action={addLearner} className="mt-5 space-y-3">
              <div className="grid grid-cols-2 gap-3"><label>First name<input required name="firstName" maxLength={80}/></label><label>Last name<input required name="lastName" maxLength={80}/></label></div>
              <label>Middle name (optional)<input name="middleName" maxLength={80}/></label>
              <div className="grid grid-cols-2 gap-3"><label>Date of birth<input type="date" name="dateOfBirth"/></label><label>Gender<select name="gender" defaultValue=""><option value="">Select</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option><option value="prefer_not_to_say">Prefer not to say</option></select></label></div>
              <label>UPI number (optional)<input name="upiNumber" maxLength={80}/></label>
              <label>County<input name="county" maxLength={80}/></label>
              <label>KJSEA assessment reference (optional)<input name="kjseaReference" maxLength={80}/></label>
              <div className="grid grid-cols-2 gap-3"><label>Guardian name<input name="guardianName" maxLength={100}/></label><label>Relationship<select name="guardianRelationship" defaultValue=""><option value="">Select</option><option>Parent</option><option>Guardian</option><option>Other</option></select></label></div>
              <label>Guardian phone<input name="guardianPhone" type="tel" placeholder="07XXXXXXXX or +2547XXXXXXXX"/></label>
              <label>Boarding preference<select name="boardingPreference" defaultValue=""><option value="">Not selected</option><option>Boarding</option><option>Day</option><option>Either</option></select></label>
              <label>Career interests (optional)<textarea name="careerInterests" maxLength={300} rows={2}/></label>
              <label className="parent-consent"><input required type="checkbox" name="consent"/><span>I confirm that I am the parent or authorised guardian and consent to ZeroQ processing this learner’s information for admissions purposes.</span></label>
              <button className="parent-primary-action">Save learner</button>
            </form>
          </section>
          <div className="space-y-5">
            <section className="parent-dashboard-card parent-list-card"><div className="parent-card-heading"><b>Learner profiles</b><span>{learners?.length ?? 0} saved</span></div>
              {!learners?.length ? <p className="parent-card-empty">No learners added yet. Add a learner to begin.</p> : <div className="parent-profile-list">{learners.map(learner=><div key={learner.id}><b>{learner.first_name} {learner.middle_name ?? ""} {learner.last_name}</b><small>{learner.upi_number ? `UPI: ${learner.upi_number} · ` : ""}{learner.county ?? "County not added"}{learner.zeroq_id ? ` · ${learner.zeroq_id}` : ""}</small></div>)}</div>}
            </section>
            <section className="parent-dashboard-card parent-list-card"><h3>Start an application</h3><p className="parent-muted-copy">Choose a learner, an active admissions period and a participating school.</p>
              {!learners?.length || !schools?.length || !periods?.length ? <p className="parent-card-empty">{!learners?.length ? "Add a learner first." : !schools?.length ? "No participating schools have been published yet." : "There is no open admissions period at the moment."}</p> : <form action={createDraftApplication} className="parent-application-form"><select required name="learnerId"><option value="">Select learner</option>{learners.map(l=><option key={l.id} value={l.id}>{l.first_name} {l.last_name}</option>)}</select><SearchableSchoolSelect schools={schools ?? []} name="schoolId" placeholder="Search and choose a school…" required/><select required name="periodId"><option value="">Admissions period</option>{periods.map(p=><option key={p.id} value={p.id}>{p.name} · {p.academic_year}</option>)}</select><button className="parent-primary-action">Create draft application</button></form>}
            </section>
          </div>
        </div>
        <section className="parent-dashboard-card parent-applications-card"><div className="parent-card-heading"><h3>Applications</h3><span>{applications?.length ?? 0} records</span></div>
          {!applications?.length ? <p className="parent-card-empty">No applications yet.</p> : <div className="space-y-4">{applications.map(app=>{const learner=learners?.find(l=>l.id===app.learner_id);const docs=(documents??[]).filter(d=>d.application_id===app.id);const booking=(bookings??[]).find(b=>b.application_id===app.id);const appSlots=(slots??[]).filter(s=>s.school_id===app.school_id);return <article key={app.id} className="parent-application-item"><div className="flex flex-wrap items-start justify-between gap-2"><div><b>{learner?.first_name} {learner?.last_name}</b><p>{(app.schools as any)?.name ?? "School"} · {(app.admissions_periods as any)?.academic_year ?? "Admissions"}</p></div><span>{app.status.replace("_"," ")}</span></div><p className="parent-application-meta">{app.application_number ?? "Draft · Not submitted"} · {docs.length} document(s)</p>
            {app.verification_status && app.verification_status!=="not_run" && <div className="parent-verification-note"><b>{app.verification_status.replaceAll("_"," ")}</b><p>{verificationRuns?.find(r=>r.application_id===app.id)?.student_message ?? "Your application is being processed."}</p>{app.reserved_admission_number && <small>Reserved reference: {app.reserved_admission_number}</small>}</div>}
            {app.verification_status==="flagged" && <form action={uploadApplicationDocument} encType="multipart/form-data" className="parent-upload-form"><input type="hidden" name="applicationId" value={app.id}/><b>Resubmit a corrected document</b><select required name="documentType" defaultValue=""><option value="" disabled>Select document type</option>{documentOptions.map(type=><option key={type} value={type}>{type}{requiredDocs.includes(type)?" · Required":" · Optional / school-specific"}</option>)}</select><input required type="file" name="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"/><button className="parent-outline-action">Upload correction</button></form>}
            {app.status==="draft" && <div className="parent-app-actions"><form action={uploadApplicationDocument} encType="multipart/form-data"><input type="hidden" name="applicationId" value={app.id}/><select required name="documentType" defaultValue=""><option value="" disabled>Select document type</option>{documentOptions.map(type=><option key={type} value={type}>{type}{requiredDocs.includes(type)?" · Required":" · Optional / school-specific"}</option>)}</select><input required type="file" name="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"/><button className="parent-outline-action">Upload document</button></form><form action={submitApplication}><input type="hidden" name="applicationId" value={app.id}/><button disabled={!docs.length} className="parent-primary-action disabled:opacity-40">Submit application</button></form></div>}
            {docs.length>0 && <ul className="parent-doc-list">{docs.map(d=><li key={d.id}>{d.document_type} · {d.status}</li>)}</ul>}
            {app.status==="accepted" && docs.length>0 && docs.every(d=>d.status==="verified") && <AdmissionPassButton applicationId={app.id}/>}
            {app.status==="accepted" && <div className="parent-reporting-box"><b>Reporting appointment</b>{booking ? <><p>Booked: {new Date((booking.reporting_slots as any)?.starts_at ?? "").toLocaleString("en-KE",{dateStyle:"medium",timeStyle:"short",timeZone:"Africa/Nairobi"})}</p><form action={cancelReportingSlot}><input type="hidden" name="applicationId" value={app.id}/><button className="parent-outline-action">Cancel appointment</button></form></> : appSlots.length ? <form action={bookReportingSlot}><input type="hidden" name="applicationId" value={app.id}/><select required name="slotId">{appSlots.map(slot=><option key={slot.id} value={slot.id}>{new Date(slot.starts_at).toLocaleString("en-KE",{dateStyle:"medium",timeStyle:"short",timeZone:"Africa/Nairobi"})} · Capacity {slot.capacity}</option>)}</select><button className="parent-primary-action">Book slot</button></form> : <p>No reporting slots have been published for this school yet.</p>}</div>}
          </article>})}</div>}
        </section>
      </section>

      <section id="messages" className="parent-secondary-section parent-message-section"><div className="parent-section-title"><span>MESSAGES</span><h2>School updates</h2><p>Important admission updates and school notices will appear here.</p></div><div className="parent-dashboard-card parent-message-empty"><span>✉</span><b>No new messages</b><small>When a school sends an update about your child’s application, it will appear here.</small></div></section>
      <section id="more" className="parent-secondary-section parent-more-section"><div className="parent-section-title"><span>MORE</span><h2>Account & support</h2></div><div className="parent-dashboard-card parent-more-card"><div><b>Signed in as</b><small>{user.email}</small></div><Link href="/auth/forgot-password">Change password <span>›</span></Link><form action={signOut}><button>Sign out <span>↗</span></button></form></div></section>
    </div>
    <nav aria-label="Parent navigation" className="parent-bottom-nav"><a className="is-active" href="#home"><span>⌂</span>Home</a><a href="#admission"><span>♙</span>Admission</a><a href="#messages"><span>▤</span>Messages</a><a href="#more"><span>•••</span>More</a></nav>
  </main>;
}
