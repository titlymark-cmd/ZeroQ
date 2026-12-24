"use client";

import { useActionState } from "react";
import { issueAdmissionPass } from "@/app/dashboard/actions";

type PassActionState = { token?: string; error?: string };
const initialState: PassActionState = {};

export function AdmissionPassButton({ applicationId }: { applicationId: string }) {
  const [state, action, pending] = useActionState(issueAdmissionPass, initialState);
  return <div className="mt-3 rounded-lg border border-emerald-300/20 bg-emerald-300/[0.05] p-3">
    <form action={action}>
      <input type="hidden" name="applicationId" value={applicationId} />
      <button disabled={pending} className="rounded-lg bg-emerald-300 px-3 py-2 text-xs font-semibold text-[#07100d] disabled:opacity-50">
        {pending ? "Preparing pass…" : state.token ? "Generate a new pass" : "Get admission pass"}
      </button>
    </form>
    {state.error && <p role="alert" className="mt-2 text-xs text-red-200">{state.error}</p>}
    {state.token && <div className="mt-3"><p className="text-xs text-emerald-200">Your admission token — keep it private and show it at the school gate.</p><div className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-black/40 p-3"><code className="font-mono text-lg tracking-[.2em] text-white">{state.token}</code><button type="button" onClick={() => navigator.clipboard?.writeText(state.token ?? "")} className="rounded-md border border-white/15 px-3 py-2 text-xs">Copy</button></div><p className="mt-2 text-[11px] text-white/40">This token is shown only once. Save it securely.</p></div>}
  </div>;
}
