"use client";
import { useState } from "react";
import { ScanText, LoaderCircle, CheckCircle2, AlertTriangle } from "lucide-react";

export default function MexAiScanButton({ documentId }: { documentId: string }) {
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [failed,setFailed]=useState(false);
  async function scan() {
    setBusy(true); setMessage(""); setFailed(false);
    try {
      const response=await fetch("/api/documents/scan",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({documentId})});
      const data=await response.json();
      if(!response.ok) throw new Error(data.error||"Scan failed");
      setMessage(data.status==="flagged" ? `Flagged · ${data.findings.length} review item(s) · ${data.durationMs} ms` : `Scanned · ${data.durationMs} ms`);
    } catch(e) { setFailed(true); setMessage(e instanceof Error?e.message:"Scan failed"); }
    finally { setBusy(false); }
  }
  return <div className="flex flex-wrap items-center gap-2"><button type="button" onClick={scan} disabled={busy} className="inline-flex items-center gap-2 rounded-lg bg-lime-300 px-3 py-2 text-xs font-semibold text-[#08130b] disabled:opacity-60">{busy?<LoaderCircle size={14} className="animate-spin"/>:<ScanText size={14}/>} {busy?"Mex AI scanning…":"Run Mex AI scan"}</button>{message&&<span role="status" className={`text-xs ${failed?"text-rose-300":"text-emerald-200"}`}>{failed?<AlertTriangle size={13} className="inline"/>:<CheckCircle2 size={13} className="inline"/>} {message}</span>}</div>;
}
