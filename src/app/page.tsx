"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, CheckCircle2, GraduationCap, Search, ShieldCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { PublicRegistrationForm } from "@/components/public-registration-form";
import { PublicSchoolsDirectory } from "@/components/public-schools";
import { GuardianConsentFlow } from "@/components/guardian-consent-flow";

type Tab = "home" | "track" | "register" | "schools";

function AnimatedStat({ value, suffix = "", label }: { value: number; suffix?: string; label: string }) {
  const [count, setCount] = useState(0);
  const [pop, setPop] = useState(false);
  const node = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = node.current;
    if (!element) return;
    let frame = 0;
    let kickoff: ReturnType<typeof setTimeout> | undefined;
    let started = false;
    let observer: IntersectionObserver | undefined;
    const start = () => {
      if (started) return;
      started = true;
      setPop(true);
      kickoff = setTimeout(() => {
      setPop(false);
      const duration = 1500;
      const startAt = performance.now();
      const tick = (now: number) => {
        const progress = Math.min((now - startAt) / duration, 1);
        setCount(Math.round(value * (1 - Math.pow(1 - progress, 3))));
        if (progress < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
      }, 620);
    };
    observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { start(); observer?.disconnect(); }
    }, { threshold: 0.35 });
    observer.observe(element);
    return () => { observer?.disconnect(); cancelAnimationFrame(frame); if(kickoff) clearTimeout(kickoff); };
  }, [value]);
  return <div className="scale-stat" ref={node}><strong className={pop?"stat-pop":""}>{count.toLocaleString("en-KE")}{suffix}</strong><span>{label}</span></div>;
}


export default function Home() {
  const router=useRouter();
  const [tab,setTab]=useState<Tab>("home");
  const [barScrolled,setBarScrolled]=useState(false);
  useEffect(()=>{const onScroll=()=>setBarScrolled(window.scrollY>12);onScroll();window.addEventListener("scroll",onScroll,{passive:true});return()=>window.removeEventListener("scroll",onScroll);},[]);
  const [applicationId,setApplicationId]=useState("");
  const [assessmentReference,setAssessmentReference]=useState("");
  const [tracking,setTracking]=useState(false);
  const [startingApplication,setStartingApplication]=useState<string | null>(null);
  const [trackError,setTrackError]=useState("");
  const [trackRows,setTrackRows]=useState<any[]>([]);
  async function trackApplication(event:React.FormEvent<HTMLFormElement>) {
    event.preventDefault();setTracking(true);setTrackError("");setTrackRows([]);
    const supabase=createClient();
    const {data,error}=await supabase.rpc("zeroq_public_track",{p_zeroq_id:applicationId.trim().toUpperCase(),p_kjsea_reference:assessmentReference.trim()});
    setTracking(false);
    if(error||!Array.isArray(data)||!data.length){setTrackError("No matching record was found. Check the ZeroQ ID or contact the selected school.");return;}
    setTrackRows(data);
  }
  async function startAdmissionApplication(row:any) {
    setStartingApplication(row.id);setTrackError("");
    const supabase=createClient();
    const {data,error}=await supabase.rpc("zeroq_start_intake_application",{p_zeroq_id:applicationId.trim().toUpperCase(),p_kjsea_reference:assessmentReference.trim()});
    setStartingApplication(null);
    if(error||!data?.id){setTrackError(error?.message || "We could not start the application. Please try again.");return;}
    router.push("/dashboard?success="+encodeURIComponent("Draft application created. Upload the required documents to continue."));
  }
  const tabs: {id:Tab;label:string}[]=[{id:"home",label:"Home"},{id:"track",label:"Track"},{id:"register",label:"Register"},{id:"schools",label:"Schools"}];
  return <main className="zeroq-shell">
    <header className={`topbar${barScrolled?" topbar-scrolled":""}`}>
      <Link className="brand" href="/" onClick={()=>setTab("home")} aria-label="ZeroQ home"><span className="brand-symbol"><img src="/images/zeroq-icon.webp" alt=""/></span><span className="brand-word">Zero<span>Q</span><small>ADMISSIONS, MADE CLEAR</small></span></Link>
      <nav className="tab-nav" aria-label="Main navigation"><span className={"tab-indicator tab-"+tab}/>{tabs.map(item=><button key={item.id} className={"tab-link "+(tab===item.id?"active":"")} onClick={()=>setTab(item.id)} aria-current={tab===item.id?"page":undefined}>{item.label}</button>)}<Link className="tab-link login-tab-link" href="/login">Login <ArrowUpRight size={14}/></Link></nav>
    </header>

    <div className="tab-content" key={tab}>
      {tab==="home"&&<>
        <section className="hero-section">
          <div className="hero-background" aria-hidden="true"/>
          <div className="hero-overlay"/>
          <div className="hero-copy">
            <div className="eyebrow"><span className="eyebrow-dot"/> KENYA · KJSEA · SENIOR SCHOOL</div>
            <h1>Your next chapter.<br/><em>Without the queues.</em></h1>
            <p className="hero-description">One clear journey from learner registration to school reporting.</p>
            <div className="hero-buttons"><button className="button-primary" onClick={()=>setTab("register")}>Register a learner <ArrowRight size={18}/></button><button className="button-quiet" onClick={()=>setTab("track")}>Track admission <ArrowRight size={17}/></button></div>
            <div className="hero-assurance"><ShieldCheck size={18}/><span>Clear steps. School-led verification.</span></div><p className="queue-whisper" aria-label="Say goodbye to the long queues"><span>say goodbye to the long queues</span></p>
          </div>
          <div className="hero-glass-note"><span className="hero-note-icon"><GraduationCap size={24}/></span><div><small>YOUR TRANSITION, ORGANIZED</small><b>Apply · Prepare · Report</b></div><span className="hero-note-check"><CheckCircle2 size={18}/></span></div>
        </section>
        <div className="brand-glass-card"><div className="brand-glass-mark"><img src="/images/zeroq-icon.webp" alt=""/></div><div className="brand-glass-word"><b>Zero<span>Q</span></b><small>POWERED BY ELIMUNOVA</small></div><div className="brand-glass-divider"/><p>Every learner.<br/><strong>One clear journey.</strong></p><span className="brand-glass-orbit" aria-hidden="true"/></div>
        <div className="moving-strip" aria-label="ZeroQ services"><div className="moving-track">{[0,1].map(i=><div className="moving-group" key={i}><img className="moving-logo-strip" src="/images/zeroq-strip.webp" alt=""/><span>LEARNER PASSPORTS</span><i/><span>EXPLORE SCHOOLS</span><i/><span>TRACK ADMISSIONS</span><i/><span>REPORT WITH CONFIDENCE</span><i/></div>)}</div></div>
        <section className="platform-scale" aria-label="Illustrative ZeroQ platform figures"><div className="scale-heading"><span className="eyebrow">A CLEARER ADMISSIONS JOURNEY</span><h2>More access. <em>Less waiting.</em></h2><p>Illustrative demo figures — not live platform totals.</p></div><div className="scale-grid"><AnimatedStat value={1200} suffix="+" label="Schools in the network"/><AnimatedStat value={85000} suffix="+" label="Learners supported"/><AnimatedStat value={24000} suffix="+" label="Admissions processed"/></div></section>
        <section className="home-details"><div className="details-heading"><div className="eyebrow">ZEROQ ADMISSIONS</div><h2>From Grade 9 to <em>senior school.</em></h2><p>Everything starts with a learner profile.</p></div>
          <div className="benefit-grid"><article><span className="benefit-icon"><CheckCircle2/></span><b>Register once</b><p>Keep learner and guardian details together.</p></article><article><span className="benefit-icon"><Search/></span><b>Find a school</b><p>Filter schools by county, type and pathway.</p></article><article><span className="benefit-icon"><ShieldCheck/></span><b>School review</b><p>Schools verify details and update progress.</p></article></div>
          <div className="reporting-feature"><img src="/images/reporting-day.jpg" alt="Learners and families arriving for school reporting"/><div><div className="eyebrow">SCHOOL-LED ADMISSIONS</div><h3>Less waiting. More clarity.</h3><p>Schools review learner information and guide the next steps.</p><button className="button-quiet" onClick={()=>setTab("schools")}>Explore schools <ArrowRight size={17}/></button></div></div>
        </section>
      </>}
      {tab==="track"&&<section className="form-screen"><div className="form-intro"><div className="eyebrow">ADMISSION TRACKING</div><h1>Know where<br/><em>you stand.</em></h1><p>Enter the ZeroQ ID on your learner passport.</p><div className="form-trust"><ShieldCheck size={18}/>School updates appear as they are reviewed.</div></div>
        <form className="form-card" onSubmit={trackApplication}><span className="form-step">LEARNER JOURNEY</span><h2>Track an application</h2><label htmlFor="application-id">ZeroQ ID</label><input id="application-id" required value={applicationId} onChange={e=>setApplicationId(e.target.value.toUpperCase())} placeholder="ZQ-2027-XXXXXXXXXX"/><label htmlFor="assessment-reference">KJSEA assessment reference</label><input id="assessment-reference" required value={assessmentReference} onChange={e=>setAssessmentReference(e.target.value)} placeholder="Your KJSEA reference"/><button className="button-primary full-button" disabled={tracking}>{tracking?"Checking…":"Track status"} <ArrowRight size={18}/></button>{trackError&&<p className="track-error" role="alert">{trackError}</p>}{trackRows.map((row,i)=><article className="track-result" key={row.id??i}><b>{row.school??"School application"}</b><span>{String(row.status??"pending").replaceAll("_"," ")}</span><small>Guardian consent: {String(row.guardian_consent_status??"not_started").replaceAll("_"," ")}</small>{row.guardian_exception_status==="requested"&&<small>School assistance requested for guardian verification.</small>}{row.guardian_consent_status!=="verified"&&<><p className="form-hint">A parent or recognised guardian must complete phone verification. If no guardian is available, contact your junior school or selected senior school for assistance.</p><GuardianConsentFlow zeroqId={row.zeroq_id??applicationId} kjseaReference={assessmentReference} onVerified={()=>setTrackRows(rows=>rows.map(item=>item.id===row.id?{...item,guardian_consent_status:"verified",guardian_exception_status:"none"}:item))}/></>}{row.application && <div className="public-form-success"><b>Application {row.application.application_number ?? "draft created"}</b><span>Status: {String(row.application.status).replaceAll("_"," ")}</span></div>}{row.status==="verified"&&row.guardian_consent_status==="verified" ? <button type="button" className="button-primary full-button" disabled={startingApplication===row.id} onClick={()=>startAdmissionApplication(row)}>{startingApplication===row.id?"Opening parent portal…":row.application?"Continue existing application":"Start admission application"} <ArrowRight size={18}/></button> : row.guardian_consent_status==="verified" ? <div className="public-form-success"><span>Guardian verified. The school is reviewing the learner registration before an online application can begin.</span><Link href="/dashboard" className="button-quiet">Open parent dashboard <ArrowRight size={16}/></Link></div> : row.guardian_exception_status==="approved" ? <p className="form-hint">The school has recorded an exception. Contact the school for assisted processing; a verified guardian is still required for the online parent portal.</p> : null}</article>)}<small>Use both details to protect the learner record. Need help? Contact your selected school.</small></form></section>}
      {tab==="register"&&<PublicRegistrationForm/>}
      {tab==="schools"&&<PublicSchoolsDirectory/>}
    </div>
    <footer className="site-footer"><Link className="brand footer-brand" href="/" onClick={()=>setTab("home")}><span className="brand-symbol"><img src="/images/zeroq-icon.webp" alt=""/></span><span className="brand-word"><img className="brand-wordmark" src="/images/zeroq-wordmark.webp" alt="ZeroQ, powered by ElimuNova"/></span></Link><span>Designed for a smoother admission journey.</span><small>© 2026 ZeroQ · Powered by ElimuNova</small></footer>
  </main>;
}
