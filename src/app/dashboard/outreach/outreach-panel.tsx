"use client";

import { useMemo, useState, useTransition } from "react";
import { AlertTriangle, CheckCircle2, Filter, Search, Send, Upload, Users, XCircle } from "lucide-react";
import { importSchoolContacts, sendSchoolOutreach } from "../outreach-actions";

type Contact = { id:string; school_name:string; phone:string; category:string; verification_status:string; sms_status:string; opted_out:boolean; last_sms_at?:string|null; last_sms_error?:string|null };
type Metrics = { total:number; eligible:number; accepted:number; failed:number; optedOut:number };
const initialMessage = "Dear {{school_name}},\n\nRose Seko Foundation is introducing ZeroQ, a digital admissions platform designed to make school onboarding and learner document submission simpler. Schools can review applications, verify documents and prepare admissions before learners arrive.\n\nYour school has been selected for the founding schools onboarding programme. We would welcome the opportunity to demonstrate the platform and discuss participation.\n\nPlease call 0798180082 for a short briefing.\n\nZEROQ | Powered by ElimuNova";

export function SchoolOutreachPanel({ initialContacts, totalCount, metrics }: { initialContacts: Contact[]; totalCount: number; metrics: Metrics }) {
  const [contacts, setContacts] = useState(initialContacts);
  const [vcard, setVcard] = useState("");
  const [message, setMessage] = useState(initialMessage);
  const [authorised, setAuthorised] = useState(false);
  const [notice, setNotice] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [status, setStatus] = useState("all");
  const [busy, startTransition] = useTransition();
  const eligible = contacts.filter(c => !c.opted_out && c.sms_status !== "accepted");
  const filteredContacts = useMemo(() => contacts.filter(c => {
    const matchesQuery = !query.trim() || `${c.school_name} ${c.phone} ${c.category}`.toLowerCase().includes(query.trim().toLowerCase());
    const matchesCategory = category === "all" || c.category === category;
    const matchesStatus = status === "all" || (status === "eligible" ? !c.opted_out && c.sms_status !== "accepted" : status === "opted_out" ? c.opted_out : c.sms_status === status);
    return matchesQuery && matchesCategory && matchesStatus;
  }), [contacts, query, category, status]);
  const preview = useMemo(() => {
    const sample = contacts.find(c => !c.opted_out);
    return sample ? message.replace(/{{\s*school_name\s*}}/g, sample.school_name) : message.replace(/{{\s*school_name\s*}}/g, "[School Name]");
  }, [contacts, message]);
  const doImport = () => startTransition(async () => {
    setNotice(""); setErrors([]);
    const result = await importSchoolContacts(vcard);
    setNotice(result.message);
    if (result.ok) { setVcard(""); window.location.reload(); }
  });
  const doSend = () => {
    if (!window.confirm(`Send the next batch (up to 300 contacts) from ${metrics.eligible} eligible contacts? This uses your MobileSasa balance.`)) return;
    startTransition(async () => {
      setNotice(""); setErrors([]);
      const result = await sendSchoolOutreach(message, authorised);
      setNotice(result.message);
      setErrors(result.errors ?? []);
      if (result.ok) window.location.reload();
    });
  };
  return <div className="outreach-workspace">
    <section className="outreach-metrics">
      <article className="outreach-metric"><span className="outreach-metric-icon"><Users size={17}/></span><small>Saved contacts</small><b>{totalCount}</b><span>Imported schools</span></article>
      <article className="outreach-metric is-lime"><span className="outreach-metric-icon"><Send size={17}/></span><small>Eligible to contact</small><b>{metrics.eligible}</b><span>Excludes opted-out and accepted</span></article>
      <article className="outreach-metric is-good"><span className="outreach-metric-icon"><CheckCircle2 size={17}/></span><small>Provider accepted</small><b>{metrics.accepted}</b><span>Not a delivery receipt</span></article>
      <article className="outreach-metric is-warning"><span className="outreach-metric-icon"><XCircle size={17}/></span><small>Failed / opted out</small><b>{metrics.failed + metrics.optedOut}</b><span>{metrics.failed} failed · {metrics.optedOut} opted out</span></article>
    </section>
    {notice && <p role="status" className="outreach-notice">{notice}</p>}
    {errors.length>0 && <div role="alert" className="outreach-errors"><b>Some contacts need attention</b>{errors.map((e,i)=><p key={i}>{e}</p>)}</div>}
    <div className="outreach-main-grid">
      <section className="outreach-panel">
        <div className="outreach-section-heading"><div><p className="outreach-kicker">01 · IMPORT</p><h2>Build your contact list</h2></div><span className="outreach-step-icon"><Upload size={18}/></span></div>
        <p className="outreach-help">Import school contacts using vCard format. Existing school and phone combinations are skipped to prevent duplicates.</p>
        <textarea value={vcard} onChange={e=>setVcard(e.target.value)} rows={7} placeholder={"BEGIN:VCARD\nVERSION:3.0\nFN:School Name C1 National\nTEL;TYPE=CELL:+2547XXXXXXXX\nEND:VCARD"} className="outreach-textarea outreach-mono"/>
        <div className="outreach-form-footer"><span>{vcard.length.toLocaleString("en-KE")} characters · 250 KB max</span><button disabled={busy || !vcard.trim()} onClick={doImport} className="outreach-button secondary">{busy ? "Importing…" : "Import contacts"}</button></div>
      </section>
      <section className="outreach-panel outreach-compose">
        <div className="outreach-section-heading"><div><p className="outreach-kicker">02 · CAMPAIGN</p><h2>Compose school message</h2></div><span className="outreach-step-icon"><Send size={18}/></span></div>
        <p className="outreach-help">Personalise each message with <code>{"{{school_name}}"}</code>. Keep it concise and identify the organisation clearly.</p>
        <textarea value={message} onChange={e=>setMessage(e.target.value)} rows={8} maxLength={1000} className="outreach-textarea"/>
        <div className="outreach-form-footer"><span>{message.length}/1,000 characters</span><span>{Math.max(1,Math.ceil(message.length/160))} SMS segment(s) approx.</span></div>
        <div className="outreach-preview"><small>LIVE PERSONALISATION PREVIEW</small><p>{preview}</p></div>
        <div className="outreach-cost-warning"><AlertTriangle size={15}/><span>Long messages may use multiple SMS segments and increase MobileSasa charges. Check your balance before sending.</span></div>
        <label className="outreach-consent"><input type="checkbox" checked={authorised} onChange={e=>setAuthorised(e.target.checked)}/><span>I confirm these are authorised institutional contacts, outreach has a lawful basis, and opt-outs are excluded.</span></label>
        <button disabled={busy || !authorised || metrics.eligible===0 || !message.includes("{{school_name}}")} onClick={doSend} className="outreach-button primary">{busy ? "Sending campaign…" : `Send next batch · up to 300 of ${metrics.eligible}`} <Send size={15}/></button>
        <p className="outreach-fineprint">Sending requires this authorisation and a second confirmation. A provider acceptance is not proof of handset delivery.</p>
      </section>
    </div>
    <section className="outreach-panel outreach-contacts">
      <div className="outreach-section-heading"><div><p className="outreach-kicker">03 · PIPELINE</p><h2>School contact pipeline</h2><p className="outreach-help">Showing up to 500 recently imported contacts. Search and filter the loaded list.</p></div><span className="outreach-loaded-count">{contacts.length} loaded</span></div>
      <div className="outreach-filters">
        <label className="outreach-search"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search school, phone or category"/></label>
        <label className="outreach-select"><Filter size={14}/><select value={category} onChange={e=>setCategory(e.target.value)}><option value="all">All categories</option><option value="C1 National">C1 National</option><option value="C2 Extra County">C2 Extra County</option><option value="Unclassified">Unclassified</option></select></label>
        <label className="outreach-select"><select value={status} onChange={e=>setStatus(e.target.value)}><option value="all">All statuses</option><option value="eligible">Eligible</option><option value="accepted">Provider accepted</option><option value="failed">Failed</option><option value="opted_out">Opted out</option></select></label>
      </div>
      <div className="outreach-contact-list">
        {filteredContacts.length===0 ? <div className="outreach-empty">No contacts match these filters.</div> : filteredContacts.map(c=><article key={c.id} className="outreach-contact-row">
          <span className="outreach-school-avatar">{c.school_name.split(/\s+/).slice(0,2).map(p=>p[0]).join("").toUpperCase()}</span>
          <span className="outreach-contact-name"><b>{c.school_name}</b><small>{c.phone} · {c.category}</small>{c.last_sms_error && <small className="outreach-error-note">Last error: {c.last_sms_error}</small>}</span>
          <span className={`outreach-status ${c.opted_out ? "is-opted" : c.sms_status==="accepted" ? "is-accepted" : c.sms_status==="failed" ? "is-failed" : "is-ready"}`}>{c.opted_out ? "Opted out" : (c.sms_status || "pending").replaceAll("_"," ")}</span>
        </article>)}
      </div>
      <p className="outreach-fineprint">Full database totals are shown above; the contact table is capped at 500 rows for performance. Provider status is a transport response, not confirmed delivery.</p>
    </section>
  </div>;
}
