"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Payment = { status: string; receipt_number?: string | null; amount?: number | null } | null;

export default function CyzoraPaymentPanel({
  applicationId,
  defaultPhone,
  initialPayment,
  amountKes = 180,
}: {
  applicationId: string;
  defaultPhone?: string | null;
  initialPayment: Payment;
  amountKes?: number;
}) {
  const router = useRouter();
  const [phone, setPhone] = useState(defaultPhone ?? "");
  const [payment, setPayment] = useState<Payment>(initialPayment);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (payment?.status !== "pending") return;
    let active = true;
    let checks = 0;
    const timer = window.setInterval(async () => {
      checks += 1;
      try {
        const response = await fetch(`/api/payments/cyzora?applicationId=${encodeURIComponent(applicationId)}`, { cache: "no-store" });
        const result = await response.json();
        if (!active || !response.ok || !result.payment) return;
        setPayment(result.payment);
        if (result.payment.status === "succeeded") {
          setMessage("Cyzora has confirmed your payment.");
          window.clearInterval(timer);
          router.refresh();
        } else if (result.payment.status === "failed") {
          setMessage("The payment did not complete. Check the phone and try again.");
          window.clearInterval(timer);
        } else if (checks >= 18) {
          setMessage("Still waiting for confirmation. Do not send another payment while this one is pending.");
          window.clearInterval(timer);
        }
      } catch {
        if (checks >= 18) window.clearInterval(timer);
      }
    }, 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [applicationId, payment?.status, router]);

  async function startPayment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/payments/cyzora", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ applicationId, phone }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not start the payment.");
      setPayment(result.payment ?? { status: "pending", amount: amountKes });
      setMessage(result.message ?? "Check your phone for the M-Pesa prompt.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Payment could not start.");
    } finally {
      setBusy(false);
    }
  }

  if (payment?.status === "succeeded") {
    return <div className="mt-3 rounded-xl border border-emerald-300/25 bg-emerald-300/[0.07] p-3">
      <p className="text-xs font-semibold text-emerald-200">Payment confirmed · KES {amountKes}</p>
      {payment.receipt_number && <p className="mt-1 text-xs text-white/60">M-Pesa receipt: {payment.receipt_number}</p>}
      <p className="mt-1 text-[11px] text-white/45">Your admission pass can now be issued once all documents are verified.</p>
    </div>;
  }

  return <form onSubmit={startPayment} className="mt-3 rounded-xl border border-white/10 bg-white/[0.035] p-3">
    <div className="flex items-center justify-between gap-2">
      <div><p className="text-xs font-semibold text-white/85">Admission processing fee</p><p className="mt-1 text-[11px] text-white/45">Secure M-Pesa payment via Cyzora</p></div>
      <b className="text-sm text-emerald-200">KES {amountKes.toLocaleString("en-KE")}</b>
    </div>
    <label className="mt-3 block text-[11px] text-white/55">M-Pesa phone number
      <input required value={phone} onChange={event => setPhone(event.target.value)} type="tel" inputMode="tel" placeholder="0712345678" className="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-white" />
    </label>
    <button disabled={busy || payment?.status === "pending"} className="mt-3 w-full rounded-lg bg-emerald-300 px-3 py-2.5 text-xs font-semibold text-[#07100d] disabled:cursor-not-allowed disabled:opacity-50">
      {busy ? "Starting secure payment…" : payment?.status === "pending" ? "Waiting for M-Pesa confirmation…" : "Pay with M-Pesa"}
    </button>
    {message && <p role="status" className="mt-2 text-[11px] leading-5 text-white/55">{message}</p>}
    {payment?.status === "pending" && <p className="mt-1 text-[10px] text-amber-200/80">A prompt may still be active. Do not retry until this attempt is resolved.</p>}
    <p className="mt-2 text-[10px] leading-4 text-white/35">ZeroQ only marks this as paid after Cyzora verifies the transaction. Returning from a payment page is not proof of payment.</p>
  </form>;
}
