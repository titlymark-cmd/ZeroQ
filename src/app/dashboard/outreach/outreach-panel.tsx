"use client";

import { useMemo, useState, useTransition } from "react";
import { importSchoolContacts, sendSchoolOutreach } from "./outreach-actions";

type Contact = { id:string; school_name:string; phone:string; category:string; verification_status:string; sms_status:string; opted_out:boolean };
const initialMessage = "Dear {{school_name}},\n\nLong admission queues, crowded offices and piles of paperwork cost schools valuable time and resources.\n\nZeroQ by ElimuNova helps parents submit supplementary admission documents online while schools receive, verify and manage applications through a dedicated dashboard.\n\nJoin our 2027 Founding Schools Pilot and enjoy FREE access for one complete admissions cycle, with no setup or subscription fees.\n\nInterested in a free demonstration? Call 0798180082.\n\nZEROQ | Powered by ElimuNova";

export function SchoolOutreachPanel({ initialContacts, totalCount }: { initialContacts: Contact[]; totalCount: number }) {
  const [contacts, setContacts] = useState(initialContacts);
  const [count, setCount] = useState(totalCount);
  const [vcard, setVcard] = useState("");
  const [message, setMessage] = useState(initialMessage);
  const [authorised, setAuthorised] = useState(false);
  const [notice, setNotice] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, startTransition] = useTransition();
  const eligible = contacts.filter(c => !c.opted_out && c.sms_status !== "accepted");
  const preview = useMemo(() => {
    const sample = contacts.find(c => !c.opted_out);
    return sample ? message.replace(/{{\\s*school_name\\s*}}/g, sample.school_name) : message.replace(/{{\\s*school_name\\s*}}/g, "[School Name]");
  }, [contacts, message]);
  const doImport = () => startTransition(async () => {
    setNotice(""); setErrors([]);
    const result = await importSchoolContacts(vcard);
    setNotice(result.message);
    if (result.ok) { setVcard(""); window.location.reload(); }
  });
  const doSend = () => {
    if (!window.confirm(`Send this SMS to all ${eligible.length} eligible contacts? This will use your MobileSasa balance.`)) return;
    startTransition(async () => {
      setNotice(""); setErrors([]);
      const result = await sendSchoolOutreach(message, authorised);
      setNotice(result.message);
      setErrors(result.errors ?? []);
      if (result.ok) window.location.reload();
    });
  };
  return <>
    <section className="grid gap-4 sm:grid-cols-3">
      <div className="rounded-2xl border border-white/10 bg-white/[0.035] p-5"><p className="text-xs text-white/45">Saved contacts</p><p className="mt-2 text-3xl font-semibold">{count}</p></div>
      <div className="rounded-2xl border border-white/10 bg-white/[0.035] p-5"><p className="text-xs text-white/45">Eligible to message</p><p className="mt-2 text-3xl font-semibold text-emerald-200">{eligible.length}</p></div>
      <div className="rounded-2xl border border-white/10 bg-white/[0.035] p-5"><p className="text-xs text-white/45">Already accepted by provider</p><p className="mt-2 text-3xl font-semibold">{contacts.filter(c=>c.sms_status==="accepted").length}</p></div>
    </section>
    {notice && <p role="status" className="mt-4 rounded-xl border border-emerald-300/20 bg-emerald-300/10 p-3 text-sm text-emerald-100">{notice}</p>}
    {errors.length>0 && <div className="mt-3 rounded-xl border border-red-300/20 bg-red-300/10 p-3 text-xs text-red-100">{errors.map((e,i)=><p key={i}>{e}</p>)}</div>}
    <section className="mt-5 rounded-2xl border border-white/10 bg-white/[0.035] p-5">
      <h2 className="text-lg font-semibold">1. Import your school contacts</h2>
      <p className="mt-1 text-sm text-white/50">Paste the vCard list you shared in chat. This is a one-time import; existing contacts won't be duplicated.</p>
      <textarea value={vcard} onChange={e=>setVcard(e.target.value)} rows={7} placeholder={"BEGIN:VCARD\nVERSION:3.0\nFN:School Name C1 National\nTEL;TYPE=CELL:+2547XXXXXXXX\nEND:VCARD"} className="mt-4 w-full rounded-xl border border-white/10 bg-black/30 p-3 font-mono text-xs text-white outline-none focus:border-emerald-300"/>
      <button disabled={busy || !vcard.trim()} onClick={doImport} className="mt-3 rounded-lg bg-emerald-300 px-4 py-3 text-sm font-semibold text-[#07100d] disabled:opacity-50">{busy ? "Working…" : "Import contacts"}</button>
    </section>
    <section className="mt-5 rounded-2xl border border-emerald-300/20 bg-emerald-300/[0.035] p-5">
      <h2 className="text-lg font-semibold">2. Write your SMS</h2>
      <p className="mt-1 text-sm text-white/50">Use <code className="text-emerald-200">{"{{school_name}}"}</code> wherever the school name should appear.</p>
      <textarea value={message} onChange={e=>setMessage(e.target.value)} rows={11} maxLength={1000} className="mt-4 w-full rounded-xl border border-white/10 bg-black/30 p-3 text-sm leading-6 text-white outline-none focus:border-emerald-300"/>
      <div className="mt-2 flex justify-between text-xs text-white/40"><span>Personalised preview</span><span>{message.length}/1,000 characters</span></div>
      <div className="mt-2 whitespace-pre-wrap rounded-xl border border-white/10 bg-black/20 p-4 text-sm leading-6 text-white/75">{preview}</div>
      <p className="mt-3 text-xs text-amber-200">SMS length and network segmentation can affect your MobileSasa charges. Check your balance and message cost before sending.</p>
      <label className="mt-4 flex items-start gap-3 text-sm text-white/70"><input type="checkbox" checked={authorised} onChange={e=>setAuthorised(e.target.checked)} className="mt-1 accent-emerald-300"/><span>I confirm these are authorised institutional contact numbers, the outreach has a lawful basis, and any opt-outs have been excluded.</span></label>
      <button disabled={busy || !authorised || eligible.length===0 || !message.includes("{{school_name}}")} onClick={doSend} className="mt-4 w-full rounded-lg bg-emerald-300 px-4 py-3 text-sm font-semibold text-[#07100d] disabled:cursor-not-allowed disabled:opacity-40">{busy ? "Sending…" : `Send to ${eligible.length} eligible schools`}</button>
      <p className="mt-2 text-xs text-white/40">Sending is a separate action and requires the confirmation above plus a second confirmation. Provider acceptance is not a delivery receipt.</p>
    </section>
    <section className="mt-5 rounded-2xl border border-white/10 bg-white/[0.035] p-5"><h2 className="text-lg font-semibold">3. Contact list</h2><div className="mt-3 max-h-80 overflow-auto">{contacts.length===0 ? <p className="text-sm text-white/45">No contacts imported yet.</p> : contacts.map(c=><div key={c.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-white/5 py-2 text-sm"><span>{c.school_name}<small className="ml-2 text-xs text-white/35">{c.category}</small></span><span className="text-xs text-white/45">{c.phone} · {c.sms_status.replaceAll("_"," ")}</span></div>)}</div></section>
  </>;
}
