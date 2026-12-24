"use client";

import { useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, LoaderCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type School = { id: string; name: string; county: string | null; onboarding_status: string; is_active: boolean };

const counties = ["Baringo","Bomet","Bungoma","Busia","Elgeyo-Marakwet","Embu","Garissa","Homa Bay","Isiolo","Kajiado","Kakamega","Kericho","Kiambu","Kilifi","Kirinyaga","Kisii","Kisumu","Kitui","Kwale","Laikipia","Lamu","Machakos","Makueni","Mandera","Marsabit","Meru","Migori","Mombasa","Murang'a","Nairobi","Nakuru","Nandi","Narok","Nyamira","Nyandarua","Nyeri","Samburu","Siaya","Taita-Taveta","Tana River","Tharaka-Nithi","Trans Nzoia","Turkana","Uasin Gishu","Vihiga","Wajir","West Pokot"];

export function PublicRegistrationForm() {
  const [schools, setSchools] = useState<School[]>([]);
  const [loadingSchools, setLoadingSchools] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [zeroqId, setZeroqId] = useState("");
  const [error, setError] = useState("");
  const [form, setForm] = useState({ learner_full_name:"", date_of_birth:"", kjsea_reference:"", junior_school:"", county:"", guardian_name:"", guardian_relationship:"Parent", guardian_phone:"", selected_school_id:"", boarding_preference:"Either", career_interests:"", guardian_consent:false });
  useEffect(() => {
    const supabase = createClient();
    supabase.from("schools").select("id,name,county,onboarding_status,is_active").eq("is_active",true).order("name")
      .then(({data}) => { setSchools((data ?? []) as School[]); setLoadingSchools(false); });
  }, []);
  const change = (key: string, value: string | boolean) => setForm(current => ({...current,[key]:value}));
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(""); setMessage("");
    const supabase = createClient();
    const { data: issuedId, error: insertError } = await supabase.rpc("zeroq_register_learner", {
      p_full_name: form.learner_full_name,
      p_date_of_birth: form.date_of_birth,
      p_kjsea_reference: form.kjsea_reference,
      p_junior_school: form.junior_school,
      p_county: form.county,
      p_guardian_name: form.guardian_name,
      p_guardian_relationship: form.guardian_relationship,
      p_guardian_phone: form.guardian_phone,
      p_selected_school_id: form.selected_school_id,
      p_boarding_preference: form.boarding_preference,
      p_career_interests: form.career_interests.trim() || null,
      p_guardian_consent: form.guardian_consent,
    });
    setSaving(false);
    if (insertError || typeof issuedId !== "string") { setError(insertError?.message || "We couldn't save this registration. Please check the details and try again."); return; }
    setZeroqId(issuedId);
    setMessage("Registration received. Your selected school will review the learner details.");
    setForm({ learner_full_name:"", date_of_birth:"", kjsea_reference:"", junior_school:"", county:"", guardian_name:"", guardian_relationship:"Parent", guardian_phone:"", selected_school_id:"", boarding_preference:"Either", career_interests:"", guardian_consent:false });
  }
  return <section className="public-register-layout">
    <div className="public-register-intro"><span className="eyebrow">LEARNER REGISTRATION</span><h2>Create a learner <em>passport.</em></h2><p>Enter the learner’s details. The selected school will review the information.</p><div className="register-note"><CheckCircle2 size={19}/><span>No parent email account is required at this stage.</span></div></div>
    <form className="public-register-card" onSubmit={submit}>
      <div className="form-section-heading"><span>01</span><b>Learner details</b></div>
      <label>Full name as registered<input required minLength={3} maxLength={160} value={form.learner_full_name} onChange={e=>change("learner_full_name",e.target.value)} placeholder="Learner's full name"/></label>
      <div className="public-form-grid"><label>Date of birth<input required type="date" max={new Date().toISOString().slice(0,10)} value={form.date_of_birth} onChange={e=>change("date_of_birth",e.target.value)}/></label><label>KJSEA assessment reference<input required minLength={3} maxLength={100} value={form.kjsea_reference} onChange={e=>change("kjsea_reference",e.target.value)} placeholder="Assessment number"/></label></div>
      <div className="public-form-grid"><label>Current junior school<input required maxLength={160} value={form.junior_school} onChange={e=>change("junior_school",e.target.value)} placeholder="Junior school name"/></label><label>County<select required value={form.county} onChange={e=>change("county",e.target.value)}><option value="">Select county</option>{counties.map(c=><option key={c}>{c}</option>)}</select></label></div>
      <div className="form-section-heading"><span>02</span><b>Parent / guardian</b></div>
      <label>Guardian full name<input required minLength={3} maxLength={160} value={form.guardian_name} onChange={e=>change("guardian_name",e.target.value)} placeholder="Parent or guardian"/></label>
      <div className="public-form-grid"><label>Relationship<select value={form.guardian_relationship} onChange={e=>change("guardian_relationship",e.target.value)}><option>Parent</option><option>Guardian</option><option>Other</option></select></label><label>Mobile number<input required type="tel" pattern="(\\+254|0)[0-9]{9}" value={form.guardian_phone} onChange={e=>change("guardian_phone",e.target.value)} placeholder="0712345678"/></label></div>
      <div className="form-section-heading"><span>03</span><b>School preference</b></div>
      <label>First-choice senior school<select required value={form.selected_school_id} onChange={e=>change("selected_school_id",e.target.value)}><option value="">Choose a school (optional)</option>{schools.map(s=><option key={s.id} value={s.id}>{s.name}{s.county ? " · "+s.county : ""}</option>)}</select></label>
      {loadingSchools && <p className="form-hint">Loading schools…</p>}
      <div className="public-form-grid"><label>Boarding preference<select value={form.boarding_preference} onChange={e=>change("boarding_preference",e.target.value)}><option>Either</option><option>Boarding</option><option>Day</option></select></label><label>Career pathway interest<select value={form.career_interests} onChange={e=>change("career_interests",e.target.value)}><option value="">Not selected</option><option>STEM</option><option>Social Sciences</option><option>Arts and Sports Science</option></select></label></div>
      <label className="public-consent"><input type="checkbox" required checked={form.guardian_consent} onChange={e=>change("guardian_consent",e.target.checked)}/><span>I confirm I am the parent or authorised guardian and consent to this registration.</span></label>
      {error && <p className="public-form-error" role="alert">{error}</p>}
      {message && <div className="public-form-success" role="status"><b>{message}</b>{zeroqId && <strong className="issued-zeroq-id">{zeroqId}</strong>}<span>Keep this ID and your KJSEA reference to track progress.</span></div>}
      <button className="button-primary full-button" disabled={saving}>{saving ? <><LoaderCircle className="spin" size={18}/> Saving…</> : <>Submit learner details <ArrowRight size={18}/></>}</button>
      <p className="form-hint">Your details remain pending until reviewed by the school.</p>
    </form>
  </section>;
}
