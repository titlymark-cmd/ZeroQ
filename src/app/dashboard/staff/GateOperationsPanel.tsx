import { ArrowRight, CheckCircle2, Clock3, ScanLine, ShieldAlert, ShieldCheck, Users } from "lucide-react";
import QrTokenScanner from "@/components/qr-token-scanner";
import SendButton from "@/components/send-button";
import { SearchableSchoolSelect } from "@/components/searchable-school-select";
import { scanAdmissionPass } from "@/app/dashboard/staff-actions";

type GateSchool = { id: string; name: string; county?: string | null };
const resultCopy: Record<string,{title:string;detail:string;tone:string}> = {
  green:{title:"Verified · Entry recorded",detail:"The pass is valid. Allow the learner to proceed.",tone:"success"},
  amber:{title:"Pass already used",detail:"An entry was already recorded. Refer the learner to the admissions desk.",tone:"warning"},
  red:{title:"Entry not cleared",detail:"Do not approve entry using this pass. Refer the learner to an authorised officer.",tone:"danger"},
};
const reasonCopy: Record<string,string> = {
  not_found:"This pass code was not recognised.",wrong_school:"This pass belongs to another school.",
  revoked:"This admission pass has been revoked.",expired:"The pass has expired or the application is not approved.",
  already_admitted:"An entry was already recorded for this pass.",not_staff:"You are not assigned to scan for this school.",
};
export default function GateOperationsPanel({schools,admittedCount,scan,active=true}:{schools:GateSchool[];admittedCount:number;scan?:string;active?:boolean}) {
  const parts=scan?.split("|")??[], result=parts[0]??"", reason=parts[1]??"", learnerName=parts.slice(2).join("|"), feedback=resultCopy[result];
  return <section data-dashboard-tab-panel="gate" className={`gate-home ${active?"":"hidden"}`}>
    <div className="gate-home-heading"><div><p>Good morning,</p><h2>Gate Officer <span aria-hidden="true">👋</span></h2><small>Gate checkpoint overview</small></div><span className="gate-live-pill"><i/>Gate live</span></div>
    {feedback&&<div role="status" aria-live="polite" className={`gate-result-card ${feedback.tone}`}><span className="gate-result-symbol">{result==="green"?<CheckCircle2/>:result==="amber"?<Clock3/>:<ShieldAlert/>}</span><div><b>{feedback.title}</b>{learnerName&&<strong>{learnerName}</strong>}<p>{reasonCopy[reason]??feedback.detail}</p></div></div>}
    {schools.length===0?<div className="gate-empty-state"><ShieldAlert/><h3>No school assigned</h3><p>Ask your school administrator to assign your ZeroQ account before scanning.</p></div>:<>
      <section className="gate-hero-scan">
        <div className="gate-scan-glow"><ScanLine size={62} strokeWidth={2.2}/></div>
        <h3>Scan ID</h3><p>Tap to scan student ID <ArrowRight size={18}/></p>
        <form action={scanAdmissionPass} className="gate-hero-form">
          <SearchableSchoolSelect schools={schools} name="schoolId" placeholder="Choose assigned school" required/>
          <QrTokenScanner/>
          <SendButton className="gate-hero-submit zeroq-verify-action">Verify student ID</SendButton>
        </form>
        <span className="gate-scan-caption"><i/> Scan student ID at the gate</span>
      </section>
      <section className="gate-students-card">
        <div className="gate-students-heading"><span><Users size={19}/> Gate overview</span><span className="gate-see-all">School records <ArrowRight size={16}/></span></div>
        <div className="gate-students-count"><strong>{admittedCount.toLocaleString("en-KE")}</strong><span>Approved admissions</span><small>Issued admission numbers across your first assigned school</small></div>
        <div className="gate-privacy-note"><ShieldCheck size={16}/><span>Every scan is checked by the secure server. Green means entry recorded; amber or red requires an admissions desk check.</span></div>
      </section>
      <p className="gate-bottom-hint">Keep the scanner ready. Parents with completed admission slips can proceed directly to the gate checkpoint.</p>
    </>}
  </section>;
}