"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { signIn } from "@/app/auth/actions";
import { createClient } from "@/lib/supabase/client";

const initialState: { error?: string } = {};

function normalizeKenyanPhone(value: string) {
  const digits = value.replace(/\D/g, "");
  if (digits.startsWith("254") && digits.length === 12) return `+${digits}`;
  if (digits.startsWith("0") && digits.length === 10) return `+254${digits.slice(1)}`;
  if (digits.length === 9) return `+254${digits}`;
  return null;
}

export function LoginForm({ next }: { next: string }) {
  const [state, formAction, pending] = useActionState(signIn, initialState);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"email" | "phone">("email");
  const [phone, setPhone] = useState("");
  const [phoneE164, setPhoneE164] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otpPending, setOtpPending] = useState(false);
  const [otpError, setOtpError] = useState("");
  const router = useRouter();

  async function sendPhoneCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setOtpError("");
    const normalized = normalizeKenyanPhone(phone);
    if (!normalized) {
      setOtpError("Enter a valid Kenyan mobile number, such as 0712345678.");
      return;
    }
    setOtpPending(true);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOtp({
      phone: normalized,
      options: { shouldCreateUser: false },
    });
    setOtpPending(false);
    if (error) {
      setOtpError("We could not send a sign-in code. Check that Supabase Auth phone OTP is configured and that this number belongs to a guardian account. " + error.message);
      return;
    }
    setPhoneE164(normalized);
    setOtpSent(true);
  }

  async function verifyPhoneCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setOtpError("");
    if (!/^\d{6}$/.test(otp)) {
      setOtpError("Enter the six-digit code sent to your phone.");
      return;
    }
    setOtpPending(true);
    const supabase = createClient();
    const { error } = await supabase.auth.verifyOtp({ phone: phoneE164, token: otp, type: "sms" });
    setOtpPending(false);
    if (error) {
      setOtpError("That code could not be verified. Check it and try again.");
      return;
    }
    const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
    router.replace(safeNext);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <div className="flex rounded-xl border border-white/10 bg-black/20 p-1">
        <button type="button" onClick={() => { setMode("email"); setOtpError(""); }} className={`flex-1 rounded-lg px-3 py-2 text-xs font-semibold transition ${mode === "email" ? "bg-emerald-300 text-[#07100d]" : "text-white/55 hover:text-white"}`}>Email & password</button>
        <button type="button" onClick={() => { setMode("phone"); setOtpError(""); }} className={`flex-1 rounded-lg px-3 py-2 text-xs font-semibold transition ${mode === "phone" ? "bg-emerald-300 text-[#07100d]" : "text-white/55 hover:text-white"}`}>Guardian phone OTP</button>
      </div>

      {mode === "email" ? (
        <form action={formAction} className={state.error ? "parent-auth-form login-shake" : "parent-auth-form"}>
          <input type="hidden" name="next" value={next} />
          <label>Email address<input required type="email" name="email" autoComplete="email" placeholder="name@example.com" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
          <label>Password<input required type="password" name="password" autoComplete="current-password" placeholder="Enter your password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
          {state.error && <p role="alert" className="parent-auth-alert login-inline-error">{state.error}</p>}
          <div className="parent-auth-links"><a href="/forgot-password">Forgot password?</a></div>
          <button type="submit" disabled={pending}>
            {pending ? "Signing in…" : "Sign in to your account"} <span aria-hidden="true">→</span>
          </button>
        </form>
      ) : (
        <form onSubmit={otpSent ? verifyPhoneCode : sendPhoneCode} className="parent-auth-form space-y-4">
          {!otpSent ? <>
            <label>Guardian mobile number<input required type="tel" autoComplete="tel" placeholder="0712345678" value={phone} onChange={event => setPhone(event.target.value)} /></label>
            <p className="text-xs leading-5 text-white/45">Use the same number that completed guardian verification for the learner. Student accounts are not created.</p>
            <button type="submit" disabled={otpPending}>{otpPending ? "Sending code…" : "Send sign-in code"} <span aria-hidden="true">→</span></button>
          </> : <>
            <p className="text-xs leading-5 text-white/55">A sign-in code was sent to <b className="text-white">{phoneE164}</b>.</p>
            <label>Six-digit code<input required inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="Enter OTP" value={otp} onChange={event => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))} /></label>
            <button type="submit" disabled={otpPending || otp.length !== 6}>{otpPending ? "Verifying…" : "Verify and open parent portal"} <span aria-hidden="true">→</span></button>
            <button type="button" className="w-full border-0 bg-transparent px-2 py-2 text-xs font-semibold text-emerald-200" onClick={() => { setOtpSent(false); setOtp(""); setOtpError(""); }} disabled={otpPending}>Use a different phone</button>
          </>}
          {otpError && <p role="alert" className="parent-auth-alert login-inline-error">{otpError}</p>}
        </form>
      )}
    </div>
  );
}
