"use client";

import { useEffect, useState } from "react";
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
  const [form, setForm] = useState({ learner_full_name:"", date_of_birth:"", kjsea_reference:"", junior_school:"", county:"", guardian_name:"", guardian_relationship:"Parent", guardian_phone:"", selected_school_id:"", boarding_preference:"Either", career_interests:"" });

  useEffect(() => {
    let active = true;
    async function loadSchools() {
      try {
        const supabase = createClient();
        const { data, error: schoolsError } = await supabase.from("schools")
          .select("id,name,county,onboarding_status,is_active")
          .eq("is_active", true).eq("verified", true).order("name");
        if (!active) return;
        if (schoolsError) {
          setError("We couldn't load the school directory. Please refresh and try again. If the problem continues, contact ZeroQ support.");
          setSchools([]);
        } else {
          setSchools((data ?? []) as School[]);
        }
      } catch (cause) {
        console.error("ZeroQ school directory failed:", cause);
        if (active) setError("ZeroQ could not connect to the registration service. Please refresh and try again.");
      } finally {
        if (active) setLoadingSchools(false);
      }
    }
    void loadSchools();
    return () => { active = false; };
  }, []);

  const change = (key: string, value: string) => setForm(current => ({...current,[key]:value}));

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(""); setMessage("");
    const hasGuardian = guardianMode === "available";
    try {
      const supabase = createClient();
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
    } catch (cause) {
      console.error("ZeroQ learner registration failed:", cause);
      setError("Registration couldn't be completed because of a connection or server error. Your details have not been confirmed as saved. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  async function sendGuardianCode() {
    if (!guardianPhoneE164 || !zeroqId || !form.kjsea_reference.trim()) {
      setError("The learner registration details are incomplete. Please contact ZeroQ support and keep your ZeroQ ID.");
      return;
    }
    setSendingCode(true); setError("");
    try {
      const response = await fetch("/api/guardian/send-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          zeroqId,
          kjseaReference: form.kjsea_reference.trim(),
          guardianName: form.guardian_name.trim(),
          guardianRelationship: form.guardian_relationship,
          guardianPhone: guardianPhoneE164,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.sent !== true || !result.intakeId) {
        setError(result.error || "The guardian code could not be sent. Please try again.");
        return;
      }
      setIntakeId(result.intakeId);
      setOtpSent(true);
      setMessage("A one-time code has been sent to the guardian's phone. Ask them to review the declaration and share the code only if they agree.");
    } catch (cause) {
      console.error("ZeroQ guardian OTP request failed:", cause);
      setError("The guardian code could not be sent because of a connection error. Please try again.");
    } finally {
      setSendingCode(false);
    }
  }

  async function confirmGuardian() {
    if (!intakeId || !otpSent || !declarationAccepted || signatureName.trim().length < 3 || !/^\d{6}$/.test(otp)) {
      setError("Enter the six-digit code, type the guardian full name as registered, and confirm acceptance of the declaration.");
      return;
    }
    setVerifying(true); setError("");
    try {
      const response = await fetch("/api/guardian/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          intakeId,
          phone: guardianPhoneE164,
          otp,
          signatureName: signatureName.trim(),
          declarationVersion: CONSENT_VERSION,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.verified !== true) {
        setError(result.error || "That code could not be verified. Check it and try again.");
        return;
      }
      setGuardianVerified(true);
      setMessage("Guardian verified. Their consent has been securely recorded with the learner's school admission record.");
    } catch (cause) {
      console.error("ZeroQ guardian consent verification failed:", cause);
      setError("Guardian verification was interrupted by a connection error. Please try again.");
    } finally {
      setVerifying(false);
    }
  }

  // Once the database returns a ZeroQ ID, switch to a minimal confirmation view.
  // This unmounts the large registration form and prevents a post-submit form
  // re-render from taking down the whole page. It also makes repeat submission impossible.
  if (intakeId && zeroqId) {
    return (
      <section className="public-register-layout">
        <div className="public-register-card" role="status">
          <div className="form-section-heading"><span>✓</span><b>Registration saved</b></div>
          <h2>Learner details received.</h2>
          <p className="form-hint">Keep this ZeroQ ID and the KJSEA assessment reference. Do not submit the same learner again.</p>
          <strong className="issued-zeroq-id">{zeroqId}</strong>
          <p>{message}</p>
          {error && <p className="public-form-error" role="alert">{error}</p>}
        </div>
        {guardianMode === "available" && !guardianVerified && (
          <section className="public-register-card guardian-verify-card">
            <div className="form-section-heading"><span>04</span><b>Guardian verification</b></div>
            <div className="form-trust"><ShieldCheck size={18}/>The code goes to {guardianPhoneE164}. It is not sent to the learner's number.</div>
            <div className="public-form-success"><b>Guardian declaration</b><span>{DECLARATION}</span></div>
            {!otpSent ? (
              <button type="button" className="button-primary full-button" onClick={sendGuardianCode} disabled={sendingCode}>
                {sendingCode ? "Sending code…" : "Send guardian OTP"}
              </button>
            ) : (
              <>
                <label>Six-digit code<input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp} onChange={e=>setOtp(e.target.value.replace(/\D/g,"").slice(0,6))} placeholder="Enter OTP received by guardian"/></label>
                <label>Parent / guardian electronic signature<input required minLength={3} maxLength={160} value={signatureName} onChange={e=>setSignatureName(e.target.value)} placeholder="Type your full name as entered above"/></label>
                <label className="public-consent"><input type="checkbox" checked={declarationAccepted} onChange={e=>setDeclarationAccepted(e.target.checked)}/><span>The parent or guardian has reviewed and accepted the declaration above.</span></label>
                <button type="button" className="button-primary full-button zeroq-uiverse-send zeroq-verify-action" onClick={confirmGuardian} disabled={verifying || !declarationAccepted}>
                  {verifying ? "Verifying consent…" : "Verify and record guardian consent"}
                </button>
                <button type="button" className="button-quiet" onClick={sendGuardianCode} disabled={sendingCode}>Resend code</button>
              </>
            )}
          </section>
        )}
        {guardianMode === "later" && <div className="public-register-card public-form-success"><b>Guardian assistance required</b><span>A parent or recognised guardian must complete consent before admission can proceed, unless the school records an authorised exception.</span></div>}
        {guardianVerified && <div className="public-register-card public-form-success"><b><CheckCircle2 size={16}/> Guardian consent verified and recorded.</b></div>}
      </section>
    );
  }

  return <section className="public-register-layout">
    <div className="public-register-intro"><span className="eyebrow">LEARNER REGISTRATION</span><h2>Start your learner <em>journey.</em></h2><p>No student account is required. You can register from a phone, school or cyber café.</p></div>
    <form className="public-register-card" onSubmit={submit}>
      <div className="form-section-heading"><span>01</span><b>Learner details</b></div>
      <label>Full name as registered<input required minLength={3} maxLength={160} value={form.learner_full_name} onChange={e=>change("learner_full_name",e.target.value)} placeholder="Learner's full name"/></label>
      <div className="public-form-grid"><label>Date of birth<input required type="date" max={new Date().toISOString().slice(0,10)} value={form.date_of_birth} onChange={e=>change("date_of_birth",e.target.value)}/></label><label>KJSEA assessment reference<input required minLength={3} maxLength={100} value={form.kjsea_reference} onChange={e=>change("kjsea_reference",e.target.value)} placeholder="Assessment number"/></label></div>
      <div className="public-form-grid"><label>Current junior school<input required maxLength={160} value={form.junior_school} onChange={e=>change("junior_school",e.target.value)} placeholder="Junior school name"/></label><label>County<select required value={form.county} onChange={e=>change("county",e.target.value)}><option value="">Select county</option>{counties.map(c=><option key={c}>{c}</option>)}</select></label></div>

      <div className="form-section-heading"><span>02</span><b>Parent / guardian</b></div>
      <p className="form-hint">A parent or recognised guardian must verify their phone and accept the admission declaration. They do not need to create or use a ZeroQ dashboard.</p>
      <div className="public-form-grid">
        <label className="public-consent"><input type="radio" name="guardianMode" checked={guardianMode==="available"} disabled={!!intakeId} onChange={()=>setGuardianMode("available")}/><span>Parent / guardian is available</span></label>
        <label className="public-consent"><input type="radio" name="guardianMode" checked={guardianMode==="later"} disabled={!!intakeId} onChange={()=>setGuardianMode("later")}/><span>I need help finding a guardian</span></label>
      </div>
      {guardianMode==="available" && <>
        <label>Guardian full name<input required minLength={3} maxLength={160} value={form.guardian_name} onChange={e=>change("guardian_name",e.target.value)} placeholder="Parent or guardian's full name"/></label>
        <div className="public-form-grid"><label>Relationship<select required value={form.guardian_relationship} onChange={e=>change("guardian_relationship",e.target.value)}><option>Parent</option><option>Guardian</option><option>Other</option></select></label><label>Guardian mobile number<input required type="tel" pattern="(\+254|0)[0-9]{9}" value={form.guardian_phone} onChange={e=>change("guardian_phone",e.target.value)} placeholder="0712345678"/></label></div>
      </>}
      {guardianMode==="later" && <div className="public-form-success"><b>You can still save your learner details.</b><span>ZeroQ will mark guardian consent as pending. Please ask a parent, recognised guardian or the selected school's admissions office for assistance. Admission cannot be submitted until consent is verified or the school records an authorised exception.</span></div>}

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
      {guardianVerified && <p className="form-hint"><CheckCircle2 size={16}/> Guardian consent verified and recorded.</p>}
    </section>}
  </section>;
}
