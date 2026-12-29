import Link from "next/link";
import { AlertCircle, AlertTriangle, ArrowUpRight, Bell, Building2, CalendarDays, Check, ChevronRight, ClipboardList, FileText, LogOut, Plus, RefreshCw, Search, ShieldAlert, ShieldCheck, Sparkles, UserPlus, Users } from "lucide-react";
import DashboardTabs from "./DashboardTabs";
import GateOperationsPanel from "./GateOperationsPanel";
import { SearchableSchoolSelect } from "@/components/searchable-school-select";
import VerificationDocumentToggles from "./VerificationDocumentToggles";
import SendButton from "@/components/send-button";
import "./dashboard.css";
import "./dashboard-redesign.css";
import { signOut } from "@/app/auth/actions";
import { sendSchoolInvitation } from "@/app/dashboard/invitation-actions";
import { createReportingSlot, reviewApplication, reviewDocument, createSchool, setSchoolVerification, createAdmissionsPeriod, setAdmissionsPeriodStatus, reviewLearnerIntake, reviewGuardianException, saveVerificationCriteria, confirmAdmission } from "@/app/dashboard/staff-actions";
import { requireRole } from "@/lib/supabase/require-user";
import { createClient } from "@/lib/supabase/server";

type Params = { error?: string; success?: string; scan?: string; tab?: string };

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
    ? await supabase.from("schools").select("id,name,county,verified,gender_type,boarding_type,pathways,capacity,contact_email,contact_phone").eq("is_active", true).order("name")
    : { data: null };
  const memberships = profile.role === "platform_admin"
    ? (adminSchools ?? []).map(s => ({ school_id: s.id, role: "school_admin", schools: s }))
    : (staffMemberships ?? []);
  const schoolIds = memberships.map(m => m.school_id);
  const { data: staffAnalytics } = ["school_admin", "teacher", "gate_officer"].includes(profile.role) && schoolIds[0]
    ? await supabase.rpc("zeroq_gate_analytics", { p_school: schoolIds[0] })
    : { data: null };
  const { data: financeAdmissions } = profile.role === "platform_admin"
    ? await supabase.from("applications")
      .select("id,school_id,learner_id,created_at,admission_number")
      .eq("status", "accepted").not("admission_number", "is", null)
      .order("created_at", { ascending: true })
    : schoolIds.length && ["school_admin", "teacher", "gate_officer"].includes(profile.role)
      ? await supabase.from("applications")
        .select("id,school_id,learner_id,created_at,admission_number")
        .in("school_id", schoolIds).eq("status", "accepted")
        .not("admission_number", "is", null).order("created_at", { ascending: true })
      : { data: [] as any[] };
  const { data: adminPeriods } = profile.role === "platform_admin"
    ? await supabase.from("admissions_periods").select("id,name,academic_year,status,opens_at,closes_at").order("created_at", { ascending: false })
    : { data: null };
  const { data: schoolInvitations } = profile.role === "platform_admin"
    ? await supabase.from("school_invitations").select("id,school_id,contact_name,email,phone,role,status,expires_at,email_sent_at,sms_sent_at,created_at,schools(name)").order("created_at", { ascending: false }).limit(50)
    : { data: null };
  const isAdmin = profile.role === "platform_admin" || profile.role === "school_admin";
  const canScan = profile.role === "school_admin" || profile.role === "gate_officer" || profile.role === "teacher";
  const isPlatformAdmin = profile.role === "platform_admin";
  const isSchoolAdmin = profile.role === "school_admin";

  const { data: applications } = schoolIds.length && !["gate_officer","teacher"].includes(profile.role)
    ? await supabase.from("applications")
      .select("id,school_id,learner_id,intake_id,status,application_number,verification_status,reserved_admission_number,admission_number,stream_name,created_at,decision_note")
      .in("school_id", schoolIds).order("created_at", { ascending: false }).limit(100)
    : { data: [] as any[] };
  const { data: learnerIntakes } = profile.role === "platform_admin"
    ? await supabase.from("learner_intakes").select("id,zeroq_id,learner_full_name,date_of_birth,kjsea_reference,junior_school,county,guardian_name,guardian_relationship,guardian_phone,boarding_preference,career_interests,status,school_review_note,selected_school_id,created_at,guardian_consent,guardian_consent_status,guardian_exception_status,guardian_exception_note").order("created_at",{ascending:false}).limit(100)
    : schoolIds.length && profile.role === "school_admin"
      ? await supabase.from("learner_intakes").select("id,zeroq_id,learner_full_name,date_of_birth,kjsea_reference,junior_school,county,guardian_name,guardian_relationship,guardian_phone,boarding_preference,career_interests,status,school_review_note,selected_school_id,created_at,guardian_consent,guardian_consent_status,guardian_exception_status,guardian_exception_note").in("selected_school_id",schoolIds).order("created_at",{ascending:false}).limit(100)
      : { data: [] as any[] };
  const intakeIds = (learnerIntakes ?? []).map(item => item.id);
  const { data: guardianConsents } = intakeIds.length
    ? await supabase.from("guardian_consent_records").select("intake_id,guardian_phone_e164,declaration_version,signature_name,accepted_at").in("intake_id", intakeIds).order("accepted_at", { ascending: false })
    : { data: [] as any[] };
  const learnerIds = [...new Set((applications ?? []).map(a => a.learner_id))];
  const { data: learners } = learnerIds.length
    ? await supabase.from("learners").select("id,first_name,last_name,zeroq_id,kjsea_reference,boarding_preference,career_interests").in("id", learnerIds)
    : { data: [] as any[] };
  const applicationIds = (applications ?? []).map(a => a.id);
  const { data: financePayments } = profile.role === "platform_admin"
    ? await supabase.from("payment_transactions").select("id,application_id,amount,currency,status,created_at").order("created_at", { ascending: false }).limit(5000)
    : applicationIds.length && profile.role === "school_admin"
      ? await supabase.from("payment_transactions").select("id,application_id,amount,currency,status,created_at").in("application_id", applicationIds).order("created_at", { ascending: false })
      : { data: [] as any[] };
  const { data: documentRows } = applicationIds.length
    ? await supabase.from("application_documents")
      .select("id,application_id,document_type,status,original_filename,review_note,storage_path,file_size_bytes,mime_type,created_at")
      .in("application_id", applicationIds)
      .order("created_at", { ascending: false })
    : { data: [] as any[] };
  const documents = await Promise.all((documentRows ?? []).map(async doc => {
    if (!doc.storage_path || ![ "platform_admin", "school_admin" ].includes(profile.role)) return { ...doc, previewUrl: null };
    const { data: signed } = await supabase.storage.from("zeroq-documents").createSignedUrl(doc.storage_path, 300);
    return { ...doc, previewUrl: signed?.signedUrl ?? null };
  }));
  const { data: slots } = schoolIds.length && (isPlatformAdmin || isAdmin)
    ? await supabase.from("reporting_slots").select("id,school_id,starts_at,ends_at,capacity").in("school_id", schoolIds).order("starts_at")
    : { data: [] as any[] };
  const { data: verificationCriteria, error: verificationCriteriaQueryError } = isPlatformAdmin
    ? await supabase.from("zeroq_verification_criteria").select("*").is("school_id", null).maybeSingle()
    : schoolIds.length && isSchoolAdmin
      ? await supabase.from("zeroq_verification_criteria").select("*").eq("school_id", schoolIds[0]).maybeSingle()
      : { data: null, error: null };
  const { data: defaultVerificationCriteria, error: defaultVerificationCriteriaQueryError } = isSchoolAdmin
    ? await supabase.from("zeroq_verification_criteria").select("*").is("school_id", null).maybeSingle()
    : { data: null, error: null };
  const activeVerificationCriteria = verificationCriteria ?? defaultVerificationCriteria;
  const verificationCriteriaError = verificationCriteriaQueryError ?? defaultVerificationCriteriaQueryError;
  if (verificationCriteriaError) console.error("[ZeroQ] Verification criteria query failed:", verificationCriteriaError);
  const { data: verificationRuns } = applicationIds.length && (isPlatformAdmin || isSchoolAdmin)
    ? await supabase.from("zeroq_verification_runs").select("application_id,outcome,findings,student_message,processed_at").in("application_id", applicationIds).order("processed_at",{ascending:false})
    : { data: [] as any[] };

  const isGateStaff = profile.role === "gate_officer" || profile.role === "teacher";
  const tabSets = isPlatformAdmin ? ["overview","schools","verification","applications","learners","finance","more","intake","access"] : isSchoolAdmin ? ["overview","applications","learners","verification","gate","schedule","staff","more"] : ["gate"];
  const activeTab = tabSets.includes(params.tab ?? "") ? params.tab! : (isGateStaff ? "gate" : "overview");
  const pendingApplications = (applications ?? []).filter(a => ["pending","submitted","under_review"].includes(a.status)).length;
  const pendingDocuments = (documents ?? []).filter(d => d.status === "pending").length;
  const pendingIntakes = (learnerIntakes ?? []).filter(item => ["pending","submitted"].includes(item.status)).length;
  const admittedRecords = financeAdmissions ?? [];
  const staffAdmittedCount = Number((staffAnalytics as any)?.admitted_count ?? 0);
  const totalAdmittedCount = profile.role === "platform_admin" ? admittedRecords.length : staffAdmittedCount;
  const admittedStudents = profile.role === "platform_admin" ? new Set(admittedRecords.map((item: any) => item.learner_id).filter(Boolean)).size : staffAdmittedCount;
  const paymentRows = financePayments ?? [];
  const successfulPayments = paymentRows.filter((payment: any) => payment.status === "succeeded");
  const confirmedPaymentTotal = successfulPayments
    .filter((payment: any) => String(payment.currency ?? "KES").toUpperCase() === "KES")
    .reduce((sum: number, payment: any) => sum + Number(payment.amount ?? 0), 0);
  const pendingPaymentCount = paymentRows.filter((payment: any) => payment.status === "pending" || payment.status === "processing").length;
  const failedPaymentCount = paymentRows.filter((payment: any) => payment.status === "failed").length;
  const staffPaymentsReceived = Number((staffAnalytics as any)?.payments_received ?? 0);
  const financeNow = new Date();
  const financeTrend = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(financeNow.getFullYear(), financeNow.getMonth() - (5 - index), 1);
    const monthPayments = successfulPayments.filter((payment: any) => {
      const created = new Date(payment.created_at);
      return String(payment.currency ?? "KES").toUpperCase() === "KES"
        && created.getFullYear() === date.getFullYear()
        && created.getMonth() === date.getMonth();
    });
    return {
      label: date.toLocaleDateString("en-KE", { month: "short", timeZone: "Africa/Nairobi" }),
      gross: monthPayments.reduce((sum: number, payment: any) => sum + Number(payment.amount ?? 0), 0),
    };
  });
  const financeMax = Math.max(1, ...financeTrend.map(point => point.gross));
  const financeLine = financeTrend.map((point, index) =>
    `${(index / Math.max(1, financeTrend.length - 1)) * 560},${150 - (point.gross / financeMax) * 130}`
  ).join(" ");
  const pageTitles: Record<string, string> = {
    overview: "Overview", schools: "Schools", verification: "Verification Rules",
    applications: "Applications", learners: "Learners", finance: "Finance",
    more: "More", intake: "Intake periods", access: "Access & invitations",
    schedule: "Reporting schedule", staff: "Invite teacher", gate: "Gate verification",
  };
  const missingCountyCount = (adminSchools ?? []).filter(s => !s.county?.trim()).length;
  const title = pageTitles[activeTab] ?? "Overview";
  return <main className={`zeroq-dashboard min-h-screen text-white ${isPlatformAdmin ? "role-platform" : isSchoolAdmin ? "role-school" : "role-staff"}`}>
    <div className="dashboard-shell mx-auto">
      <header className="dashboard-topbar">
        <div className="topbar-brand">
          <Link href="/" className="zeroq-wordmark">Zero<span>Q</span></Link>
          {isPlatformAdmin && <span className="admin-chip">SUPER ADMIN</span>}
          {!isPlatformAdmin && <span className="admin-chip">{isSchoolAdmin ? "SCHOOL ADMIN" : "GATE STAFF"}</span>}{isSchoolAdmin && <span className="school-topbar-name">{(memberships[0]?.schools as any)?.name ?? "School"}</span>}
        </div>
        <div className="topbar-actions">
          {isPlatformAdmin && <Link href="/dashboard/outreach" className="icon-action outreach-link" aria-label="Outreach"><span>Outreach</span></Link>}
          <button type="button" className="icon-action notification-action" aria-label="Notifications"><Bell size={18}/><i/></button>
          <details className="avatar-menu">
            <summary aria-label="Account menu"><span className="avatar-mark">{(user.email?.[0] ?? "Z").toUpperCase()}</span></summary>
            <div className="avatar-popover">
              <p className="account-email">{user.email}</p>
              <Link href="/dashboard/outreach">Outreach workspace <ChevronRight size={15}/></Link>
              <form action={signOut}><button type="submit"><LogOut size={15}/> Sign out</button></form>
            </div>
          </details>
        </div>
      </header>

      <div className="dashboard-heading"><h1 data-dashboard-title>{title}</h1></div>

      {!isGateStaff && isPlatformAdmin && <section data-dashboard-tab-panel="overview" className={`home-workspace ${activeTab === "overview" ? "" : "hidden"}`}>
        <div className="home-greeting">
          <div><p className="greeting-label">GOOD DAY</p><h2>ZeroQOutreach</h2><p>Admissions network overview</p></div>
          <span className="greeting-orb"><Sparkles size={21}/></span>
        </div>
        <div className="kpi-grid">
          {[
            {label:"Schools",value:adminSchools?.length ?? 0,tab:"schools",icon:Building2,meta:"Registered network"},
            {label:"Applications",value:applications?.length ?? 0,tab:"applications",icon:ClipboardList,meta:"Submitted records"},
            {label:"Learners",value:learnerIntakes?.length ?? 0,tab:"learners",icon:Users,meta:"Learner profiles"},
            {label:"Payments received",value:`KSh ${confirmedPaymentTotal.toLocaleString("en-KE")}`,tab:"finance",icon:ClipboardList,meta:"Successful payment records only"},
          ].map(metric=><button key={metric.label} type="button" data-dashboard-tab={metric.tab} className="kpi-card">
            <span className="kpi-top"><span className="kpi-icon"><metric.icon size={17}/></span><ArrowUpRight size={16} className="kpi-arrow"/></span>
            <span className="kpi-value">{metric.value}</span><span className="kpi-label">{metric.label}</span><span className="kpi-meta">{metric.meta}</span>
          </button>)}
        </div>
        <section className="attention-card">
          <div className="attention-icon"><AlertTriangle size={18}/></div>
          <div className="attention-copy"><h3>Needs attention</h3><p>{missingCountyCount ? `${missingCountyCount} school${missingCountyCount===1?"":"s"} missing county details` : "Your school directory has no missing county details."}</p></div>
          <button type="button" data-dashboard-tab="schools" aria-label="Review schools"><ChevronRight size={19}/></button>
        </section>
        <section className="quick-actions">
          <div className="section-heading"><h3>Quick actions</h3><span>SHORTCUTS</span></div>
          <div className="quick-action-grid">
            <button type="button" data-dashboard-tab="schools" data-open-add-school><Plus size={17}/><span>Add school</span></button>
            <button type="button" data-dashboard-tab="access"><UserPlus size={17}/><span>Invite school</span></button>
            <button type="button" data-dashboard-tab="intake"><CalendarDays size={17}/><span>Set intake</span></button>
            <button type="button" data-dashboard-tab="verification"><ShieldCheck size={17}/><span>Rules</span></button>
          </div>
        </section>
        <section className="recent-schools">
          <div className="section-heading"><h3>Recent schools</h3><button type="button" data-dashboard-tab="schools">View all <ArrowUpRight size={14}/></button></div>
          {(adminSchools ?? []).slice(0,5).map(s=><div className="recent-school-row" key={s.id}>
            <span className="school-initials">{s.name.split(/\s+/).slice(0,2).map((part: string)=>part[0]).join("").toUpperCase()}</span>
            <span className="recent-school-name"><b>{s.name}</b><small>{s.county || "County not set"}</small></span>
            <span className={`verified-badge ${s.verified ? "is-verified" : "is-pending"}`}>{s.verified ? <><Check size={12}/> Verified</> : "Pending"}</span>
          </div>)}
          {!adminSchools?.length && <div className="empty-inline"><Building2 size={20}/><span>No schools have been added yet.</span></div>}
        </section>
      </section>}
      {!isGateStaff && isSchoolAdmin && <section data-dashboard-tab-panel="overview" className={`home-workspace school-home ${activeTab === "overview" ? "" : "hidden"}`}>
        <div className="home-greeting">
          <div><p className="greeting-label">SCHOOL WORKSPACE</p><h2>{(memberships[0]?.schools as any)?.name ?? "Your school"}</h2><p>Admissions and learner management</p></div>
          <span className="greeting-orb"><Building2 size={21}/></span>
        </div>
        <div className="kpi-grid">
          {[
            {label:"Applications",value:applications?.length ?? 0,tab:"applications",icon:ClipboardList,meta:"School applications"},
            {label:"Learners",value:learnerIntakes?.length ?? 0,tab:"learners",icon:Users,meta:"Registered profiles"},
            {label:"Open reviews",value:pendingApplications + pendingIntakes + pendingDocuments,tab:"applications",icon:ShieldAlert,meta:"Need your attention"},
            {label:"Reporting slots",value:slots?.length ?? 0,tab:"schedule",icon:CalendarDays,meta:"Scheduled windows"},
          ].map(metric=><button key={metric.label} type="button" data-dashboard-tab={metric.tab} className="kpi-card">
            <span className="kpi-top"><span className="kpi-icon"><metric.icon size={17}/></span><ArrowUpRight size={16} className="kpi-arrow"/></span>
            <span className="kpi-value">{metric.value}</span><span className="kpi-label">{metric.label}</span><span className="kpi-meta">{metric.meta}</span>
          </button>)}
        </div>
        <section className="attention-card">
          <div className="attention-icon"><AlertTriangle size={18}/></div>
          <div className="attention-copy"><h3>Review queue</h3><p>{pendingApplications + pendingIntakes + pendingDocuments ? `${pendingApplications + pendingIntakes + pendingDocuments} items need review` : "You’re up to date. No pending reviews."}</p></div>
          <button type="button" data-dashboard-tab="applications" aria-label="Open review queue"><ChevronRight size={19}/></button>
        </section>
        <section className="quick-actions">
          <div className="section-heading"><h3>Quick actions</h3><span>SCHOOL TOOLS</span></div>
          <div className="quick-action-grid">
            <button type="button" data-dashboard-tab="applications"><ClipboardList size={17}/><span>Applications</span></button>
            <button type="button" data-dashboard-tab="learners"><Users size={17}/><span>Learners</span></button>
            <button type="button" data-dashboard-tab="verification"><ShieldCheck size={17}/><span>Verify rules</span></button>
            <button type="button" data-dashboard-tab="schedule"><CalendarDays size={17}/><span>Schedule</span></button>
          </div>
        </section>
        <section className="recent-schools school-recent-apps">
          <div className="section-heading"><h3>Recent applications</h3><button type="button" data-dashboard-tab="applications">View all <ArrowUpRight size={14}/></button></div>
          {(applications ?? []).slice(0,4).map(app=>{const learner=learners?.find(l=>l.id===app.learner_id);const intake=learnerIntakes?.find(item=>item.id===app.intake_id);const name=intake?.learner_full_name ?? (`${learner?.first_name ?? ""} ${learner?.last_name ?? ""}`.trim() || "Learner");return <div className="recent-school-row" key={app.id}>
            <span className="school-initials">{name.split(/\\s+/).slice(0,2).map((part:string)=>part[0]).join("").toUpperCase()}</span>
            <span className="recent-school-name"><b>{name}</b><small>{app.application_number ?? "Application"} · {new Date(app.created_at).toLocaleDateString("en-KE",{day:"numeric",month:"short",timeZone:"Africa/Nairobi"})}</small></span>
            <span className={`verified-badge ${app.status === "accepted" ? "is-verified" : "is-pending"}`}>{String(app.status).replaceAll("_"," ")}</span>
          </div>})}
          {!applications?.length && <div className="empty-inline"><ClipboardList size={20}/><span>No applications have been received yet.</span></div>}
        </section>
      </section>}
    {params.error && <div role="alert" className="friendly-error"><span className="error-icon"><AlertCircle size={18}/></span><div><b>Invitation not sent</b><p>{params.error}</p></div><Link href="/dashboard/staff?tab=access"><RefreshCw size={14}/> Review</Link></div>}
    {params.success && <p role="status" className="mb-4 rounded-xl bg-emerald-400/10 p-3 text-sm text-emerald-200">{params.success}</p>}
    
    {(isPlatformAdmin || isSchoolAdmin) && <section className={"glass-panel mb-5 rounded-2xl border border-emerald-300/20 p-5 "+(activeTab==="verification"?"":"hidden")} data-dashboard-tab-panel="verification">\n      {verificationCriteriaError && <div className="friendly-error"><span className="error-icon"><AlertCircle size={18}/></span><div><b>Verification rules couldn’t be loaded</b><p>Your existing rules are safe. Check access permissions, then retry.</p></div><Link href="/dashboard/staff?tab=verification"><RefreshCw size={14}/> Retry</Link></div>}
      <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-[10px] font-bold tracking-[.18em] text-emerald-300">RULES ENGINE / RULES-V1</p><h2 className="mt-1 text-lg font-semibold">Verification criteria</h2><p className="mt-1 text-xs text-white/45">{isPlatformAdmin ? "Default rules inherited by participating schools." : "School-specific rules override the ZeroQ default."}</p></div><span className="rounded-full border border-emerald-300/20 bg-emerald-300/10 px-3 py-1 text-[10px] text-emerald-200">NO AI TOKEN REQUIRED</span></div>
      <form action={saveVerificationCriteria} className="mt-4 grid gap-3 md:grid-cols-[1.4fr_.6fr]">
        {isPlatformAdmin && <label className="text-xs text-white/60 md:col-span-2">Criteria scope<select name="schoolId" defaultValue="" className="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-sm"><option value="">ZeroQ default — all schools</option>{(adminSchools??[]).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
        {isSchoolAdmin && <input type="hidden" name="schoolId" value={schoolIds[0]??""}/>}
        <div className="text-xs text-white/60"><p className="mb-2">Required document types</p><VerificationDocumentToggles initialValues={activeVerificationCriteria?.required_document_types ?? ["Birth Certificate","KJSEA Assessment Report"]}/></div>
        <div className="space-y-3"><label className="block text-xs text-white/60">Maximum file size (MB)<input type="number" name="maxFileSizeMb" min="1" max="10" defaultValue={Math.round(Number(activeVerificationCriteria?.max_file_size_bytes??10485760)/1048576)} className="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-sm"/></label><label className="flex items-center gap-2 text-xs text-white/60"><input type="checkbox" name="requireGuardianConsent" defaultChecked={activeVerificationCriteria?.require_guardian_consent??true} className="accent-emerald-300"/> Require guardian consent</label><p className="text-[11px] leading-5 text-white/40">Accepted formats: PDF, JPG and PNG. The current engine checks document labels, file metadata and consent. It does not read document contents or detect forgery.</p><div className="rules-save-bar"><button type="submit">Save verification rules</button></div></div>
      </form>
    </section>}
    {(isPlatformAdmin || isSchoolAdmin) && <section className={"glass-panel mb-5 rounded-2xl border border-white/10 bg-white/[0.055] p-5 shadow-[0_12px_40px_rgba(0,0,0,.18)] backdrop-blur-2xl "+(activeTab==="verification"?"":"hidden")}>
      <div className="flex items-center justify-between"><h2 className="text-lg font-semibold">Verification queue</h2><span className="text-xs text-white/45">{(verificationRuns??[]).length} processed</span></div>
      {!verificationRuns?.length ? <p className="mt-3 text-sm text-white/45">No verification runs yet.</p> : <div className="mt-3 space-y-2">{verificationRuns.slice(0,8).map(run=>{const app=(applications??[]).find(a=>a.id===run.application_id);return <article key={run.application_id} className="rounded-xl border border-white/10 bg-black/20 p-3"><div className="flex items-center justify-between gap-2"><b className="text-sm">{app?.application_number??"Application"}</b><span className={run.outcome==="provisionally_verified"?"text-xs text-emerald-300":"text-xs text-amber-300"}>{run.outcome.replaceAll("_"," ")}</span></div><p className="mt-1 text-xs text-white/45">{Array.isArray(run.findings)?run.findings.map((x:any)=>x.label).join(" · "):"No flags"} · {new Date(run.processed_at).toLocaleString("en-KE",{dateStyle:"medium",timeStyle:"short",timeZone:"Africa/Nairobi"})}</p></article>})}</div>}
    </section>}
    <DashboardTabs tabs={isPlatformAdmin ? [{id:"overview",label:"Home"},{id:"schools",label:"Schools"},{id:"verification",label:"Verify"},{id:"applications",label:"Apps"},{id:"learners",label:"Learners"},{id:"finance",label:"Finance"},{id:"more",label:"More"},{id:"intake",label:"Intake"},{id:"access",label:"Access"}] : isSchoolAdmin ? [{id:"overview",label:"Home"},{id:"applications",label:"Apps"},{id:"learners",label:"Learners"},{id:"verification",label:"Verify"},{id:"schedule",label:"Schedule"},{id:"staff",label:"Staff"},{id:"gate",label:"Gate"}] : [{id:"gate",label:"Scan"}]} activeTab={activeTab} isPlatformAdmin={isPlatformAdmin} isSchoolAdmin={isSchoolAdmin} />
    <div className={`dashboard-content mt-5 grid gap-5 pb-28 ${isPlatformAdmin ? "platform-admin-content" : ""} ${isGateStaff ? "grid-cols-1 max-w-2xl" : "grid-cols-1"}`}>
      {isGateStaff && <section className="grid grid-cols-2 gap-3" aria-label="Admission analytics">
        <article className="rounded-2xl border border-emerald-300/20 bg-emerald-300/[0.07] p-4"><p className="text-xs text-white/55">Admitted learners</p><p className="mt-2 text-2xl font-semibold">{totalAdmittedCount}</p><p className="mt-1 text-[10px] text-white/40">For your assigned school</p></article>
        <article className="rounded-2xl border border-white/10 bg-white/[0.045] p-4"><p className="text-xs text-white/55">Payments received</p><p className="mt-2 text-2xl font-semibold">KSh {staffPaymentsReceived.toLocaleString("en-KE")}</p><p className="mt-1 text-[10px] text-white/40">Successful payment records only</p></article>
      </section>}
      {isPlatformAdmin && <section data-dashboard-tab-panel="finance" className={`space-y-5 ${activeTab==="finance" ? "" : "hidden"}`}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><p className="text-[10px] font-bold tracking-[.18em] text-emerald-300">PAYMENT LEDGER</p><h2 className="mt-1 text-xl font-semibold">Finance</h2><p className="mt-1 text-xs text-white/45">Only successful payment transactions are counted. Admissions are not treated as revenue.</p></div>
          <span className="rounded-full border border-emerald-300/20 bg-emerald-300/10 px-3 py-1.5 text-xs text-emerald-200">KES · confirmed transactions</span>
        </div>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {[{label:"Schools",value:(adminSchools??[]).length},{label:"Admitted learners",value:admittedStudents},{label:"Payments received",value:`KSh ${confirmedPaymentTotal.toLocaleString("en-KE")}`},{label:"Pending transactions",value:pendingPaymentCount}].map(item=><article key={item.label} className="rounded-2xl border border-white/10 bg-white/[.045] p-4"><p className="text-xs text-white/45">{item.label}</p><p className="mt-2 text-2xl font-semibold tracking-tight">{item.value}</p></article>)}
        </div>
        <div className="grid gap-5 xl:grid-cols-[1.5fr_1fr]">
          <section className="rounded-2xl border border-white/10 bg-white/[.045] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-sm font-semibold">Admission fee trend</h3><p className="mt-1 text-xs text-white/45">Fees generated from issued admissions · last six months</p></div><span className="text-[10px] text-white/40">KSh</span></div>
            <div className="mt-4 overflow-hidden">
              <svg viewBox="0 0 600 190" role="img" aria-label="Monthly admission fees generated, school allocation and ZeroQ share line graph" className="h-auto w-full">
                {[20,60,100,140].map(y=><line key={y} x1="24" x2="580" y1={y} y2={y} stroke="rgba(255,255,255,.09)" strokeDasharray="4 5"/>)}
                <polyline points={financeLine("gross")} transform="translate(24 0)" fill="none" stroke="#b8ff57" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
                <polyline points={financeLine("school")} transform="translate(24 0)" fill="none" stroke="#34d399" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
                <polyline points={financeLine("zeroq")} transform="translate(24 0)" fill="none" stroke="#a78bfa" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
                {financeTrend.map((point,index)=><g key={point.label}><text x={24+(index/5)*560} y="178" fill="#87958c" fontSize="11" textAnchor="middle">{point.label}</text><circle cx={24+(index/5)*560} cy={150-(point.gross/financeMax)*130} r="3.5" fill="#b8ff57"/></g>)}
              </svg>
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2 text-[11px] text-white/55"><span><i className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[#b8ff57]"/>Fees generated</span><span><i className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[#34d399]"/>School fee</span><span><i className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[#a78bfa]"/>ZeroQ share</span></div>
          </section>
          <section className="rounded-2xl border border-white/10 bg-white/[.045] p-4 sm:p-5">
            <h3 className="text-sm font-semibold">Payment integration</h3>
            <p className="mt-1 text-xs text-white/45">Actual transaction state, not estimated admission fees.</p>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-white/10 bg-black/20 p-3"><p className="text-[10px] text-white/40">Successful</p><b className="mt-1 block text-xl">{successfulPayments.length}</b></div>
              <div className="rounded-xl border border-white/10 bg-black/20 p-3"><p className="text-[10px] text-white/40">Failed</p><b className="mt-1 block text-xl">{failedPaymentCount}</b></div>
              <div className="rounded-xl border border-white/10 bg-black/20 p-3"><p className="text-[10px] text-white/40">Pending</p><b className="mt-1 block text-xl">{pendingPaymentCount}</b></div>
              <div className="rounded-xl border border-white/10 bg-black/20 p-3"><p className="text-[10px] text-white/40">KES received</p><b className="mt-1 block text-xl">KSh {confirmedPaymentTotal.toLocaleString("en-KE")}</b></div>
            </div>
            <p className="mt-4 rounded-xl border border-amber-300/15 bg-amber-300/[0.05] p-3 text-xs leading-5 text-amber-100/70">Cyzora collection and signed webhook reconciliation are not yet configured. Do not treat an admission as a payment or calculate a school/ZeroQ split until the commercial terms are confirmed.</p>
          </section>
        </div>
        <div className="grid gap-3 sm:grid-cols-3"><article className="rounded-xl border border-white/10 bg-black/20 p-4"><p className="text-xs text-white/45">Confirmed payments</p><p className="mt-1 text-xl font-semibold">KSh {confirmedPaymentTotal.toLocaleString("en-KE")}</p><p className="mt-1 text-[11px] text-white/40">{successfulPayments.length} successful transactions</p></article><article className="rounded-xl border border-white/10 bg-black/20 p-4"><p className="text-xs text-white/45">Pending transactions</p><p className="mt-1 text-xl font-semibold">{pendingPaymentCount}</p><p className="mt-1 text-[11px] text-white/40">Awaiting provider confirmation</p></article><article className="rounded-xl border border-white/10 bg-black/20 p-4"><p className="text-xs text-white/45">Failed transactions</p><p className="mt-1 text-xl font-semibold">{failedPaymentCount}</p><p className="mt-1 text-[11px] text-white/40">Require reconciliation</p></article></div>
      </section>}
      {isPlatformAdmin && <section data-dashboard-tab-panel="more" className={`grid gap-3 sm:grid-cols-2 ${activeTab==="more" ? "" : "hidden"}`}>
        <Link href="/dashboard/staff?tab=intake" data-dashboard-tab="intake" className="rounded-2xl border border-white/10 bg-white/[0.045] p-4 hover:border-emerald-300/30"><p className="text-sm font-semibold">Intake</p><p className="mt-1 text-xs text-white/45">Admissions periods and opening dates</p></Link>
        <Link href="/dashboard/staff?tab=access" data-dashboard-tab="access" className="rounded-2xl border border-white/10 bg-white/[0.045] p-4 hover:border-emerald-300/30"><p className="text-sm font-semibold">Access</p><p className="mt-1 text-xs text-white/45">School invitations and staff permissions</p></Link>
      </section>}
      {isSchoolAdmin && <section data-dashboard-tab-panel="more" className={`grid gap-3 sm:grid-cols-2 ${activeTab==="more" ? "" : "hidden"}`}>
        <Link href="/dashboard/staff?tab=schedule" data-dashboard-tab="schedule" className="rounded-2xl border border-white/10 bg-white/[0.045] p-4"><p className="text-sm font-semibold">Schedule</p><p className="mt-1 text-xs text-white/45">Reporting slots</p></Link>
        <Link href="/dashboard/staff?tab=gate" data-dashboard-tab="gate" className="rounded-2xl border border-white/10 bg-white/[0.045] p-4"><p className="text-sm font-semibold">Gate</p><p className="mt-1 text-xs text-white/45">Admission pass scanning</p></Link>
      </section>}
      {(isPlatformAdmin || isSchoolAdmin) && <section className={"glass-panel mb-5 rounded-2xl border border-emerald-300/20 bg-emerald-300/[0.035] p-5 "+(activeTab==="learners"?"":"hidden")} data-dashboard-tab-panel="learners">
        <div className="flex items-center justify-between gap-3"><div><h2 className="text-lg font-semibold">New learner registrations</h2><p className="mt-1 text-sm text-white/50">Review learner details submitted from the public ZeroQ page.</p></div><span className="rounded-full bg-emerald-300/10 px-3 py-1 text-xs text-emerald-200">{learnerIntakes?.length ?? 0} records</span></div>
        {!learnerIntakes?.length ? <div className="empty-state"><span className="empty-icon"><Users size={21}/></span><b>No learner registrations yet</b><p>New learner profiles will appear here when they are submitted.</p><button type="button" data-dashboard-tab="schools">View schools</button></div> : <div className="mt-4 grid gap-3 md:grid-cols-2">{learnerIntakes.map(item=><article key={item.id} className="rounded-xl border border-white/10 bg-black/20 p-4">
          <div className="flex items-start justify-between gap-3"><div><b>{item.learner_full_name}</b><p className="mt-1 text-xs text-emerald-200">{item.zeroq_id}</p><p className="mt-1 text-xs text-white/50">{item.county} · DOB {item.date_of_birth}</p></div><span className="rounded-full bg-amber-300/10 px-2.5 py-1 text-xs capitalize text-amber-200">{String(item.status).replaceAll("_"," ")}</span></div>
          <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-white/65"><p>KJSEA: {item.kjsea_reference}</p><p>Junior school: {item.junior_school}</p><p>Guardian: {item.guardian_name || "Not supplied"}</p><p>Phone: {item.guardian_phone || "Not supplied"}</p><p>Guardian consent: <span className="capitalize">{String(item.guardian_consent_status || "not_started").replaceAll("_"," ")}</span></p><p>Consent record: {(guardianConsents ?? []).find(c=>c.intake_id===item.id)?.accepted_at ? new Date((guardianConsents ?? []).find(c=>c.intake_id===item.id)!.accepted_at).toLocaleString("en-KE",{dateStyle:"medium",timeStyle:"short",timeZone:"Africa/Nairobi"}) : "Not signed"}</p><p>Signed by: {(guardianConsents ?? []).find(c=>c.intake_id===item.id)?.signature_name || "—"}</p><p>Exception: <span className="capitalize">{String(item.guardian_exception_status || "none").replaceAll("_"," ")}</span></p><p>Preference: {item.boarding_preference}</p><p>Pathway: {item.career_interests || "Not selected"}</p></div>
          <form action={reviewLearnerIntake} className="mt-4 grid gap-2"><input type="hidden" name="intakeId" value={item.id}/><select name="status" defaultValue={item.status} className="rounded-lg border border-white/10 bg-[#101b16] px-3 py-2.5 text-xs"><option value="pending">Pending</option><option value="verified">Verify learner</option><option value="needs_correction">Request correction</option><option value="rejected">Reject</option></select><input name="note" defaultValue={item.school_review_note ?? ""} placeholder="Review note (optional)" className="rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-xs text-white"/><button className="rounded-lg bg-emerald-300 px-3 py-2.5 text-xs font-semibold text-[#07100d]">Save review</button></form>{item.guardian_exception_status==="requested" && <form action={reviewGuardianException} className="mt-3 grid gap-2 rounded-lg border border-amber-300/20 bg-amber-300/[0.04] p-3"><input type="hidden" name="intakeId" value={item.id}/><p className="text-xs text-amber-100">Guardian assistance requested. Review the case before allowing an exception.</p><input required minLength={5} maxLength={500} name="note" placeholder="Reason and supporting notes (required)" className="rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-xs text-white"/><div className="flex gap-2"><button name="decision" value="approved" className="rounded-lg bg-emerald-300 px-3 py-2 text-xs font-semibold text-[#07100d]">Approve exception</button><button name="decision" value="declined" className="rounded-lg border border-red-300/30 px-3 py-2 text-xs text-red-200">Decline</button></div></form>}
        </article>)}</div>}
      </section>}
      <section className={"glass-panel rounded-2xl border border-white/10 bg-white/[0.035] p-5 "+(activeTab==="applications"?"":"hidden")} data-dashboard-tab-panel="applications"><div className="flex items-center justify-between"><h2 className="text-lg font-semibold">{isPlatformAdmin ? "Application activity" : "Applications"}</h2><span className="text-xs text-white/45">{applications?.length ?? 0} records</span></div>
        {!applications?.length ? <div className="empty-state"><span className="empty-icon"><FileText size={21}/></span><b>No applications yet</b><p>Applications will appear here as learners apply to schools.</p><button type="button" data-dashboard-tab="learners">View learners</button></div> : <div className="mt-4 space-y-4">{applications.map(app=>{const learner=learners?.find(l=>l.id===app.learner_id);const intake=learnerIntakes?.find(item=>item.id===app.intake_id);const docs=(documents??[]).filter(d=>d.application_id===app.id);return <article key={app.id} className="rounded-xl border border-white/10 bg-black/20 p-4"><div className="flex flex-wrap items-start justify-between gap-2"><div><b>{intake?.learner_full_name ?? (`${learner?.first_name ?? ""} ${learner?.last_name ?? ""}`.trim() || "Learner")}</b><p className="mt-1 text-xs text-white/45">{app.application_number ?? app.id} · {intake?.zeroq_id ?? learner?.zeroq_id ?? "Learner ID pending"}</p><p className="mt-1 text-xs text-white/45">{intake?.kjsea_reference ? `KJSEA: ${intake.kjsea_reference} · ` : learner?.kjsea_reference ? `KJSEA: ${learner.kjsea_reference} · ` : ""}{intake?.boarding_preference ?? learner?.boarding_preference ?? "Boarding preference not set"}</p></div><span className="rounded-full bg-white/10 px-3 py-1 text-xs capitalize text-emerald-200">{app.status.replace("_"," ")}</span></div>
          {docs.map(doc=><div key={doc.id} className="mt-3 rounded-lg border border-white/10 p-3"><div className="flex flex-wrap items-center justify-between gap-2 text-xs"><span className="min-w-0 break-words">{doc.document_type} · {doc.original_filename} <small className="ml-1 text-white/35">{Math.max(1,Math.round(Number(doc.file_size_bytes ?? 0)/1024))} KB</small></span><span className="capitalize text-white/50">{String(doc.status).replaceAll("_"," ")}</span></div><div className="mt-2 flex flex-wrap items-center gap-3 text-xs">{doc.previewUrl ? <a href={doc.previewUrl} target="_blank" rel="noopener noreferrer" className="text-emerald-200 underline underline-offset-4">Open original document ↗</a> : <span className="text-amber-200/70">Preview unavailable — check storage access</span>}</div>{isAdmin && app.status!=="accepted" && <form action={reviewDocument} className="mt-3 flex flex-wrap gap-2"><input type="hidden" name="documentId" value={doc.id}/><input name="note" placeholder="Review note (optional)" defaultValue={doc.review_note ?? ""} className="min-w-0 flex-1 rounded-md bg-black/30 px-2 py-2 text-xs"/><SendButton name="status" value="verified" className="zeroq-verify-action">Verify</SendButton><button name="status" value="rejected" className="rounded-md border border-red-400/30 px-3 py-2 text-xs text-red-200">Reject</button></form>}</div>)}
          {isAdmin && !["accepted","rejected","waitlisted"].includes(app.status) && <form action={reviewApplication} className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]"><input type="hidden" name="applicationId" value={app.id}/><select name="status" defaultValue={app.status} className="rounded-lg border border-white/10 bg-[#101b16] px-3 py-2 text-xs"><option value="under_review">Under review</option><option value="needs_correction">Needs correction</option><option value="waitlisted">Waitlist</option><option value="rejected">Reject</option></select><input name="note" defaultValue={app.decision_note ?? ""} placeholder="Decision note (optional)" className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs"/><button className="rounded-lg bg-emerald-300 px-3 py-2 text-xs font-semibold text-[#07100d]">Save review</button></form>}
          {app.admission_number && <p className="mt-3 rounded-lg bg-emerald-300/10 p-3 text-xs text-emerald-200">Admission issued: {app.admission_number} · Stream {app.stream_name ?? "Pending"}</p>}
          {isAdmin && ["submitted","under_review","needs_correction"].includes(app.status) && app.application_number && <form action={confirmAdmission} className="mt-3 grid gap-2 rounded-lg border border-emerald-300/20 bg-emerald-300/[0.04] p-3 sm:grid-cols-[1fr_auto]"><input type="hidden" name="applicationId" value={app.id}/><label className="text-xs text-white/60">Confirm admission · Reserved {app.reserved_admission_number ?? app.application_number}<input required name="streamName" maxLength={80} placeholder="Assign stream e.g. STEM A" className="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs"/></label><button className="self-end rounded-lg bg-emerald-300 px-4 py-2.5 text-xs font-semibold text-[#07100d]">Confirm after document review</button></form>}
        </article>})}</div>}
      </section>
      <aside className={`dashboard-aside space-y-5 ${isGateStaff ? "w-full" : ""}`}>
        {canScan && <GateOperationsPanel schools={memberships.map(m=>({id:m.school_id,name:(m.schools as any)?.name ?? "Assigned school",county:(m.schools as any)?.county}))} admittedCount={staffAdmittedCount} scan={params.scan} active={activeTab === "gate"}/>}
        {isSchoolAdmin && <section className={"rounded-2xl border border-white/10 bg-white/[0.035] p-5 "+(activeTab==="schedule"?"":"hidden")} data-dashboard-tab-panel="schedule"><h2 className="text-lg font-semibold">Create reporting slot</h2><p className="mt-1 text-sm text-white/50">Set a future admission reporting window and capacity.</p>{!memberships?.length ? <p className="mt-4 text-sm text-amber-200">Assign this account to a school first.</p> : <form action={createReportingSlot} className="mt-4 space-y-3"><select required name="schoolId" className="w-full rounded-lg border border-white/10 bg-[#101b16] px-3 py-3 text-sm">{memberships.map(m=><option key={m.school_id} value={m.school_id}>{(m.schools as any)?.name ?? "Assigned school"}</option>)}</select><label className="block text-xs text-white/60">Starts<input required type="datetime-local" name="startsAt" className="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-white"/></label><label className="block text-xs text-white/60">Ends<input required type="datetime-local" name="endsAt" className="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-white"/></label><label className="block text-xs text-white/60">Capacity<input required type="number" name="capacity" min="1" max="500" defaultValue="40" className="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-white"/></label><button className="w-full rounded-lg bg-emerald-300 px-4 py-3 text-sm font-semibold text-[#07100d]">Create slot</button></form>}</section>}
        {profile.role === "platform_admin" && <div className="space-y-5">
        <section className={"rounded-2xl border border-emerald-300/20 bg-emerald-300/[0.04] p-4 "+(activeTab==="schools"?"":"hidden")} data-dashboard-tab-panel="schools">
          <div className="flex items-center justify-between gap-3"><div><h2 className="text-base font-semibold">Schools</h2><p className="mt-1 text-xs text-white/45">{adminSchools?.length ?? 0} registered</p></div><details className="relative" data-add-school-details><summary className="add-school-summary">+ Add school</summary><div className="absolute right-0 z-20 mt-2 w-[min(88vw,420px)] rounded-xl border border-white/10 bg-[#101b16] p-4 shadow-2xl"><form action={createSchool} className="grid gap-3">
            <input required name="name" maxLength={160} placeholder="School name" className="rounded-lg border border-white/10 bg-black/30 px-3 py-3 text-sm text-white"/>
            <input required name="county" maxLength={80} placeholder="County" className="rounded-lg border border-white/10 bg-black/30 px-3 py-3 text-sm text-white"/>
            <input type="email" name="contactEmail" placeholder="Official school email (optional)" className="rounded-lg border border-white/10 bg-black/30 px-3 py-3 text-sm text-white"/>
            <input type="tel" name="contactPhone" placeholder="School phone (optional)" className="rounded-lg border border-white/10 bg-black/30 px-3 py-3 text-sm text-white"/>
            <select required name="genderType" className="rounded-lg border border-white/10 bg-[#101b16] px-3 py-3 text-sm"><option value="">School type</option><option>Boys</option><option>Girls</option><option>Mixed</option></select>
            <select required name="boardingType" className="rounded-lg border border-white/10 bg-[#101b16] px-3 py-3 text-sm"><option value="">Boarding arrangement</option><option>Day</option><option>Boarding</option><option>Day and boarding</option></select>
            <input required type="number" name="capacity" min="1" max="10000" defaultValue="200" placeholder="Capacity" className="rounded-lg border border-white/10 bg-black/30 px-3 py-3 text-sm text-white"/>
            <div className="flex flex-wrap gap-4 text-xs text-white/70"><label className="flex items-center gap-2"><input type="checkbox" name="pathways" value="STEM"/> STEM</label><label className="flex items-center gap-2"><input type="checkbox" name="pathways" value="Social Sciences"/> Social Sciences</label><label className="flex items-center gap-2"><input type="checkbox" name="pathways" value="Arts and Sports Science"/> Arts and Sports Science</label></div>
            <button className="rounded-lg bg-emerald-300 px-4 py-3 text-sm font-semibold text-[#07100d]">Save school</button>
          </form></div></details></div>
          <div className="school-toolbar"><label className="school-search-wrap"><Search size={16}/><input type="search" data-school-search placeholder="Search schools or counties" aria-label="Search schools"/></label><div className="school-filters"><button type="button" data-school-filter="all" className="is-selected">All</button><button type="button" data-school-filter="verified">Verified</button><button type="button" data-school-filter="pending">Pending</button><button type="button" data-school-filter="missing">County not set</button></div></div><div className="school-directory">{(adminSchools ?? []).map(s=><article key={s.id} data-school-card data-verified={s.verified ? "true" : "false"} data-county-missing={!s.county?.trim() ? "true" : "false"} data-search-text={`${s.name} ${s.county ?? ""} ${s.gender_type ?? ""} ${s.boarding_type ?? ""}`} className="school-card"><div className="school-card-main"><span className="school-initials">{s.name.split(/\\s+/).slice(0,2).map((part: string)=>part[0]).join("").toUpperCase()}</span><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{s.name}</p><p className="mt-0.5 text-xs text-white/45">{s.county || "County not set"}</p></div>
            <form action={setSchoolVerification} className="shrink-0"><input type="hidden" name="schoolId" value={s.id}/><input type="hidden" name="verified" value={s.verified ? "false" : "true"}/><SendButton className={s.verified ? "zeroq-verify-action is-verified" : "zeroq-verify-action"}>{s.verified ? "Unverify" : "Verify"}</SendButton></form></div><div className="school-card-details"><span className={`verified-badge ${s.verified ? "is-verified" : "is-pending"}`}>{s.verified ? <><Check size={12}/> Verified</> : "Pending"}</span><details><summary aria-label={`More details for ${s.name}`}><ChevronRight size={16}/></summary><div className="school-card-expanded"><p className="text-sm font-semibold">{s.name}</p><p className="mt-1 text-xs text-white/55">{s.county} · {s.gender_type} · {s.boarding_type}</p><p className="mt-2 text-xs text-white/45">Capacity: {s.capacity}</p><p className="mt-1 text-xs text-white/45">Pathways: {(s.pathways ?? []).join(" · ") || "Not set"}</p><p className="mt-1 text-xs text-white/45">Status: {s.verified ? "Verified" : "Pending verification"}</p></div></details></div></article>)}</div>
          {!adminSchools?.length && <p className="py-5 text-center text-sm text-white/45">No schools added yet.</p>}
        </section>
        <section className={"rounded-2xl border border-emerald-300/20 bg-emerald-300/[0.04] p-5 "+(activeTab==="access"?"":"hidden")} data-dashboard-tab-panel="access">
          <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-semibold">Invite a school representative</h2><p className="mt-1 text-sm text-white/50">Send a secure, single-use account activation link by email, SMS or both. School access is assigned only after the invite is accepted.</p></div><span className="rounded-full bg-emerald-300/10 px-3 py-1 text-xs text-emerald-200">Admin only</span></div>
          {!adminSchools?.length ? <p className="mt-4 text-sm text-amber-200">Create an active school record first.</p> : <form action={sendSchoolInvitation} className="mt-4 grid gap-3 sm:grid-cols-2">
            <SearchableSchoolSelect schools={adminSchools} name="schoolId" placeholder="Search and choose a school…" required className="sm:col-span-2"/>
            <input required name="contactName" minLength={2} maxLength={120} placeholder="Representative full name" className="rounded-lg border border-white/10 bg-black/30 px-3 py-3 text-sm text-white"/>
            <input required type="email" name="email" placeholder="Official email address" className="rounded-lg border border-white/10 bg-black/30 px-3 py-3 text-sm text-white"/>
            <input required type="tel" name="phone" placeholder="Mobile number e.g. 0712345678" className="rounded-lg border border-white/10 bg-black/30 px-3 py-3 text-sm text-white"/>
            <select required name="role" className="rounded-lg border border-white/10 bg-[#101b16] px-3 py-3 text-sm"><option value="school_admin">School administrator</option><option value="teacher">Teacher</option><option value="gate_officer">Gate officer</option></select>
            <select required name="channel" defaultValue="email" className="rounded-lg border border-white/10 bg-[#101b16] px-3 py-3 text-sm sm:col-span-2"><option value="email">Email only · recommended while SMS is pending</option><option value="both">Send by email + SMS</option><option value="sms">SMS only</option></select>
            <label className="sm:col-span-2 flex items-start gap-3 rounded-xl border border-emerald-300/15 bg-emerald-300/[0.045] p-3 text-xs leading-5 text-white/70"><input required type="checkbox" name="confirmSend" className="mt-1 h-4 w-4 accent-emerald-300"/><span><b className="block text-white">Confirm invitation</b>I have checked the recipient, school and role. ZeroQ should now generate the secure link and attempt the selected delivery method.</span></label><SendButton className="sm:col-span-2">Confirm &amp; send invitation</SendButton>
          </form>}
          <div className="mt-5"><h3 className="text-sm font-semibold">Recent school invitations</h3>{!schoolInvitations?.length ? <p className="mt-3 text-sm text-white/45">No school invitations sent yet.</p> : <div className="mt-3 space-y-2">{schoolInvitations.map(inv=><div key={inv.id} className="rounded-xl border border-white/10 bg-black/20 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><b className="text-sm">{inv.contact_name} · {(inv.schools as any)?.name ?? "School"}</b><span className="rounded-full bg-white/10 px-2.5 py-1 text-xs capitalize text-emerald-200">{inv.status === "pending" ? "Awaiting acceptance" : inv.status}</span></div><p className="mt-1 text-xs text-white/55">{inv.email} · {inv.phone} · {String(inv.role).replaceAll("_"," ")}</p><p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-white/45"><span className="inline-flex items-center gap-1">{inv.email_sent_at ? <><Check size={13} className="text-emerald-300"/> Email sent</> : "Email not sent"}</span><span className="inline-flex items-center gap-1">{inv.sms_sent_at ? <><Check size={13} className="text-emerald-300"/> SMS accepted</> : "SMS not sent"}</span><span className="inline-flex items-center gap-1">{inv.email_sent_at || inv.sms_sent_at ? <><Check size={13} className="text-emerald-300"/> Delivery confirmed</> : <><AlertCircle size={13} className="text-amber-300"/> Delivery failed</>}</span><span>Expires {new Date(inv.expires_at).toLocaleDateString("en-KE",{dateStyle:"medium",timeZone:"Africa/Nairobi"})}</span></p></div>)}</div>}</div>
        </section>
        <section className={"rounded-2xl border border-white/10 bg-white/[0.035] p-5 "+(activeTab==="intake"?"":"hidden")} data-dashboard-tab-panel="intake"><h2 className="text-lg font-semibold">Admissions periods</h2><form action={createAdmissionsPeriod} className="mt-4 grid gap-3 sm:grid-cols-2"><input required name="name" maxLength={120} placeholder="Period name e.g. Grade 10 Intake" className="rounded-lg border border-white/10 bg-black/30 px-3 py-3 text-sm text-white"/><input required name="academicYear" inputMode="numeric" pattern="20[0-9]{2}" placeholder="Academic year e.g. 2027" className="rounded-lg border border-white/10 bg-black/30 px-3 py-3 text-sm text-white"/><label className="text-xs text-white/55">Opens (optional)<input type="datetime-local" name="opensAt" className="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-white"/></label><label className="text-xs text-white/55">Closes (optional)<input type="datetime-local" name="closesAt" className="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-white"/></label><button className="rounded-lg bg-emerald-300 px-4 py-3 text-sm font-semibold text-[#07100d] sm:col-span-2">Create admissions period</button></form><div className="mt-5 space-y-2">{(adminPeriods ?? []).map(period=><form key={period.id} action={setAdmissionsPeriodStatus} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/10 bg-black/20 p-3"><div><b className="text-sm">{period.name} · {period.academic_year}</b><p className="mt-1 text-xs capitalize text-white/45">{period.status}{period.opens_at ? ` · Opens ${new Date(period.opens_at).toLocaleString("en-KE",{dateStyle:"medium",timeStyle:"short",timeZone:"Africa/Nairobi"})}` : ""}</p></div><input type="hidden" name="periodId" value={period.id}/><select name="status" defaultValue={period.status} className="rounded-md border border-white/10 bg-[#101b16] px-3 py-2 text-xs"><option value="draft">Draft</option><option value="open">Open</option><option value="closed">Closed</option></select><button className="rounded-md border border-white/15 px-3 py-2 text-xs">Save</button></form>)}</div></section>
      </div>}

      {isSchoolAdmin && <section className={"rounded-2xl border border-emerald-300/20 bg-emerald-300/[0.04] p-5 "+(activeTab==="staff"?"":"hidden")} data-dashboard-tab-panel="staff">
        <h2 className="text-lg font-semibold">Invite a teacher</h2>
        <p className="mt-1 text-sm text-white/50">Send a one-time activation link by SMS. The teacher gets a restricted dashboard with gate scanning and school admission summaries only.</p>
        <p className="mt-2 text-xs leading-5 text-amber-200/80">SMS delivery requires an active MobileSasa sender. If business or sender approval is still pending, ZeroQ will report that the invitation was not delivered.</p>
        {!memberships.length ? <p className="mt-4 text-sm text-amber-200">Your account has no active school assignment.</p> : <form action={sendSchoolInvitation} className="mt-4 grid gap-3">
          <input type="hidden" name="schoolId" value={memberships[0].school_id}/>
          <input type="hidden" name="role" value="teacher"/>
          <input type="hidden" name="channel" value="sms"/>
          <input required name="contactName" minLength={2} maxLength={120} placeholder="Teacher full name" className="rounded-lg border border-white/10 bg-black/30 px-3 py-3 text-sm text-white"/>
          <input required type="email" name="email" placeholder="Teacher email address" className="rounded-lg border border-white/10 bg-black/30 px-3 py-3 text-sm text-white"/>
          <input required type="tel" name="phone" placeholder="Mobile e.g. 0712345678" className="rounded-lg border border-white/10 bg-black/30 px-3 py-3 text-sm text-white"/>
          <label className="flex items-start gap-3 rounded-xl border border-white/10 bg-black/20 p-3 text-xs leading-5 text-white/65"><input required type="checkbox" name="confirmSend" className="mt-1 accent-emerald-300"/><span>I confirm this teacher should receive a ZeroQ invitation for {String((memberships[0].schools as any)?.name ?? "our school")}.</span></label>
          <SendButton>Send teacher invite by SMS</SendButton>
        </form>}
      </section>}
      <section className={"rounded-2xl border border-white/10 bg-white/[0.035] p-5 "+(activeTab==="schedule"?"":"hidden")} data-dashboard-tab-panel="schedule"><h2 className="text-lg font-semibold">Reporting schedule</h2>{!slots?.length ? <p className="mt-3 text-sm text-white/50">No reporting slots yet.</p> : <div className="mt-3 space-y-2">{slots.map(slot=><div key={slot.id} className="rounded-lg bg-black/20 p-3 text-xs"><b>{new Date(slot.starts_at).toLocaleString("en-KE",{dateStyle:"medium",timeStyle:"short",timeZone:"Africa/Nairobi"})}</b><p className="mt-1 text-white/50">Capacity: {slot.capacity} · Ends {new Date(slot.ends_at).toLocaleTimeString("en-KE",{timeStyle:"short",timeZone:"Africa/Nairobi"})}</p></div>)}</div>}</section>
      </aside>
    </div>
  </div></main>;
}