"use client";

import { useActionState, useState } from "react";
import { signIn } from "@/app/auth/actions";

const initialState: { error?: string } = {};

export function LoginForm({ next }: { next: string }) {
  const [state, formAction, pending] = useActionState(signIn, initialState);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  return (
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
  );
}
