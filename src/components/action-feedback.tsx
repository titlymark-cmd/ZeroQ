"use client";

import { useEffect, useState } from "react";

type PendingAction = { label: string; at: number };

const STORAGE_KEY = "zeroq:pending-action-feedback";

export default function ActionFeedback() {
  const [notice, setNotice] = useState<{ kind: "success" | "error"; message: string } | null>(null);

  useEffect(() => {
    const onSubmit = (event: Event) => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement)) return;
      const submitter = (event as SubmitEvent).submitter;
      if (!(submitter instanceof HTMLButtonElement)) return;
      const label = submitter.innerText.trim() || submitter.getAttribute("aria-label") || "Action";
      try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ label, at: Date.now() } satisfies PendingAction)); } catch {}
      submitter.dataset.feedbackPending = "true";
      submitter.setAttribute("aria-busy", "true");
      window.setTimeout(() => { submitter.disabled = true; }, 0);
      submitter.innerText = "Processing…";
      submitter.classList.add("zeroq-action-pending");
    };

    document.addEventListener("submit", onSubmit, true);

    let pending: PendingAction | null = null;
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (raw) pending = JSON.parse(raw) as PendingAction;
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {}

    const params = new URLSearchParams(window.location.search);
    const success = params.get("success");
    const error = params.get("error");
    const scan = params.get("scan");
    const isFresh = pending && Date.now() - pending.at < 60_000;

    if (error) {
      setNotice({ kind: "error", message: error });
      if (isFresh) {
        const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('button:not([type]), button[type="submit"]'));
        const match = buttons.find(button => button.innerText.trim() === pending!.label || button.innerText.includes(pending!.label));
        if (match) {
          match.classList.add("zeroq-action-error");
          window.setTimeout(() => match.classList.remove("zeroq-action-error"), 4500);
        }
      }
    } else if (success || scan) {
      const message = success || scan || "Action completed";
      setNotice({ kind: "success", message });
      if (isFresh) {
        const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('button:not([type]), button[type="submit"]'));
        const match = buttons.find(button => button.innerText.trim() === pending!.label || button.innerText.includes(pending!.label));
        if (match) {
          const original = match.innerText.trim();
          match.innerText = "✓ " + (/(send|invite)/i.test(pending!.label) ? "Sent" : /(verify|approve|reject)/i.test(pending!.label) ? "Done" : "Saved");
          match.classList.add("zeroq-action-success");
          match.disabled = false;
          match.removeAttribute("aria-busy");
          window.setTimeout(() => {
            match.innerText = original;
            match.classList.remove("zeroq-action-success");
          }, 4500);
        }
      }
    }

    return () => document.removeEventListener("submit", onSubmit, true);
  }, []);

  if (!notice) return null;
  return <div role="status" aria-live="polite" className={`zeroq-feedback-toast ${notice.kind}`}>
    <span className="zeroq-feedback-icon">{notice.kind === "success" ? "✓" : "!"}</span>
    <span>{notice.message}</span>
    <button type="button" aria-label="Dismiss notification" onClick={() => setNotice(null)}>×</button>
  </div>;
}
