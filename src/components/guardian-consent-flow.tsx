"use client";

import { useState } from "react";
import { ArrowRight, CheckCircle2, ShieldCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

const CONSENT_VERSION = "2026-12-24-v1";
const DECLARATION = "I confirm that I am this learner's parent or authorised guardian, that the information provided is accurate to the best of my knowledge, and I consent to the selected school processing this admission.";

function toE164(value: string) {
  const digits = value.replace(/\D/g, "");
  return digits.startsWith("0") ? "+254" + digits.slice(1) : "+" + digits;
}

export function GuardianConsentFlow({ zeroqId, kjseaReference, onVerified }: {
  zeroqId: string;
  kjseaReference: string;
  onVerified: () => void;
}) {
  const [name,setName]=useState("");
  const [relationship,setRelationship]=useState("Parent");
  const [phone,setPhone]=useState("");
  const [phoneE164,setPhoneE164]=useState("");
  const [intakeId,setIntakeId]=useState("");
  const [otp,setOtp]=useState("");
  const [signatureName,setSignatureName]=useState("");
  const [otpSent,setOtpSent]=useState(false);
  const [accepted,setAccepted]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [success,setSuccess]=useState("");

  async function addAndSend() {
    setBusy(true);setError("");setSuccess("");
    const supabase=createClient();
    const {data,error:saveError}=await supabase.rpc("zeroq_add_guardian_contact",{
      p_zeroq_id:zeroqId,p_kjsea_reference:kjseaReference,p_guardian_name:name,
      p_guardian_relationship:relationship,p_guardian_phone:phone,
    });
    if(saveError||!data?.id){setBusy(false);setError(saveError?.message||"Could not save guardian details.");return;}
    setIntakeId(data.id);
    const normalized=toE164(phone);
    const {error:otpError}=await supabase.auth.signInWithOtp({phone:normalized,options:{shouldCreateUser:true,data:{auth_purpose:"guardian_consent"}}});
    setBusy(false);
    if(otpError){setError("Guardian details were saved, but the code could not be sent. SMS verification may not be configured yet. "+otpError.message);return;}
    setPhoneE164(normalized);setOtpSent(true);setSuccess("A code has been sent to the guardian's phone. Ask them to review the declaration and share the code only if they agree.");
  }

  async function verifyAndConsent() {
    if(!/^\d{6}$/.test(otp)||!accepted||!signatureName.trim()){setError("Enter the six-digit code and confirm the guardian has accepted the declaration.");return;}
    setBusy(true);setError("");
    const supabase=createClient();
    const {error:verifyError}=await supabase.auth.verifyOtp({phone:phoneE164,token:otp,type:"sms"});
    if(verifyError){setBusy(false);setError("The code could not be verified. Check it and try again.");return;}
    const {data,error:consentError}=await supabase.rpc("zeroq_confirm_guardian_consent_v2",{
      p_intake_id:intakeId,
      p_declaration_version:CONSENT_VERSION,
      p_signature_name:signatureName,
    });
    setBusy(false);
    if(consentError||data!==true){setError(consentError?.message||"Guardian consent could not be recorded.");return;}
    setSuccess("Guardian consent verified. Your parent account is active; continue to the parent portal to manage this learner.");
    onVerified();
  }

  return <section className="public-register-card guardian-verify-card">
    <div className="form-section-heading"><span><ShieldCheck size={16}/></span><b>Complete guardian verification</b></div>
    {!otpSent ? <>
      <p className="form-hint">The learner can return to this step later using the ZeroQ ID and KJSEA reference.</p>
      <label>Parent / guardian full name<input required minLength={3} maxLength={160} value={name} onChange={e=>setName(e.target.value)} placeholder="Full name"/></label>
      <div className="public-form-grid"><label>Relationship<select value={relationship} onChange={e=>setRelationship(e.target.value)}><option>Parent</option><option>Guardian</option><option>Other</option></select></label><label>Guardian mobile<input required type="tel" pattern="(\+254|0)[0-9]{9}" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="0712345678"/></label></div>
      <button type="button" className="button-primary full-button" disabled={busy||!name.trim()||!phone.trim()} onClick={addAndSend}>{busy?"Sending…":"Save guardian and send OTP"} <ArrowRight size={18}/></button>
    </> : <>
      <div className="public-form-success"><b>Guardian declaration</b><span>{DECLARATION}</span></div>
      <p className="form-trust"><ShieldCheck size={18}/>Code sent to {phoneE164}</p>
      <label>Six-digit code<input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp} onChange={e=>setOtp(e.target.value.replace(/\D/g,"").slice(0,6))} placeholder="Enter guardian OTP"/></label>
      <label>Parent / guardian electronic signature<input required minLength={3} maxLength={160} value={signatureName} onChange={e=>setSignatureName(e.target.value)} placeholder="Type your full name as entered above"/></label>
      <label className="public-consent"><input type="checkbox" checked={accepted} onChange={e=>setAccepted(e.target.checked)}/><span>The parent or guardian has reviewed and accepted the declaration above.</span></label>
      <button type="button" className="button-primary full-button" disabled={busy||!accepted} onClick={verifyAndConsent}>{busy?"Verifying…":"Verify and record consent"} <ArrowRight size={18}/></button>
    </>}
    {error&&<p className="public-form-error" role="alert">{error}</p>}
    {success&&<p className="form-hint" role="status"><CheckCircle2 size={16}/> {success}</p>}
  </section>;
}
