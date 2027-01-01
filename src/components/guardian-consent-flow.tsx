"use client";

import { useState } from "react";
import { ArrowRight, CheckCircle2, ShieldCheck } from "lucide-react";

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
    try {
      const normalized=toE164(phone);
      const response=await fetch("/api/guardian/send-otp",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({zeroqId,kjseaReference,guardianName:name,guardianRelationship:relationship,guardianPhone:normalized}),
      });
      const result=await response.json().catch(()=>({}));
      if(!response.ok||!result.intakeId) throw new Error(result.error||"Guardian details could not be saved or the SMS could not be sent.");
      setIntakeId(result.intakeId);
      setPhoneE164(normalized);
      setOtpSent(true);
      setSuccess("A verification code has been sent by Mobile Sasa. Ask the guardian to review the declaration and share the code only if they agree.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send guardian verification code.");
    } finally { setBusy(false); }
  }

  async function verifyAndConsent() {
    if(!/^\d{6}$/.test(otp)||!accepted||!signatureName.trim()) {
      setError("Enter the six-digit code and confirm the guardian has accepted the declaration.");
      return;
    }
    setBusy(true);setError("");setSuccess("");
    try {
      const response=await fetch("/api/guardian/verify-otp",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({intakeId,phone:phoneE164,otp,signatureName,declarationVersion:CONSENT_VERSION}),
      });
      const result=await response.json().catch(()=>({}));
      if(!response.ok||result.verified!==true) throw new Error(result.error||"The code could not be verified. Check it and try again.");
      setSuccess("Guardian consent verified and recorded.");
      onVerified();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Guardian verification failed.");
    } finally { setBusy(false); }
  }

  return <section className="public-register-card guardian-verify-card">
    <div className="form-section-heading"><span><ShieldCheck size={16}/></span><b>Complete guardian verification</b></div>
    {!otpSent ? <>
      <p className="form-hint">The learner can return to this step later using the ZeroQ ID and KJSEA reference.</p>
      <label>Parent / guardian full name<input required minLength={3} maxLength={160} value={name} onChange={e=>setName(e.target.value)} placeholder="Full name"/></label>
      <div className="public-form-grid"><label>Relationship<select value={relationship} onChange={e=>setRelationship(e.target.value)}><option>Parent</option><option>Guardian</option><option>Other</option></select></label><label>Guardian mobile<input required type="tel" pattern="(\\+254|0)[0-9]{9}" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="0712345678"/></label></div>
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
