"use client";

import { ArrowRight, GraduationCap, ShieldCheck } from "lucide-react";

function BrandMark() {
  return <span className="brandmark" aria-hidden="true"><svg viewBox="0 0 64 64" focusable="false"><defs><linearGradient id="zeroq-metal" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f4fff8"/><stop offset=".48" stopColor="#a9c8b5"/><stop offset="1" stopColor="#39d353"/></linearGradient></defs><path d="M32 12 54 24 32 36 10 24 32 12Z" fill="#101b15" stroke="#e7f5eb" strokeWidth="2"/><path d="M17 27v9c9 7 21 7 30 0v-9" fill="none" stroke="#39d353" strokeWidth="2"/><circle cx="31" cy="37" r="17" fill="none" stroke="url(#zeroq-metal)" strokeWidth="5"/><path d="M42 49 54 58" stroke="#39d353" strokeWidth="6" strokeLinecap="round"/><path d="M8 43c8-15 31-27 49-16" fill="none" stroke="#39d353" strokeWidth="2.5" strokeLinecap="round"/><path d="M53 21l5 5-7 1" fill="none" stroke="#b8ffd0" strokeWidth="2"/><path d="M54 24v9" stroke="#d9a441" strokeWidth="2" strokeLinecap="round"/></svg></span>;
}

export default function Home() {
  return <main className="home-page">
    <nav className="nav wrap">
      <a className="brand" href="/" aria-label="ZeroQ home"><BrandMark/><span className="brandword">Zero<span>Q</span><small>POWERED BY ELIMUNOVA</small></span></a>
      <div className="navlinks home-tabs">
        <a className="active" href="/">Home</a>
        <a href="/track">Track</a>
        <a href="/register">Register</a>
      </div>
      <a className="nav-login-link" href="/login">Parent login <ArrowRight size={15}/></a>
    </nav>
    <section className="hero home-hero">
      <div className="hero-glow glow-a"/><div className="hero-glow glow-b"/>
      <div className="wrap hero-inner">
        <div className="hero-copy">
          <div className="eyebrow"><span className="pulse"/> KENYA · 2027 ADMISSIONS</div>
          <h1>Your next chapter.<br/><em>Without the queues.</em></h1>
          <p className="lead">Register once. Follow every step. Report with confidence.</p>
          <div className="hero-actions">
            <a className="primary" href="/register">Register a learner <ArrowRight size={17}/></a>
            <a className="textbtn" href="/track">Track admission <ArrowRight size={16}/></a>
          </div>
          <div className="home-trust"><ShieldCheck size={16}/> A simpler admissions journey for learners and parents.</div>
        </div>
        <div className="hero-photo-caption"><span className="pulse"/> A clearer way from registration to reporting day</div>
      </div>
    </section>
    <footer className="home-footer"><span>ZeroQ · Powered by ElimuNova</span><span>Admissions, made clearer.</span></footer>
  </main>;
}
