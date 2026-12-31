"use client";

import { useMemo, useState, useTransition } from "react";
import { importSchoolContacts, sendSchoolOutreach, sendSingleTestSms } from "./outreach-actions";

type Contact = { id:string; school_name:string; phone:string; category:string; verification_status:string; sms_status:string; opted_out:boolean };
const initialMessage = "Hello {{school_name}}, ZeroQ is now available for your school. Get started today and manage attendance, fees & reports in one place.";

export function SchoolOutreachPanel({ initialContacts, totalCount }: { initialContacts: Contact[]; totalCount: number }) {
  const [contacts] = useState(initialContacts);
  const [vcard,setVcard]=useState("");
  const [message,setMessage]=useState(initialMessage);
  const [authorised,setAuthorised]=useState(false);
  const [testPassed,setTestPassed]=useState(false);
  const [testContactId,setTestContactId]=useState("");
  const [notice,setNotice]=useState("");
  const [errors,setErrors]=useState<string[]>([]);
  const [filter,setFilter]=useState("");
  const [tab,setTab]=useState<"import"|"message"|"send">("message");
  const [busy,startTransition]=useTransition();
  const eligible=contacts.filter(c=>!c.opted_out && c.sms_status!=="accepted");
  const accepted=contacts.filter(c=>c.sms_status==="accepted").length;
  const preview=useMemo(()=>{const sample=contacts.find(c=>!c.opted_out);return sample?message.replace(/{{\s*school_name\s*}}/g,sample.school_name):message.replace(/{{\s*school_name\s*}}/g,"[School Name]")},[contacts,message]);
  const visible=contacts.filter(c=>(c.school_name+" "+c.phone+" "+c.category).toLowerCase().includes(filter.toLowerCase()));
  const doImport=()=>startTransition(async()=>{setNotice("");setErrors([]);const r=await importSchoolContacts(vcard);setNotice(r.message);if(r.ok){setVcard("");window.location.reload()}});
  const doSend=()=>{if(!testPassed){setNotice("Complete a successful one-recipient test before starting a campaign.");setTab("send");return}if(!window.confirm("Send this SMS to all "+eligible.length+" eligible contacts? This will use your MobileSasa balance."))return;startTransition(async()=>{setNotice("");setErrors([]);const r=await sendSchoolOutreach(message,authorised);setNotice(r.message);setErrors(r.errors??[]);if(r.ok)window.location.reload()})};
  return <div className="zq-outreach">
    <header className="zq-outreach-head"><div className="zq-brand"><div className="zq-mark">Z</div><div><strong>Zero<span>Q</span></strong><small>Outreach</small></div></div><div className="zq-avatar">A</div></header>
    <section className="zq-stats">
      <div><span className="zq-stat-icon">♟</span><strong>{totalCount.toLocaleString()}</strong><small>Contacts</small></div>
      <div><span className="zq-stat-icon">✓</span><strong>{eligible.length.toLocaleString()}</strong><small>Ready</small></div>
      <div><span className="zq-stat-icon">➤</span><strong>{accepted.toLocaleString()}</strong><small>Sent</small></div>
    </section>
    <nav className="zq-work-tabs" aria-label="Outreach workflow">
      <button className={tab==="import"?"active":""} onClick={()=>setTab("import")}>⇧ <span>Import</span></button>
      <button className={tab==="message"?"active":""} onClick={()=>setTab("message")}>▤ <span>Message</span></button>
      <button className={tab==="send"?"active":""} onClick={()=>setTab("send")}>➤ <span>Send</span></button>
    </nav>
    {notice&&<div role="status" className="zq-notice">{notice}</div>}
    {errors.length>0&&<div role="alert" className="zq-error">{errors.map((e,i)=><p key={i}>{e}</p>)}</div>}
    {tab==="import"&&<section className="zq-compose"><div className="zq-section-title"><span>⇧</span><div><b>Import school contacts</b><small>Paste vCard contacts. Existing records won't be duplicated.</small></div></div><textarea value={vcard} onChange={e=>setVcard(e.target.value)} rows={9} placeholder={"BEGIN:VCARD\nVERSION:3.0\nFN:School Name C1 National\nTEL;TYPE=CELL:+2547XXXXXXXX\nEND:VCARD"}/><div className="zq-inline-meta"><span>Supports standard .vcf text</span><span>{vcard.length.toLocaleString()} chars</span></div><button className="zq-primary" disabled={busy||!vcard.trim()} onClick={doImport}>{busy?"Importing…":"Import contacts ↗"}</button></section>}
    {tab==="message"&&<section className="zq-compose"><div className="zq-compose-top"><div className="zq-section-title"><span>▤</span><div><b>Message <i>● Preview</i></b></div></div><div className="zq-counter">{message.length}/1000</div></div><div className="zq-progress"><span style={{width:Math.min(100,message.length/10)+"%"}}/></div><div className="zq-bubble">{preview}</div><div className="zq-inline-meta"><span className="zq-token">{} {"{{school_name}}"}</span><span>{message.length}/1000</span></div><textarea aria-label="SMS template" value={message} onChange={e=>setMessage(e.target.value)} maxLength={1000} rows={5}/><div className="zq-inline-meta"><span>Personalisation token: <b>{"{{school_name}}"}</b></span><span>{message.length}/1000</span></div><button className="zq-primary" onClick={()=>setTab("send")}>Continue to send <span>›</span></button></section>}
    {tab==="send"&&<section className="zq-compose"><div className="zq-section-title"><span>➤</span><div><b>Test & send invitations</b><small>Send one test first. Bulk sending stays locked until the test succeeds.</small></div></div><label className="zq-label">Test recipient</label><select value={testContactId} onChange={e=>setTestContactId(e.target.value)}><option value="">Select one opted-in school</option>{contacts.filter(c=>!c.opted_out).map(c=><option key={c.id} value={c.id}>{c.school_name} · {c.phone}</option>)}</select><label className="zq-confirm"><input type="checkbox" checked={authorised} onChange={e=>setAuthorised(e.target.checked)}/> I confirm these are authorised institutional contacts, outreach has a lawful basis, and opt-outs are excluded.</label><button className="zq-secondary" disabled={busy||!authorised||!testContactId||!message.includes("{{school_name}}")} onClick={()=>{const chosen=contacts.find(c=>c.id===testContactId);if(!chosen||!window.confirm("Send exactly ONE test SMS to "+chosen.school_name+" ("+chosen.phone+")?"))return;startTransition(async()=>{setNotice("");const r=await sendSingleTestSms(testContactId,message,authorised);setNotice(r.message);setTestPassed(r.ok)})}}>{busy?"Sending test…":"⚗ Test SMS"}</button>{testPassed&&<p className="zq-success">✓ Test accepted. Bulk sending unlocked.</p>}<button className="zq-primary" disabled={busy||!authorised||!testPassed||eligible.length===0||!message.includes("{{school_name}}")} onClick={doSend}>{busy?"Sending…":"➤ Send to "+eligible.length+" schools"}</button><small className="zq-disclaimer">Provider acceptance is not proof of handset delivery. SMS length and network rates may affect your MobileSasa balance.</small></section>}
    <section className="zq-school-list"><div className="zq-list-head"><div><b>Schools</b><span>{contacts.length}</span></div><small>Not sent <i/></small></div><div className="zq-search"><span>⌕</span><input value={filter} onChange={e=>setFilter(e.target.value)} placeholder="Search school or phone"/></div><div className="zq-contacts">{visible.length===0?<p className="zq-empty">No matching schools.</p>:visible.map(c=><div className="zq-contact" key={c.id}><div className="zq-initials">{c.school_name.split(/\s+/).slice(0,2).map(x=>x[0]).join("").toUpperCase()}</div><div className="zq-contact-name"><b>{c.school_name}</b><small><span>{c.category||"School"}</span>　☎ {c.phone}</small></div><div className={"zq-status "+(c.opted_out?"muted":c.sms_status==="accepted"?"sent":"pending")}><i/>{c.opted_out?"Opted out":c.sms_status==="accepted"?"Sent":"Not sent"}</div><span className="zq-chevron">›</span></div>)}</div><p className="zq-list-foot">Showing {visible.length} of {contacts.length} loaded · {totalCount} total contacts</p></section>
  </div>;
}
