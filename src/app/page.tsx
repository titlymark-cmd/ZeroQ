"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, CheckCircle2, ChevronRight, GraduationCap, Menu, Search, ShieldCheck, Sparkles, X } from "lucide-react";

type Tab = "home" | "track" | "register";

export default function Home() {
  const [tab, setTab] = useState<Tab>("home");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [applicationId, setApplicationId] = useState("");
  const tabs: { id: Tab; label: string }[] = [
    { id: "home", label: "Home" }, { id: "track", label: "Track" }, { id: "register", label: "Register" },
  ];

  return (
    <main className="zeroq-shell">
      <header className="topbar">
        <Link className="brand" href="/" onClick={() => setTab("home")} aria-label="ZeroQ home">
          <span className="brand-symbol"><img src="/images/zeroq-icon.webp" alt="" /></span>
          <span className="brand-word">Zero<span>Q</span><small>ADMISSIONS, MADE CLEAR</small></span>
        </Link>
        <nav className={"tab-nav " + (mobileMenu ? "is-open" : "")} aria-label="Main navigation">
          <span className={"tab-indicator tab-" + tab} aria-hidden="true" />
          {tabs.map((item) => (
            <button key={item.id} className={"tab-link " + (tab === item.id ? "active" : "")}
              onClick={() => { setTab(item.id); setMobileMenu(false); }}
              aria-current={tab === item.id ? "page" : undefined}>{item.label}</button>
          ))}
        </nav>
        <div className="top-actions">
          <Link className="staff-link" href="/login">School portal <ArrowUpRight size={15} /></Link>
          <button className="mobile-toggle" onClick={() => setMobileMenu(!mobileMenu)} aria-label="Toggle navigation">
            {mobileMenu ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </header>

      <div className="tab-content" key={tab}>
        {tab === "home" && <>
          <section className="hero-section">
            <div className="hero-copy">
              <div className="eyebrow"><span className="eyebrow-dot" /> SENIOR SCHOOL ADMISSIONS</div>
              <h1>Your next chapter.<br /><em>Without the queues.</em></h1>
              <p className="hero-description">A clearer way to apply, follow your admission and prepare for the next step.</p>
              <div className="hero-buttons">
                <button className="button-primary" onClick={() => setTab("register")}>Create learner passport <ArrowRight size={17} /></button>
                <button className="button-quiet" onClick={() => setTab("track")}>Track an application <ChevronRight size={17} /></button>
              </div>
              <div className="hero-assurance"><ShieldCheck size={17} /><span>Simple. Guided. Secure.</span></div>
            </div>
            <div className="hero-art" role="img" aria-label="Learners and families preparing for school admission">
              <div className="hero-art-image" /><div className="hero-art-shade" />
              <div className="hero-art-caption"><span>THE NEXT STEP, MADE SIMPLE</span><b>One journey. Clear steps.</b></div>
              <div className="hero-stamp"><GraduationCap size={22} /><span>ZEROQ</span></div>
            </div>
          </section>
          <div className="moving-strip" aria-label="ZeroQ services"><div className="moving-track">
            {[0, 1].map((i) => <div className="moving-group" key={i}>
              <img className="moving-logo-strip" src="/images/zeroq-strip.webp" alt="" />
              <span>CREATE A LEARNER PASSPORT</span><i /><span>EXPLORE SCHOOLS</span><i />
              <span>TRACK YOUR APPLICATION</span><i /><span>PREPARE FOR ADMISSION</span><i />
            </div>)}
          </div></div>
          <section className="home-details">
            <div className="details-heading"><div className="eyebrow">A BETTER ADMISSION EXPERIENCE</div>
              <h2>Everything in <em>one place.</em></h2><p>Less paperwork. Clearer updates. A smoother start.</p></div>
            <div className="benefit-grid">
              <article><span className="benefit-icon"><CheckCircle2 /></span><b>Apply once</b><p>Keep learner details and school choices together.</p></article>
              <article><span className="benefit-icon"><Search /></span><b>Find a school</b><p>Explore schools and review useful information.</p></article>
              <article><span className="benefit-icon"><ShieldCheck /></span><b>Stay informed</b><p>Follow each step from one simple place.</p></article>
            </div>
            <div className="reporting-feature">
              <img src="/images/reporting-day.jpg" alt="Learners and families arriving with their belongings on school reporting day" />
              <div><div className="eyebrow">FOR PARENTS & GUARDIANS</div><h3>Reporting day, made simpler.</h3><p>Keep learner details, documents and next steps together.</p><button className="button-quiet" onClick={() => setTab("register")}>Create a learner passport <ArrowRight size={16} /></button></div>
            </div>
          </section>
        </>}

        {tab === "track" && <section className="form-screen">
          <div className="form-intro"><div className="eyebrow">YOUR ADMISSION JOURNEY</div>
            <h1>Know where<br /><em>you stand.</em></h1>
            <p>Enter your ZeroQ ID to continue tracking your application.</p>
            <div className="form-trust"><ShieldCheck size={17} /> Your details stay protected.</div></div>
          <div className="form-card"><span className="form-step">APPLICATION TRACKING</span>
            <h2>Track your application</h2><p>Use the ID on your learner passport.</p>
            <label htmlFor="application-id">ZeroQ ID</label>
            <input id="application-id" value={applicationId} onChange={(e) => setApplicationId(e.target.value.toUpperCase())} placeholder="e.g. ZQ-2027-XXXXXXXXXX" />
            <Link className="button-primary full-button" href={applicationId.trim() ? "/login?next=" + encodeURIComponent("/dashboard?track=" + applicationId.trim()) : "/login"}>Continue <ArrowRight size={17} /></Link>
            <small>Need help? Contact your school administrator.</small></div>
        </section>}

        {tab === "register" && <section className="form-screen">
          <div className="form-intro"><div className="eyebrow">START HERE</div>
            <h1>One small step.<br /><em>A new beginning.</em></h1>
            <p>Create a learner passport to begin your admission journey.</p>
            <div className="form-trust"><Sparkles size={17} /> A guided process, step by step.</div></div>
          <div className="form-card register-card"><span className="form-step">LEARNER PASSPORT</span>
            <h2>Ready to begin?</h2><p>Set up your account to create and manage a learner passport.</p>
            <div className="register-points"><div><CheckCircle2 size={17} /><span>Learner details in one place</span></div>
              <div><CheckCircle2 size={17} /><span>School preferences made clear</span></div>
              <div><CheckCircle2 size={17} /><span>Application progress you can follow</span></div></div>
            <Link className="button-primary full-button" href="/register">Create learner passport <ArrowRight size={17} /></Link>
            <div className="existing-account">Already registered? <Link href="/login">Sign in</Link></div></div>
        </section>}
      </div>

      <footer className="site-footer">
        <Link className="brand footer-brand" href="/" onClick={() => setTab("home")}>
          <span className="brand-symbol"><img src="/images/zeroq-icon.webp" alt="" /></span>
          <span className="brand-word"><img className="brand-wordmark" src="/images/zeroq-wordmark.webp" alt="ZeroQ, powered by ElimuNova" /></span>
        </Link>
        <span>Designed for a smoother admission journey.</span><small>© 2026 ZeroQ · Powered by ElimuNova</small>
      </footer>
    </main>
  );
}
