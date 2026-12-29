import { Activity, ArrowUpRight, CheckCircle2, Clock3, ShieldAlert, ShieldCheck, ScanLine, School } from "lucide-react";
import QrTokenScanner from "@/components/qr-token-scanner";
import SendButton from "@/components/send-button";
import { SearchableSchoolSelect } from "@/components/searchable-school-select";
import { scanAdmissionPass } from "@/app/dashboard/staff-actions";

type GateSchool = { id: string; name: string; county?: string | null };

const resultCopy: Record<string, { title: string; detail: string; tone: string }> = {
  green: { title: "Pass verified", detail: "The pass is valid and the entry has been recorded. Allow the learner to proceed.", tone: "border-emerald-300/30 bg-emerald-300/[0.09] text-emerald-100" },
  amber: { title: "Pass already used", detail: "This pass has already recorded an entry. Refer the learner to the admissions desk for a manual check.", tone: "border-amber-300/30 bg-amber-300/[0.09] text-amber-100" },
  red: { title: "Entry not cleared", detail: "Do not approve entry using this pass. Refer the learner to the admissions desk.", tone: "border-rose-300/30 bg-rose-300/[0.09] text-rose-100" },
};

const reasonCopy: Record<string, string> = {
  not_found: "The pass code was not recognised.",
  wrong_school: "This pass belongs to a different school.",
  revoked: "This admission pass has been revoked.",
  expired: "The pass has expired or the application is not approved.",
  already_admitted: "An entry was already recorded for this pass.",
  not_staff: "Your account is not authorised to scan for this school.",
};

export default function GateOperationsPanel({
  schools,
  admittedCount,
  scan,
  active = true,
}: {
  schools: GateSchool[];
  admittedCount: number;
  scan?: string;
  active?: boolean;
}) {
  const parts = scan?.split("|") ?? [];
  const result = parts[0] ?? "";
  const reason = parts[1] ?? "";
  const learnerName = parts.slice(2).join("|");
  const feedback = resultCopy[result];

  return (
    <section data-dashboard-tab-panel="gate" className={`gate-workspace ${active ? "" : "hidden"}`}>
      <div className="gate-welcome">
        <div>
          <p className="gate-eyebrow">ADMISSION-DAY OPERATIONS</p>
          <h2>Gate control centre</h2>
          <p>Verify admission passes quickly and securely. Scan one learner at a time.</p>
        </div>
        <span className="gate-live-mark"><span /> SCANNER READY</span>
      </div>

      <div className="gate-metric-grid">
        <article className="gate-metric-card">
          <span className="gate-metric-icon"><ShieldCheck size={18}/></span>
          <strong>{admittedCount.toLocaleString("en-KE")}</strong>
          <span>Approved admissions</span>
          <small>School records with an issued admission number</small>
        </article>
        <article className="gate-metric-card">
          <span className="gate-metric-icon"><Activity size={18}/></span>
          <strong>Live</strong>
          <span>Pass verification</span>
          <small>Each scan is checked by the secure server</small>
        </article>
      </div>

      {feedback && (
        <div role="status" aria-live="polite" className={`gate-result-card ${feedback.tone}`}>
          <div className="gate-result-symbol">{result === "green" ? <CheckCircle2 size={25}/> : result === "amber" ? <Clock3 size={25}/> : <ShieldAlert size={25}/>}</div>
          <div>
            <strong>{feedback.title}</strong>
            {learnerName && <p className="gate-result-name">{learnerName}</p>}
            <p>{reasonCopy[reason] ?? feedback.detail}</p>
          </div>
        </div>
      )}

      {!schools.length ? (
        <div className="gate-empty-state">
          <School size={25}/>
          <h3>No school assigned</h3>
          <p>Ask your school administrator to assign your ZeroQ account to the correct school before scanning.</p>
        </div>
      ) : (
        <div className="gate-main-grid">
          <section className="gate-scan-card">
            <div className="gate-card-heading">
              <div><span className="gate-section-kicker">01 / VERIFY</span><h3>Scan admission pass</h3></div>
              <span className="gate-shield"><ScanLine size={21}/></span>
            </div>
            <p className="gate-helper">Choose the school you are working at, then scan the QR code shown on the parent's ZeroQ admission slip.</p>
            <form action={scanAdmissionPass} className="gate-scan-form">
              <label className="gate-field-label">Assigned school</label>
              <SearchableSchoolSelect schools={schools} name="schoolId" placeholder="Select your school" required/>
              <div className="gate-camera-wrap">
                <QrTokenScanner/>
              </div>
              <div className="gate-scan-note"><ShieldCheck size={15}/><span>Student details are only returned after the server validates the pass and school assignment.</span></div>
              <SendButton className="w-full zeroq-verify-action gate-submit-button">Verify admission pass</SendButton>
            </form>
          </section>

          <aside className="gate-instructions-card">
            <span className="gate-section-kicker">02 / DECISION GUIDE</span>
            <h3>What each result means</h3>
            <div className="gate-decision-row"><span className="gate-dot green"/><div><b>Valid · Green</b><p>Entry recorded. Learner may proceed to the next admission station.</p></div></div>
            <div className="gate-decision-row"><span className="gate-dot amber"/><div><b>Already used · Amber</b><p>Do not scan repeatedly. Refer the learner to the admissions desk.</p></div></div>
            <div className="gate-decision-row"><span className="gate-dot red"/><div><b>Not cleared · Red</b><p>Check the school, pass validity and application approval with an authorised officer.</p></div></div>
            <div className="gate-safety-note"><ShieldAlert size={16}/><p>A QR scan is an entry check, not a final admission decision. The school retains admission approval authority.</p></div>
          </aside>
        </div>
      )}

      <div className="gate-bottom-note"><ArrowUpRight size={15}/><span>Keep the scanner open at the gate. Parents with completed QR slips should bypass the registration assistance queue.</span></div>
    </section>
  );
}
