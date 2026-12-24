"use client";

import { useState } from "react";
import {
  ArrowRight, ArrowUpRight, BadgeCheck, BookOpen, Check, ChevronRight,
  ClipboardCheck, Clock3, GraduationCap, LockKeyhole, Menu, ScanLine,
  ShieldCheck, Sparkles, Users, X
} from "lucide-react";

export default function Home() {
  const [modal, setModal] = useState<"apply" | "track" | null>(null);
  const [menu, setMenu] = useState(false);
  const ModalIcon = modal === "apply" ? ClipboardCheck : ShieldCheck;

  return (
    <main>
      <nav className="nav wrap">
        <a className="brand" href="#" aria-label="ZeroQ home">
          <span className="brandmark" aria-hidden="true">
            <svg viewBox="0 0 64 64" role="img" focusable="false">
              <defs><linearGradient id="zeroq-metal" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f4fff8"/><stop offset=".48" stopColor="#a9c8b5"/><stop offset="1" stopColor="#39d353"/></linearGradient></defs>
              <path d="M32 12 54 24 32 36 10 24 32 12Z" fill="#101b15" stroke="#e7f5eb" strokeWidth="2"/>
              <path d="M17 27v9c9 7 21 7 30 0v-9" fill="none" stroke="#39d353" strokeWidth="2"/>
              <circle cx="31" cy="37" r="17" fill="none" stroke="url(#zeroq-metal)" strokeWidth="5"/>
              <path d="M42 49 54 58" stroke="#39d353" strokeWidth="6" strokeLinecap="round"/>
              <path d="M8 43c8-15 31-27 49-16" fill="none" stroke="#39d353" strokeWidth="2.5" strokeLinecap="round"/>
              <path d="M53 21l5 5-7 1" fill="none" stroke="#b8ffd0" strokeWidth="2"/>
              <path d="M54 24v9" stroke="#d9a441" strokeWidth="2" strokeLinecap="round"/>
            </svg>
          </span>
          <span className="brandword">Zero<span>Q</span><small>POWERED BY ELIMUNOVA</small></span>
        </a>
        <div className={"navlinks " + (menu ? "show" : "")}>
          <a href="#how" onClick={() => setMenu(false)}>How it works</a>
          <a href="#families" onClick={() => setMenu(false)}>For families</a>
          <a href="#schools" onClick={() => setMenu(false)}>For schools</a>
        </div>
        <div className="navright">
          <a className="navlogin" href="/track">Track my transition</a>
          <a className="navcta" href="/register">Get started <ArrowUpRight size={16}/></a>
          <button className="menubtn" onClick={() => setMenu(!menu)} aria-label="Toggle menu">{menu ? <X/> : <Menu/>}</button>
        </div>
      </nav>

      <section className="hero">
        <div className="hero-glow glow-a" /><div className="hero-glow glow-b" />
        <div className="wrap hero-inner">
          <div className="hero-copy">
            <div className="eyebrow"><span className="pulse"/> KENYA'S DIGITAL ADMISSIONS EXPERIENCE</div>
            <h1>Your next chapter.<br/><em>Without the queues.</em></h1>
            <p className="lead">One simple place for Grade 9 learners and their families to prepare for senior school, organise admission documents, follow every step and report with confidence.</p>
            <div className="hero-actions">
              <a className="primary" href="/register">Start learner registration <ArrowRight size={18}/></a>
              <a className="textbtn" href="/track">Track my transition <ChevronRight size={17}/></a>
            </div>
            <div className="trustline">
              <span className="trusticon"><ShieldCheck size={17}/></span>
              <p><b>Clear. Guided. Secure.</b><br/>A better way through the admissions journey.</p>
            </div>
          </div>
          <div className="hero-photo-caption"><span className="pulse"/> A simpler, more organised admissions journey</div>
        </div>
        <div className="hero-bottomline"><span/> A SMARTER WAY TO MOVE FORWARD <span/></div>
      </section>

      <section className="stats wrap">
        <div><b>01</b><span>Register once</span></div><div><b>02</b><span>Explore senior schools</span></div>
        <div><b>03</b><span>Track every step</span></div><div><b>04</b><span>Report with confidence</span></div>
      </section>

      <section className="section wrap" id="how">
        <div className="sectionintro"><div className="eyebrow">A CLEARER WAY FORWARD</div><h2>Four steps.<br/><em>One journey.</em></h2><p>From the first learner details to reporting day, keep the important things in one place.</p></div>
        <div className="featuregrid">
          <article className="feature"><span className="featureicon"><ClipboardCheck/></span><small>01 / APPLY</small><h3>Create a learner passport</h3><p>Build a learner profile and receive a unique ZeroQ ID to follow the transition journey.</p><a href="/register">Start registration <ArrowUpRight size={15}/></a></article>
          <article className="feature"><span className="featureicon"><BookOpen/></span><small>02 / EXPLORE</small><h3>Find the right school</h3><p>Discover senior schools and review the information that matters to your family.</p><a href="#schools">Explore the experience <ArrowUpRight size={15}/></a></article>
          <article className="feature"><span className="featureicon"><Clock3/></span><small>03 / TRACK</small><h3>Know what comes next</h3><p>Follow progress, understand outstanding steps and stay informed throughout the process.</p><a href="/track">Track progress <ArrowUpRight size={15}/></a></article>
          <article className="feature"><span className="featureicon"><ShieldCheck/></span><small>04 / VERIFY</small><h3>Keep documents organised</h3><p>Bring the required admission information together for a clearer verification process.</p><a href="#security">Our approach <ArrowUpRight size={15}/></a></article>
        </div>
      </section>

      <section className="familyband" id="families"><div className="wrap familyinner">
        <div className="familyvisual"><div className="passport"><div className="passporttop"><span>ZEROQ</span><BadgeCheck size={18}/></div><div className="passporticon"><GraduationCap size={30}/></div><small>LEARNER PASSPORT</small><strong>ZQ-2027-XXXX</strong><div className="passportline"/><div className="passportmeta"><span>STATUS</span><b>Journey ready</b></div></div><div className="family-orbit"/></div>
        <div><div className="eyebrow">FOR LEARNERS & GUARDIANS</div><h2>Every step,<br/><em>easier to follow.</em></h2><p>ZeroQ gives learners and guardians a shared view of the transition journey—from the learner passport and school preferences to documents, updates and reporting.</p><div className="familychecks"><span><Check/> A unique learner ID</span><span><Check/> Clear progress and next steps</span><span><Check/> A place for admission documents</span></div><a className="primary" href="/register">Explore learner registration <ArrowRight size={17}/></a></div>
      </div></section>

      <section className="schoolband" id="schools"><div className="wrap schoolinner">
        <div><div className="eyebrow">FOR SCHOOLS & ADMISSIONS TEAMS</div><h2>Less admin friction.<br/><em>More room to focus.</em></h2><p>A coordinated view of applications, learner records and admission workflows—designed to help school teams stay organised and make reporting more predictable.</p></div>
        <div className="schoolpoints"><div><Users/><span><b>One organised view</b><small>Keep learner applications easy to follow.</small></span></div><div><BookOpen/><span><b>Clearer workflows</b><small>Support consistent review and verification.</small></span></div><div><Sparkles/><span><b>Better reporting flow</b><small>Help reduce unnecessary queues on reporting day.</small></span></div></div>
      </div></section>

      <section className="security wrap" id="security"><div className="securityicon"><ShieldCheck size={34}/></div><div><div className="eyebrow">PRIVACY IS NOT AN AFTERTHOUGHT</div><h2>Built around trust.<br/><em>Designed with care.</em></h2><p>ZeroQ is being developed with responsible access, guardian consent, role-based permissions and careful handling of learner information at its core.</p></div><div className="securitytag"><LockKeyhole size={17}/> Security-first approach</div></section>

      <section className="closing"><div className="wrap closinginner"><div className="eyebrow">THE NEXT CHAPTER STARTS HERE</div><h2>Make the transition<br/><em>feel simpler.</em></h2><p>One learner. One journey. Fewer queues.</p><a className="primary" href="/register">Get started with ZeroQ <ArrowRight size={18}/></a></div></section>

      <footer><div className="wrap footerinner"><a className="brand" href="#"><span className="brandmark" aria-hidden="true">
            <svg viewBox="0 0 64 64" role="img" focusable="false">
              <defs><linearGradient id="zeroq-metal" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f4fff8"/><stop offset=".48" stopColor="#a9c8b5"/><stop offset="1" stopColor="#39d353"/></linearGradient></defs>
              <path d="M32 12 54 24 32 36 10 24 32 12Z" fill="#101b15" stroke="#e7f5eb" strokeWidth="2"/>
              <path d="M17 27v9c9 7 21 7 30 0v-9" fill="none" stroke="#39d353" strokeWidth="2"/>
              <circle cx="31" cy="37" r="17" fill="none" stroke="url(#zeroq-metal)" strokeWidth="5"/>
              <path d="M42 49 54 58" stroke="#39d353" strokeWidth="6" strokeLinecap="round"/>
              <path d="M8 43c8-15 31-27 49-16" fill="none" stroke="#39d353" strokeWidth="2.5" strokeLinecap="round"/>
              <path d="M53 21l5 5-7 1" fill="none" stroke="#b8ffd0" strokeWidth="2"/>
              <path d="M54 24v9" stroke="#d9a441" strokeWidth="2" strokeLinecap="round"/>
            </svg>
          </span><span className="brandword">Zero<span>Q</span><small>POWERED BY ELIMUNOVA</small></span></a><p>Say goodbye to admission queues.</p><span>© 2026 ZeroQ · Demo experience</span></div><p className="disclaimer">Demo build. Not affiliated with KNEC or the Ministry of Education. ZeroQ does not determine official placements.</p></footer>

      {modal && <div className="overlay" onClick={() => setModal(null)}><div className="modal" onClick={e => e.stopPropagation()}>
        <button className="close" onClick={() => setModal(null)} aria-label="Close"><X/></button><div className="modalicon"><ModalIcon/></div><div className="eyebrow">ZEROQ LEARNER PORTAL</div>
        <h2>{modal === "apply" ? "Learner registration" : "Track your transition"}</h2>
        <p>{modal === "apply" ? "The learner registration flow is being connected to the live admissions service. This visual preview does not submit learner details." : "Enter your ZeroQ ID in the admissions portal when tracking is enabled. This preview does not look up live learner records."}</p>
        {modal === "track" && <label className="trackfield">ZeroQ ID<input placeholder="e.g. ZQ-2027-XXXXXX" disabled/></label>}
        <button className="primary full" onClick={() => setModal(null)}>Close preview <Check size={17}/></button><small className="modalnote">Preview environment · No learner data is collected here</small>
      </div></div>}
    </main>
  );
}
