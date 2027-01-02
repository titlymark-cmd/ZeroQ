"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

type Payment = { id: string; status: string; amount: number; currency: string; receipt_number: string | null; provider_reference: string | null; payment_method: string | null; verified_at: string | null; created_at: string } | null;

export function AdmissionFeePayment({ applicationId, defaultPhone }: { applicationId: string; defaultPhone: string }) {
  const router = useRouter();
  const [phone, setPhone] = useState(defaultPhone);
  const [payment, setPayment] = useState<Payment>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function refresh() {
    const response = await fetch("/api/payments/cyzora/status?applicationId=" + encodeURIComponent(applicationId), { cache: "no-store" });
    const result = await response.json();
    if (response.ok) setPayment(result.payment);
  }
  useEffect(() => {
    let active = true;
    const load = async () => {
      const response = await fetch("/api/payments/cyzora/status?applicationId=" + encodeURIComponent(applicationId), { cache: "no-store" });
      const result = await response.json();
      if (active && response.ok) setPayment(result.payment);
    };
    void load();
    const timer = window.setInterval(() => { if (active) void load(); }, 4000);
    return () => { active = false; window.clearInterval(timer); };
  }, [applicationId]);

  async function requestStkPrompt() {
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/payments/cyzora/charge", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ applicationId, phone }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not start payment.");
      setMessage(result.message || "Payment is pending. Check your phone for the M-Pesa prompt.");
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Payment could not be started.");
      await refresh();
    } finally { setBusy(false); }
  }

  async function startPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await requestStkPrompt();
  }

  async function startHostedCheckout() {
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/payments/cyzora/checkout", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ applicationId, phone }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not initialise hosted checkout.");
      if (!result.checkoutUrl) throw new Error("A checkout session already exists. Refresh payment status before trying again.");
      window.location.assign(result.checkoutUrl);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Hosted checkout could not be started.");
      await refresh();
      setBusy(false);
    }
  }

  async function verifyPayment() {
    if (!payment?.provider_reference) return;
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/payments/cyzora/verify", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference: payment.provider_reference }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not verify payment.");
      setMessage(result.status === "succeeded" ? "Payment verified successfully." : "Cyzora reports: " + result.status);
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Payment verification failed.");
    } finally { setBusy(false); }
  }

  const paid = payment?.status === "succeeded";
  useEffect(() => { if (paid) router.refresh(); }, [paid, router]);
  return <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] p-4">
    <div className="flex items-center justify-between gap-3">
      <div><p className="text-sm font-semibold text-white">Admission processing fee</p><p className="text-xs text-white/55">KSh 200 · M-Pesa via Cyzora</p></div>
      <span className={"rounded-full px-3 py-1 text-xs " + (paid ? "bg-lime-300/15 text-lime-200" : "bg-white/10 text-white/70")}>{paid ? "Paid" : payment?.status === "pending" ? "Pending" : payment?.status === "failed" ? "Failed" : "Unpaid"}</span>
    </div>
    {payment?.receipt_number && <p className="mt-2 text-xs text-lime-200">M-Pesa receipt: {payment.receipt_number}</p>}
    {!paid && <div className="mt-3 space-y-2">
      <form onSubmit={startPayment} className="flex flex-col gap-2 sm:flex-row">
        <input aria-label="M-Pesa phone number" value={phone} onChange={event => setPhone(event.target.value)} placeholder="07XXXXXXXX" required className="min-w-0 flex-1 rounded-lg border border-white/15 bg-black/20 px-3 py-2 text-sm text-white"/>
        <button disabled={busy || payment?.status === "pending"} className="rounded-lg bg-[#39D353] px-4 py-2 text-sm font-semibold text-[#04130d] disabled:opacity-50">{busy ? "Starting…" : payment?.status === "pending" ? "Awaiting payment" : "Send M-Pesa prompt"}</button>
      </form>
      <button type="button" onClick={startHostedCheckout} disabled={busy || payment?.status === "pending"} className="w-full rounded-lg border border-white/15 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Continue to secure Cyzora checkout</button>
    </div>}
    {message && <p role="status" className="mt-2 text-xs text-white/70">{message}</p>}
    {payment?.status === "pending" && <div className="mt-2 flex flex-wrap items-center gap-3"><p className="text-xs text-amber-200">Waiting for Cyzora’s confirmation. Do not create a new payment attempt.</p>{payment.provider_reference ? <button type="button" onClick={verifyPayment} disabled={busy} className="text-xs font-semibold text-lime-200 underline disabled:opacity-50">Check payment</button> : <button type="button" onClick={payment.payment_method === "hosted_checkout" ? startHostedCheckout : requestStkPrompt} disabled={busy} className="text-xs font-semibold text-lime-200 underline disabled:opacity-50">Retry same request safely</button>}</div>}
    {payment?.status === "failed" && <p className="mt-2 text-xs text-white/55">The last attempt failed. You can start another payment.</p>}
  </div>;
}
