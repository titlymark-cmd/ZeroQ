"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2, LoaderCircle, ShieldCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { SearchableSchoolSelect } from "@/components/searchable-school-select";

type School = { id: string; name: string; county: string | null; onboarding_status: string; is_active: boolean };

const counties = ["Baringo","Bomet","Bungoma","Busia","Elgeyo-Marakwet","Embu","Garissa","Homa Bay","Isiolo","Kajiado","Kakamega","Kericho","Kiambu","Kilifi","Kirinyaga","Kisii","Kisumu","Kitui","Kwale","Laikipia","Lamu","Machakos","Makueni","Mandera","Marsabit","Meru","Migori","Mombasa","Murang'a","Nairobi","Nakuru","Nandi","Narok","Nyamira","Nyandarua","Nyeri","Samburu","Siaya","Taita-Taveta","Tana River","Tharaka-Nithi","Trans Nzoia","Turkana","Uasin Gishu","Vihiga","Wajir","West Pokot"];

const CONSENT_VERSION = "2026-12-24-v1";
const DECLARATION = "I confirm that I am this learner's parent or authorised guardian, that the information provided is accurate to the best of my knowledge, and I consent to the selected school processing this admission.";

function toE164(value: string) {
  const digits = value.replace(/\D/g, "");
  return digits.startsWith("0") ? "+254" + digits.slice(1) : "+" + digits;
}

export function PublicRegistrationForm() {
  const [schools, setSchools] = useState<School[]>([]);
  const [loadingSchools, setLoadingSchools] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sendingCode, setSendingCode] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [guardianMode, setGuardianMode] = useState<"available" | "later">("available");
  const [message, setMessage] = useState("");
  const [zeroqId, setZeroqId] = useState("");
  const [intakeId, setIntakeId] = useState("");
  const [guardianPhoneE164, setGuardianPhoneE164] = useState("");
  const [otp, setOtp] = useState("");
  const [signatureName, setSignatureName] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [guardianVerified, setGuardianVerified] = useState(false);
  const [declarationAccepted, setDeclarationAccepted] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  const [form, setForm] = useState({ learner_full_name:"", date_of_birth:"", kjsea_reference:"", junior_school:"", county:"", guardian_name:"", guardian_relationship:"Parent", guardian_phone:"", selected_school_id:"", boarding_preference:"Either", career_interests:"" });

  useEffect(() => {
    const supabase = createClient();
    supabase.from("schools").select("id,name,county,onboarding_status,is_active").eq("is_active",true).eq("verified",true).order("name")
      .then(({data}) => { setSchools((data ?? []) as School[]); setLoadingSchools(false); });
  }, []);

  const change = (key: string, value: string) => setForm(current => ({...current,[key]:value}));

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(""); setMessage("");
    const supabase = createClient();
    const hasGuardian = guardianMode === "available";
    const { data, error: insertError } = await supabase.rpc("zeroq_register_learner_v2", {
      p_full_name: form.learner_full_name,
      p_date_of_birth: form.date_of_birth,
      p_kjsea_reference: form.kjsea_reference,
      p_junior_school: form.junior_school,
      p_county: form.county,
      p_guardian_name: hasGuardian ? form.guardian_name : null,
      p_guardian_relationship: hasGuardian ? form.guardian_relationship : null,
      p_guardian_phone: hasGuardian ? form.guardian_phone : null,
      p_selected_school_id: form.selected_school_id,
      p_boarding_preference: form.boarding_preference,
      p_career_interests: form.career_interests.trim() || null,
    });
    setSaving(false);
    if (insertError || !data?.id || !data?.zeroq_id) {
      setError(insertError?.message || "We couldn't save this registration. Please check the details and try again.");
      return;
    }
    setIntakeId(data.id);
    setZeroqId(data.zeroq_id);
    setGuardianPhoneE164(hasGuardian ? toE164(form.guardian_phone) : "");
    setMessage(hasGuardian
      ? "Learner details saved. The parent or guardian must now verify their number and accept the declaration."
      : "Learner details saved. A parent or recognised guardian is needed before admission can proceed. Please contact the selected school if you need assistance.");
  }

  async function sendGuardianCode() {
    if (!guardianPhoneE164) return;
    setSendingCode(true); setError("");
    const supabase = createClient();
    const { error: otpError } = await supabase.auth.signInWithOtp({
      phone: guardianPhoneE164,
      options: { shouldCreateUser: true, data: { auth_purpose: "guardian_consent" } },
    });
    setSendingCode(false);
    if (otpError) { setError("We saved the learner record, but could not send the guardian code. Check that ZeroQ SMS verification is configured, then try again. " + otpError.message); return; }
    setOtpSent(true);
    setMessage("A one-time code has been sent to the guardian's phone. Ask them to review the declaration and share the code only if they agree.");
  }

  async function confirmGuardian() {
    if (!intakeId || !otpSent || !declarationAccepted || !/^\d{6}$/.test(otp)) {
      setError("Enter the six-digit code, type the guardian full name, and confirm acceptance of the declaration.");
      return;
    }
    setVerifying(true); setError("");
    const supabase = createClient();
    const { error: verifyError } = await supabase.auth.verifyOtp({ phone: guardianPhoneE164, token: otp, type: "sms" });
    if (verifyError) {
      setVerifying(false);
      setError("That code could not be verified. Check the code and try again.");
      return;
    }
    const { error: consentError } = await supabase.rpc("zeroq_confirm_guardian_consent_v2", {
      p_intake_id: intakeId,
      p_declaration_version: CONSENT_VERSION,
      p_signature_name: signatureName,
    });
    setVerifying(false);
    if (consentError) { setError(consentError.message); return; }
    setGuardianVerified(true);
    setMessage("Guardian verified. Their parent account is active and linked to this learner.");
  }

  return <section className="public-register-layout">
    <div className="public-register-intro"><span className="eyebrow">LEARNER REGISTRATION</span><h2>Start your learner <em>journey.</em></h2><p>No student account is required. You can register from a phone, school or cyber café.</p></div>
    <form className="public-register-card" onSubmit={submit}>
      <div className="form-section-heading"><span>01</span><b>Learner details</b></div>
      <label>Full name as registered<input required minLength={3} maxLength={160} value={form.learner_full_name} onChange={e=>change("learner_full_name",e.target.value)} placeholder="Learner's full name"/></label>
      <div className="public-form-grid"><label>Date of birth<input required type="date" max={new Date().toISOString().slice(0,10)} value={form.date_of_birth} onChange={e=>change("date_of_birth",e.target.value)}/></label><label>KJSEA assessment reference<input required minLength={3} maxLength={100} value={form.kjsea_reference} onChange={e=>change("kjsea_reference",e.target.value)} placeholder="Assessment number"/></label></div>
      <div className="public-form-grid"><label>Current junior school<input required maxLength={160} value={form.junior_school} onChange={e=>change("junior_school",e.target.value)} placeholder="Junior school name"/></label><label>County<select required value={form.county} onChange={e=>change("county",e.target.value)}><option value="">Select county</option>{counties.map(c=><option key={c}>{c}</option>)}</select></label></div>

      <div className="form-section-heading"><span>02</span><b>Parent / guardian</b></div>
      <p className="form-hint">A parent or recognised guardian must verify their phone and accept the declaration. Their verified phone becomes the parent portal sign-in; the learner never gets an account.</p>
      <div className="public-form-grid">
        <label className="public-consent"><input type="radio" name="guardianMode" checked={guardianMode==="available"} disabled={!!intakeId} onChange={()=>setGuardianMode("available")}/><span>Parent / guardian is available</span></label>
        <label className="public-consent"><input type="radio" name="guardianMode" checked={guardianMode==="later"} disabled={!!intakeId} onChange={()=>setGuardianMode("later")}/><span>I need help finding a guardian</span></label>
      </div>
      {guardianMode==="available" && <>
        <label>Guardian full name<input required minLength={3} maxLength={160} value={form.guardian_name} onChange={e=>change("guardian_name",e.target.value)} placeholder="Parent or guardian's full name"/></label>
        <div className="public-form-grid"><label>Relationship<select required value={form.guardian_relationship} onChange={e=>change("guardian_relationship",e.target.value)}><option>Parent</option><option>Guardian</option><option>Other</option></select></label><label>Guardian mobile number<input required type="tel" pattern="(\+254|0)[0-9]{9}" value={form.guardian_phone} onChange={e=>change("guardian_phone",e.target.value)} placeholder="0712345678"/></label></div>
      </>}
      {guardianMode==="later" && <div className="public-form-success"><b>You can still save your learner details.</b><span>ZeroQ will mark guardian consent as pending. Please ask a parent, recognised guardian or the selected school's admissions office for assistance. Online admission cannot proceed until a parent or recognised guardian verifies. Please ask them to continue or contact the selected school for assistance.</span></div>}

      <div className="form-section-heading"><span>03</span><b>School preference</b></div>
      <label>First-choice senior school<SearchableSchoolSelect schools={schools} name="selectedSchoolSearch" value={form.selected_school_id} onValueChange={value=>change("selected_school_id",value)} placeholder="Type a school name or county…" required disabled={loadingSchools}/></label>
      {loadingSchools && <p className="form-hint">Loading schools…</p>}
      <div className="public-form-grid"><label>Boarding preference<select value={form.boarding_preference} onChange={e=>change("boarding_preference",e.target.value)}><option>Either</option><option>Boarding</option><option>Day</option></select></label><label>Career pathway interest<select value={form.career_interests} onChange={e=>change("career_interests",e.target.value)}><option value="">Not selected</option><option>STEM</option><option>Social Sciences</option><option>Arts and Sports Science</option></select></label></div>

      {error && <p className="public-form-error" role="alert">{error}</p>}
      {message && <div className="public-form-success" role="status"><b>{message}</b>{zeroqId && <strong className="issued-zeroq-id">{zeroqId}</strong>}{zeroqId && <span>Keep this ID and your KJSEA reference to track or resume the learner journey.</span>}</div>}
      {!intakeId && <button className="button-primary full-button" disabled={saving}>{saving ? <><LoaderCircle className="spin" size={18}/> Saving…</> : <>Save learner details <ArrowRight size={18}/></>}</button>}
    </form>

    {intakeId && guardianMode==="available" && !guardianVerified && <section className="public-register-card guardian-verify-card">
      <div className="form-section-heading"><span>04</span><b>Guardian verification</b></div>
      <div className="form-trust"><ShieldCheck size={18}/>The code goes to {guardianPhoneE164}. It is not sent to the learner's number.</div>
      <div className="public-form-success"><b>Guardian declaration</b><span>{DECLARATION}</span></div>
      {!otpSent ? <button type="button" className="button-primary full-button" onClick={sendGuardianCode} disabled={sendingCode}>{sendingCode ? "Sending code…" : "Send guardian OTP"}</button> : <>
        <label>Six-digit code<input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp} onChange={e=>setOtp(e.target.value.replace(/\D/g,"").slice(0,6))} placeholder="Enter OTP received by guardian"/></label>
        <label>Parent / guardian electronic signature<input required minLength={3} maxLength={160} value={signatureName} onChange={e=>setSignatureName(e.target.value)} placeholder="Type your full name as entered above"/></label>
        <label className="public-consent"><input type="checkbox" checked={declarationAccepted} onChange={e=>setDeclarationAccepted(e.target.checked)}/><span>The parent or guardian has reviewed and accepted the declaration above.</span></label>
        <button type="button" className="button-primary full-button zeroq-uiverse-send zeroq-verify-action" onClick={confirmGuardian} disabled={verifying || !declarationAccepted}>{verifying ? "Verifying consent…" : "Verify and record guardian consent"}</button>
        <button type="button" className="button-quiet" onClick={sendGuardianCode} disabled={sendingCode}>Resend code</button>
      </>}
      {guardianVerified && <><p className="form-hint"><CheckCircle2 size={16}/> Guardian consent verified and recorded.</p><button type="button" className="button-primary full-button" onClick={()=>router.push("/dashboard")}>Open parent dashboard <ArrowRight size={18}/></button></>}
    </section>}
  </section>;
}
