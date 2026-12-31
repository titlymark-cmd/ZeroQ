"use client";

import { useMemo, useState, useTransition } from "react";
import { importSchoolContacts, sendSchoolOutreach, sendSingleTestSms } from "../outreach-actions";

type Contact = { id:string; school_name:string; phone:string; category:string; verification_status:string; sms_status:string; opted_out:boolean };
const initialMessage = "Dear {{school_name}},\n\nLong admission queues, crowded offices and piles of paperwork cost schools valuable time and resources.\n\nZeroQ by ElimuNova helps parents submit supplementary admission documents online while schools receive, verify and manage applications through a dedicated dashboard.\n\nJoin our 2027 Founding Schools Pilot and enjoy FREE access for one complete admissions cycle, with no setup or subscription fees.\n\nInterested in a free demonstration? Call 0798180082.\n\nZEROQ | Powered by ElimuNova";
const panel = "rounded-3xl border border-white/[0.09] bg-[#0b1913] shadow-[0_18px_60px_rgba(0,0,0,.18)]";
const field = "w-full rounded-2xl border border-white/10 bg-[#06100b] px-4 py-3 text-sm text-[#f4f7f1] outline-none transition placeholder:text-white/25 focus:border-emerald-300/50 focus:ring-2 focus:ring-emerald-300/10";

export function SchoolOutreachPanel({ initialContacts, totalCount }: { initialContacts: Contact[]; totalCount: number }) {
  const [contacts] = useState(initialContacts);
  const [vcard, setVcard] = useState("");
  const [message, setMessage] = useState(initialMessage);
  const [authorised, setAuthorised] = useState(false);
  const [testPassed, setTestPassed] = useState(false);
  const [testContactId, setTestContactId] = useState("");
  const [notice, setNotice] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [filter, setFilter] = useState("");
  const [busy, startTransition] = useTransition();
  const eligible = contacts.filter(c => !c.opted_out && c.sms_status !== "accepted");
  const accepted = contacts.filter(c => c.sms_status === "accepted").length;
  const optedOut = contacts.filter(c => c.opted_out).length;
  const preview = useMemo(() => {
    const sample = contacts.find(c => !c.opted_out);
    return sample ? message.replace(/{{\\s*school_name\\s*}}/g, sample.school_name) : message.replace(/{{\\s*school_name\\s*}}/g, "[School Name]");
  }, [contacts, message]);
  const visibleContacts = contacts.filter(c => (c.school_name + " " + c.phone + " " + c.category).toLowerCase().includes(filter.toLowerCase()));
  const doImport = () => startTransition(async () => {
    setNotice(""); setErrors([]);
    const result = await importSchoolContacts(vcard);
    setNotice(result.message);
    if (result.ok) { setVcard(""); window.location.reload(); }
  });
  const doSend = () => {
    if (!testPassed) { setNotice("Complete a successful one-recipient test before starting a school campaign."); return; }
    if (!window.confirm("Send this SMS to all " + eligible.length + " eligible contacts? This will use your MobileSasa balance.")) return;
    startTransition(async () => {
      setNotice(""); setErrors([]);
      const result = await sendSchoolOutreach(message, authorised);
      setNotice(result.message);
      setErrors(result.errors ?? []);
      if (result.ok) window.location.reload();
    });
  };

  return <div className="outreach-panel space-y-6">
    <section className="outreach-hero relative overflow-hidden rounded-[2rem] border border-emerald-300/15 bg-[radial-gradient(ellipse_at_top_right,rgba(52,211,153,.16),transparent_42%),linear-gradient(135deg,#10251a,#08130e_65%)] p-6 sm:p-8">
      <div className="pointer-events-none absolute -right-12 -top-16 h-56 w-56 rounded-full border border-emerald-200/10" />
      <div className="relative max-w-2xl">
        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200/20 bg-emerald-200/[0.07] px-3 py-1.5 text-[10px] font-semibold tracking-[.18em] text-emerald-200"><span className="h-1.5 w-1.5 rounded-full bg-emerald-300"/> SCHOOL NETWORK · 2027 PILOT</div>
        <h2 className="mt-5 text-3xl font-semibold tracking-tight text-white sm:text-4xl">Build the ZeroQ school network.</h2>
        <p className="mt-3 max-w-xl text-sm leading-6 text-white/55">A focused workspace to import school contacts, prepare a clear invitation and track outreach without losing sight of who can be contacted.</p>
        <div className="mt-6 flex flex-wrap items-center gap-2 text-xs text-white/45"><span className="rounded-xl border border-white/10 bg-black/20 px-3 py-2">01 · Import</span><span className="text-emerald-300">→</span><span className="rounded-xl border border-white/10 bg-black/20 px-3 py-2">02 · Personalise</span><span className="text-emerald-300">→</span><span className="rounded-xl border border-white/10 bg-black/20 px-3 py-2">03 · Review & send</span></div>
      </div>
    </section>

    <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {[{label:"Total school contacts",value:totalCount,detail:"Saved in your network",icon:"◎"},{label:"Ready to contact",value:eligible.length,detail:"Not opted out or accepted",icon:"↗"},{label:"Provider accepted",value:accepted,detail:"Accepted by SMS provider",icon:"✓"},{label:"Opted out",value:optedOut,detail:"Excluded from campaigns",icon:"—"}].map((item,i)=><div key={item.label} className={panel+" outreach-metric p-4 sm:p-5"}><div className="flex items-center justify-between"><span className="text-xs text-white/45">{item.label}</span><span className="grid h-8 w-8 place-items-center rounded-xl bg-emerald-300/[0.08] text-sm text-emerald-200">{item.icon}</span></div><p className={"mt-4 text-3xl font-semibold tracking-tight "+(i===1?"text-emerald-200":"text-white")}>{item.value.toLocaleString()}</p><p className="mt-1 text-[11px] text-white/35">{item.detail}</p></div>)}
    </section>

    {notice && <div role="status" className="rounded-2xl border border-emerald-300/20 bg-emerald-300/[0.08] px-4 py-3 text-sm text-emerald-100">{notice}</div>}
    {errors.length>0 && <div role="alert" className="rounded-2xl border border-red-300/20 bg-red-300/[0.07] p-4 text-sm text-red-100">{errors.map((e,i)=><p key={i}>{e}</p>)}</div>}

    <div className="grid gap-6 xl:grid-cols-[.88fr_1.12fr]">
      <section className={panel+" outreach-step-card p-5 sm:p-6"}>
        <div className="flex items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-emerald-300/10 text-sm font-semibold text-emerald-200">01</span><div><h3 className="text-lg font-semibold text-white">Import school contacts</h3><p className="mt-1 text-xs leading-5 text-white/40">Bring your address book into ZeroQ. Existing records are not duplicated.</p></div></div>
        <label className="mt-6 block text-xs font-medium text-white/65">Paste vCard contacts</label>
        <textarea value={vcard} onChange={e=>setVcard(e.target.value)} rows={9} placeholder={"BEGIN:VCARD\nVERSION:3.0\nFN:School Name C1 National\nTEL;TYPE=CELL:+2547XXXXXXXX\nEND:VCARD"} className={field+" mt-2 min-h-48 resize-y font-mono text-xs leading-6"}/>
        <div className="mt-3 flex items-center justify-between gap-3"><span className="text-[11px] text-white/35">Supports standard .vcf text</span><span className="text-[11px] text-white/35">{vcard.length.toLocaleString()} chars</span></div>
        <button disabled={busy || !vcard.trim()} onClick={doImport} className="mt-5 w-full rounded-2xl bg-emerald-300 px-4 py-3.5 text-sm font-semibold text-[#06110b] transition hover:bg-emerald-200 disabled:cursor-not-allowed disabled:opacity-40">{busy ? "Importing contacts…" : "Import contacts"} <span>↗</span></button>
      </section>

      <section className={panel+" p-5 sm:p-6"}>
        <div className="flex items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-emerald-300/10 text-sm font-semibold text-emerald-200">02</span><div><h3 className="text-lg font-semibold text-white">Prepare your invitation</h3><p className="mt-1 text-xs leading-5 text-white/40">Write once. ZeroQ inserts each school's name before sending.</p></div></div>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2"><label className="text-xs font-medium text-white/65">Campaign message</label><span className="rounded-full border border-white/10 px-2.5 py-1 text-[10px] text-emerald-200">SMS template</span></div>
        <textarea value={message} onChange={e=>setMessage(e.target.value)} rows={11} maxLength={1000} className={field+" mt-2 resize-y leading-6"}/>
        <div className="mt-2 flex justify-between text-[11px] text-white/35"><span>Token: <code className="text-emerald-200">{"{{school_name}}"}</code></span><span>{message.length}/1,000</span></div>
        <div className="mt-4 rounded-2xl border border-white/[0.08] bg-[#06100b] p-4"><div className="flex items-center justify-between"><span className="text-[10px] font-semibold tracking-[.15em] text-white/35">LIVE PREVIEW</span><span className="text-[10px] text-emerald-200/70">Example recipient</span></div><p className="mt-3 whitespace-pre-wrap text-xs leading-6 text-white/65">{preview}</p></div>
        <p className="mt-3 rounded-xl bg-amber-200/[0.06] px-3 py-2.5 text-[11px] leading-5 text-amber-100/75">SMS length, segmentation and network rates may affect your MobileSasa balance. Provider acceptance is not proof of handset delivery.</p>
        <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.02] p-3 text-xs leading-5 text-white/55"><input type="checkbox" checked={authorised} onChange={e=>setAuthorised(e.target.checked)} className="mt-1 h-4 w-4 accent-emerald-300"/><span>I confirm these are authorised institutional contact numbers, the outreach has a lawful basis, and all opt-outs are excluded. A successful one-recipient test is required before bulk sending.</span></label>
        <div className="mt-5 rounded-2xl border border-emerald-200/15 bg-emerald-200/[0.04] p-4">
          <div className="text-xs font-semibold text-emerald-100">TEST FIRST · ONE RECIPIENT</div>
          <p className="mt-1 text-[11px] leading-5 text-white/45">Send only one SMS to a selected, opted-in school contact. This does not mark the contact as campaign-sent.</p>
          <select aria-label="Choose one test recipient" value={testContactId} onChange={e=>setTestContactId(e.target.value)} className={field+" mt-3"}>
            <option value="">Select a test recipient</option>
            {contacts.filter(c=>!c.opted_out).map(c=><option key={c.id} value={c.id}>{c.school_name} · {c.phone}</option>)}
          </select>
          <button type="button" disabled={busy || !authorised || !testContactId || !message.includes("{{school_name}}")} onClick={()=>{
            const chosen=contacts.find(c=>c.id===testContactId);
            if(!chosen || !window.confirm("Send exactly ONE test SMS to "+chosen.school_name+" ("+chosen.phone+")?")) return;
            startTransition(async()=>{
              setNotice("");setErrors([]);
              const result=await sendSingleTestSms(testContactId,message,authorised);
              setNotice(result.message);
              setTestPassed(result.ok);
            });
          }} className="mt-3 w-full rounded-2xl border border-emerald-200/20 bg-transparent px-4 py-3 text-sm font-semibold text-emerald-100 transition hover:bg-emerald-200/10 disabled:cursor-not-allowed disabled:opacity-35">{busy ? "Sending test SMS…" : "Send one test SMS"}</button>
        </div>
        <button disabled={busy || !authorised || !testPassed || eligible.length===0 || !message.includes("{{school_name}}")} onClick={doSend} className="mt-4 w-full rounded-2xl border border-emerald-200/20 bg-emerald-300 px-4 py-3.5 text-sm font-semibold text-[#06110b] transition hover:bg-emerald-200 disabled:cursor-not-allowed disabled:opacity-35">{busy ? "Sending campaign…" : "Review & send to "+eligible.length+" schools"}</button>
        <p className="mt-2 text-center text-[10px] text-white/30">A final confirmation is required before any SMS is sent.</p>
      </section>
    </div>

    <section className={panel+" outreach-directory overflow-hidden"}>
      <div className="flex flex-col gap-3 border-b border-white/[0.07] p-5 sm:flex-row sm:items-center sm:justify-between sm:px-6"><div><div className="flex items-center gap-2"><span className="grid h-8 w-8 place-items-center rounded-xl bg-white/[0.05] text-xs text-emerald-200">03</span><h3 className="font-semibold text-white">School contact directory</h3></div><p className="mt-1 text-xs text-white/40">Review saved numbers and contact eligibility.</p></div><div className="w-full sm:w-64"><input value={filter} onChange={e=>setFilter(e.target.value)} placeholder="Search school, phone or category…" className={field}/></div></div>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 bg-white/[0.025] px-5 py-3 text-[10px] font-semibold uppercase tracking-[.13em] text-white/30 sm:grid-cols-[minmax(0,1fr)_minmax(130px,.7fr)_auto]"><span>Institution</span><span className="hidden sm:block">Phone</span><span>Status</span></div>
      <div className="max-h-[28rem] overflow-auto">{visibleContacts.length===0 ? <p className="p-8 text-center text-sm text-white/35">{contacts.length===0?"No contacts imported yet. Import a vCard to build your directory.":"No schools match your search."}</p> : visibleContacts.map(c=><div key={c.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-t border-white/[0.05] px-5 py-3.5 sm:grid-cols-[minmax(0,1fr)_minmax(130px,.7fr)_auto]"><div className="min-w-0"><p className="truncate text-sm font-medium text-white/85">{c.school_name}</p><p className="mt-0.5 text-[10px] text-white/35">{c.category || "School"}</p></div><span className="hidden text-xs tabular-nums text-white/45 sm:block">{c.phone}</span><span className={"whitespace-nowrap rounded-full px-2.5 py-1 text-[10px] font-medium "+(c.opted_out?"bg-white/[0.06] text-white/35":c.sms_status==="accepted"?"bg-emerald-300/10 text-emerald-200":"bg-amber-200/10 text-amber-100")}>{c.opted_out?"Opted out":c.sms_status==="accepted"?"Provider accepted":c.sms_status.replaceAll("_"," ") || "Not contacted"}</span></div>)}</div>
      <div className="border-t border-white/[0.07] px-5 py-3 text-[10px] text-white/30 sm:px-6">Showing {visibleContacts.length} of {contacts.length} loaded contacts · {totalCount.toLocaleString()} total saved</div>
    </section>
  </div>;
}
