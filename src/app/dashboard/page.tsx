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

const FALLBACK_REQUIRED_DOCS = ["Official Grade 10 Admission Letter", "KJSEA Performance Report", "Birth Certificate"];
const OPTIONAL_DOCUMENT_TYPES = [
  "Parent/Guardian National ID",
  "Learner Passport Photo",
  "Medical Report/Form",
  "Junior School Leaving Certificate",
  "Junior School Academic Report",
  "Immunisation Record",
  "Fee Payment Receipt",
  "Transfer Letter",
  "Recommendation Letter",
  "Other Supporting Document",
];

function normalizeDocumentType(value: string) {
  return value.toLowerCase().replace(/[_-]/g, " ").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
}

function latestDocumentForType(documents: any[], type: string) {
  const target = normalizeDocumentType(type);
  return documents.find(document => normalizeDocumentType(document.document_type) === target);
}

function documentState(document: any) {
  if (!document) return { icon: "!", label: "Missing", className: "is-missing" };
  if (document.status === "verified") return { icon: "✓", label: "Verified", className: "is-verified" };
  if (document.status === "rejected") return { icon: "!", label: "Rejected · re-upload", className: "is-missing" };
  return { icon: "…", label: "Pending review", className: "is-missing" };
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Search> }) {
  const [{ user, profile }, params, supabase] = await Promise.all([requireUser(), searchParams, createClient()]);

  if (profile.role !== "parent") redirect("/dashboard/staff");

  const [{ data: learners }, { data: schools }, { data: periods }] = await Promise.all([
    supabase.from("learners").select("id,first_name,middle_name,last_name,upi_number,county,zeroq_id,created_at").eq("parent_id", user.id).order("created_at",{ascending:false}),
    supabase.from("schools").select("id,name,county").eq("is_active",true).eq("verified",true).order("name"),
    supabase.from("admissions_periods").select("id,name,academic_year").eq("status","open").order("created_at",{ascending:false}),
  ]);
  const learnerIds = (learners ?? []).map(x => x.id);
  const learnerZeroqIds = (learners ?? []).map(x => x.zeroq_id).filter(Boolean);
  const { data: learnerIntakes } = learnerZeroqIds.length
    ? await supabase.from("learner_intakes")
      .select("id,zeroq_id,status,guardian_consent_status,guardian_exception_status,guardian_auth_user_id")
      .in("zeroq_id", learnerZeroqIds)
    : { data: [] as any[] };
  const { data: applications } = learnerIds.length
    ? await supabase.from("applications").select("id,learner_id,school_id,admissions_period_id,status,application_number,verification_status,reserved_admission_number,admission_number,stream_name,created_at,schools(name),admissions_periods(name,academic_year)").in("learner_id",learnerIds).order("created_at",{ascending:false})
    : { data: [] as any[] };
  const applicationIds = (applications ?? []).map(x => x.id);
  const schoolIds = [...new Set((applications ?? []).map(x => x.school_id))];
  const [{ data: schoolCriteriaRows }, { data: defaultCriteria }] = await Promise.all([
    schoolIds.length
      ? supabase.from("zeroq_verification_criteria").select("school_id,required_document_types").in("school_id", schoolIds).eq("active", true)
      : Promise.resolve({ data: [] as any[] }),
    supabase.from("zeroq_verification_criteria").select("required_document_types").is("school_id", null).eq("active", true).maybeSingle(),
  ]);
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
  const trackId = (params.track ?? "").trim().toUpperCase();
  const validTrackId = /^ZQ-[A-Z0-9-]{4,32}$/.test(trackId);
  const { data: trackingRows, error: trackingError } = validTrackId
    ? await supabase.rpc("zeroq_track", { p_zeroq_id: trackId })
    : { data: null, error: null };

  const featuredApplication = (applications ?? [])[0];
  const featuredLearner = featuredApplication ? (learners ?? []).find(item => item.id === featuredApplication.learner_id) : (learners ?? [])[0];
  const featuredIntake = featuredLearner?.zeroq_id ? (learnerIntakes ?? []).find(item => item.zeroq_id === featuredLearner.zeroq_id) : null;
  const getIntakeForLearner = (learner: any) => learner?.zeroq_id ? (learnerIntakes ?? []).find(item => item.zeroq_id === learner.zeroq_id) : null;
  const featuredDocuments = featuredApplication ? (documents ?? []).filter(item => item.application_id === featuredApplication.id) : [];
  const getRequiredDocsForSchool = (schoolId: string) =>
    (schoolCriteriaRows ?? []).find((row: any) => row.school_id === schoolId)?.required_document_types
      ?? defaultCriteria?.required_document_types
      ?? FALLBACK_REQUIRED_DOCS;
  const requiredDocs: string[] = featuredApplication
    ? getRequiredDocsForSchool(featuredApplication.school_id)
    : (defaultCriteria?.required_document_types ?? FALLBACK_REQUIRED_DOCS);
  const requiredReceivedCount = requiredDocs.filter(type => !!latestDocumentForType(featuredDocuments, type)).length;
  const requiredDocumentsComplete = requiredDocs.length > 0 && requiredDocs.every(type => {
    const document = latestDocumentForType(featuredDocuments, type);
    return !!document && document.status !== "rejected";
  });
  const paidTotal = (payments ?? []).filter(item =>
    item.status === "succeeded" && item.application_id === featuredApplication?.id
  ).reduce((sum, item) => sum + Number(item.amount ?? 0), 0);
  const admissionStage = featuredApplication?.status === "accepted" && featuredApplication.admission_number
    ? 3
    : paidTotal > 0 ? 2
    : requiredDocumentsComplete ? 1
    : 0;
  const stageLabels = ["Applied", "Documents", "Fees", "Admitted"];
  const money = new Intl.NumberFormat("en-KE", { style: "currency", currency: "KES", maximumFractionDigits: 0 });
  return <main id="home" className="parent-portal min-h-screen px-4 pb-28 pt-4 text-[#f4f4ed] sm:px-6">
    <div className="mx-auto max-w-5xl">
      <header className="parent-topbar flex items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-3" aria-label="ZeroQ home">
          <span className="parent-logo-mark"><img src="/images/zeroq-icon.webp" alt="" /></span>
          <span className="parent-logo-word">ZEROQ<small>COMMAND CENTRE</small></span>
          <span className="parent-role-pill"><i/> PARENT</span>
        </Link>
        <div className="flex items-center gap-2">
          <span className="hidden max-w-[180px] truncate text-xs text-white/50 sm:block">{user.email ?? user.phone ?? profile.phone ?? "Verified guardian"}</span>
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
        <div className="parent-child-info"><b>{featuredLearner.first_name} {featuredLearner.last_name}</b><small>{featuredApplication ? ((featuredApplication.schools as any)?.name ?? "School application") : featuredIntake ? `Learner registration · ${String(featuredIntake.status).replaceAll("_"," ")}` : "Learner profile"}{featuredApplication?.admission_number ? ` · Adm No. ${featuredApplication.admission_number}` : ""}</small></div>
        <span className="parent-child-status">{featuredApplication ? stageLabels[admissionStage] : featuredIntake ? `Registration ${String(featuredIntake.status).replaceAll("_"," ")}` : "Profile saved"} <span>⌄</span></span>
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
          </> : <p className="parent-card-empty">{featuredIntake && featuredIntake.status !== "verified" ? "Your learner registration is awaiting school verification. The admission application will become available once the school confirms the learner record." : "Create an application to start tracking admission progress."}</p>}
        </article>

        <article className="parent-dashboard-card parent-documents-card">
          <div className="parent-card-heading"><div><span className="parent-card-icon">▤</span><b>Documents</b></div><span>{requiredReceivedCount} of {requiredDocs.length} received</span></div>
          {featuredApplication ? <div className="parent-document-list">
            {requiredDocs.map(type=>{const doc=latestDocumentForType(featuredDocuments,type);const state=documentState(doc);return <div className="parent-document-row" key={type}><span className={state.className}>{state.icon}</span><b>{type}</b><small className={state.className==="is-verified"?"is-sent":"is-missing-text"}>{state.label}</small></div>})}
            {featuredDocuments.filter(doc=>!requiredDocs.some(type=>normalizeDocumentType(type)===normalizeDocumentType(doc.document_type))).map(doc=>{const state=documentState(doc);return <div className="parent-document-row" key={doc.id}><span className={state.className}>{state.icon}</span><b>{doc.document_type.replaceAll("_"," ")}</b><small className={state.className==="is-verified"?"is-sent":"is-missing-text"}>{state.label}</small></div>})}
          </div> : <p className="parent-card-empty">Your document checklist will appear after an application is created.</p>}
          {featuredApplication && <Link href="#admission" className="parent-outline-action"><span>⇧</span> Upload Missing</Link>}
        </article>

        <article className="parent-dashboard-card parent-fees-card">
          <div className="parent-card-heading"><div><span className="parent-card-icon">▱</span><b>Fees</b></div><span>{(featuredApplication?.admissions_periods as any)?.academic_year ?? "Current term"}</span></div>
          <div className="parent-fee-values">
            <div><small>Paid</small><strong>{money.format(paidTotal)}</strong><em>✓ Confirmed payments</em></div>
            <div><small>Balance</small><strong className="parent-fee-balance">Not available</strong><em>School fee schedule pending</em></div>
          </div>
          <div className="parent-fee-progress"><i style={{width:"0%"}}/></div>
          <div className="parent-fee-caption">{paidTotal>0?"Payments recorded":"No confirmed payments yet"} <span>Payment progress appears after the school publishes an invoice</span></div>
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
              {!learners?.length || !schools?.length || !periods?.length ? <p className="parent-card-empty">{!learners?.length ? "Add a learner first." : !schools?.length ? "No participating schools have been published yet." : "There is no open admissions period at the moment."}</p> : <><form action={createDraftApplication} className="parent-application-form"><select required name="learnerId"><option value="">Select learner</option>{learners.map(l=>{const intake=getIntakeForLearner(l);const blocked=!!intake&&(intake.status!=="verified"||intake.guardian_consent_status!=="verified"||intake.guardian_auth_user_id!==user.id);return <option key={l.id} value={l.id} disabled={blocked}>{l.first_name} {l.last_name}{blocked?" · Awaiting school verification":""}</option>})}</select><SearchableSchoolSelect schools={schools ?? []} name="schoolId" placeholder="Search and choose a school…" required/><select required name="periodId"><option value="">Admissions period</option>{periods.map(p=><option key={p.id} value={p.id}>{p.name} · {p.academic_year}</option>)}</select><button className="parent-primary-action">Create draft application</button></form><p className="parent-muted-copy">Public learner registrations become eligible after the selected school verifies the learner and the guardian completes phone consent.</p></>}
            </section>
          </div>
        </div>
        <section className="parent-dashboard-card parent-applications-card"><div className="parent-card-heading"><h3>Applications</h3><span>{applications?.length ?? 0} records</span></div>
          {!applications?.length ? <p className="parent-card-empty">No applications yet.</p> : <div className="space-y-4">{applications.map(app=>{const learner=learners?.find(l=>l.id===app.learner_id);const docs=(documents??[]).filter(d=>d.application_id===app.id);const booking=(bookings??[]).find(b=>b.application_id===app.id);const appSlots=(slots??[]).filter(s=>s.school_id===app.school_id);const latestDocs=new Map();for(const doc of docs){const key=normalizeDocumentType(doc.document_type);if(!latestDocs.has(key))latestDocs.set(key,doc);}const latestDocuments=[...latestDocs.values()];const appRequiredDocs=getRequiredDocsForSchool(app.school_id);const allRequiredDocsVerified=appRequiredDocs.length>0&&appRequiredDocs.every((type: string)=>latestDocumentForType(docs,type)?.status==="verified");const allLatestDocumentsVerified=latestDocuments.length>0&&latestDocuments.every(doc=>doc.status==="verified");return <article key={app.id} className="parent-application-item"><div className="flex flex-wrap items-start justify-between gap-2"><div><b>{learner?.first_name} {learner?.last_name}</b><p>{(app.schools as any)?.name ?? "School"} · {(app.admissions_periods as any)?.academic_year ?? "Admissions"}</p></div><span>{app.status.replace("_"," ")}</span></div><p className="parent-application-meta">{app.application_number ?? "Draft · Not submitted"} · {docs.length} document(s)</p>
            {app.verification_status && app.verification_status!=="not_run" && <div className="parent-verification-note"><b>{app.verification_status.replaceAll("_"," ")}</b><p>{verificationRuns?.find(r=>r.application_id===app.id)?.student_message ?? "Your application is being processed."}</p>{app.reserved_admission_number && <small>Reserved reference: {app.reserved_admission_number}</small>}</div>}
            {(app.verification_status==="flagged" || docs.some(d=>d.status==="rejected")) && <form action={uploadApplicationDocument} encType="multipart/form-data" className="parent-upload-form"><input type="hidden" name="applicationId" value={app.id}/><b>Resubmit a corrected document</b><select required name="documentType" defaultValue={docs.find(d=>d.status==="rejected")?.document_type ?? ""} className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs"><option value="">Select document to replace</option>{[...new Set([...getRequiredDocsForSchool(app.school_id),...OPTIONAL_DOCUMENT_TYPES])].map((type: string)=><option key={type} value={type}>{type}</option>)}</select><input required type="file" name="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"/><button className="parent-outline-action">Upload correction</button></form>}
            {app.status==="draft" && <div className="parent-app-actions"><form action={uploadApplicationDocument} encType="multipart/form-data"><input type="hidden" name="applicationId" value={app.id}/><select required name="documentType" defaultValue="" className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs"><option value="">Select document type</option>{[...new Set([...getRequiredDocsForSchool(app.school_id),...OPTIONAL_DOCUMENT_TYPES])].map(type=><option key={type} value={type}>{type}</option>)}</select><input required type="file" name="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"/><button className="parent-outline-action">Upload document</button></form><form action={submitApplication}><input type="hidden" name="applicationId" value={app.id}/><button disabled={!docs.length} className="parent-primary-action disabled:opacity-40">Submit application</button></form></div>}
            {docs.length>0 && <ul className="parent-doc-list">{docs.map(d=><li key={d.id}>{d.document_type} · {d.status}</li>)}</ul>}
            {app.status==="accepted" && app.admission_number && app.verification_status==="school_confirmed" && allRequiredDocsVerified && allLatestDocumentsVerified && <AdmissionPassButton applicationId={app.id}/>}
            {app.status==="accepted" && app.admission_number && app.verification_status==="school_confirmed" && <div className="parent-reporting-box"><b>Reporting appointment</b>{booking ? <><p>Booked: {new Date((booking.reporting_slots as any)?.starts_at ?? "").toLocaleString("en-KE",{dateStyle:"medium",timeStyle:"short",timeZone:"Africa/Nairobi"})}</p><form action={cancelReportingSlot}><input type="hidden" name="applicationId" value={app.id}/><button className="parent-outline-action">Cancel appointment</button></form></> : appSlots.length ? <form action={bookReportingSlot}><input type="hidden" name="applicationId" value={app.id}/><select required name="slotId">{appSlots.map(slot=><option key={slot.id} value={slot.id}>{new Date(slot.starts_at).toLocaleString("en-KE",{dateStyle:"medium",timeStyle:"short",timeZone:"Africa/Nairobi"})} · Capacity {slot.capacity}</option>)}</select><button className="parent-primary-action">Book slot</button></form> : <p>No reporting slots have been published for this school yet.</p>}</div>}
          </article>})}</div>}
        </section>
      </section>

      <section id="messages" className="parent-secondary-section parent-message-section"><div className="parent-section-title"><span>MESSAGES</span><h2>School updates</h2><p>Important admission updates and school notices will appear here.</p></div><div className="parent-dashboard-card parent-message-empty"><span>✉</span><b>No new messages</b><small>When a school sends an update about your child’s application, it will appear here.</small></div></section>
      <section id="more" className="parent-secondary-section parent-more-section"><div className="parent-section-title"><span>MORE</span><h2>Account & support</h2></div><div className="parent-dashboard-card parent-more-card"><div><b>Signed in as</b><small>{user.email}</small></div><Link href="/auth/forgot-password">Change password <span>›</span></Link><form action={signOut}><button>Sign out <span>↗</span></button></form></div></section>
    </div>
    <nav aria-label="Parent navigation" className="parent-bottom-nav"><a className="is-active" href="#home"><span>⌂</span>Home</a><a href="#admission"><span>♙</span>Admission</a><a href="#messages"><span>▤</span>Messages</a><a href="#more"><span>•••</span>More</a></nav>
  </main>;
}
