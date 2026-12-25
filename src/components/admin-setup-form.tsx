"use client";
import { useActionState } from "react";
import { completeAdminSetup } from "@/app/admin-setup/actions";
const initialState: { error?: string } = {};
export function AdminSetupForm({ token, allowedEmail }: { token: string; allowedEmail: string }) {
  const [state, action, pending] = useActionState(completeAdminSetup, initialState);
  return <form action={action} className="parent-auth-form">
    <input type="hidden" name="setupToken" value={token} />
    <label>Administrator full name<input required name="fullName" autoComplete="name" placeholder="Your full name" maxLength={100} /></label>
    <label>Authorised email address<input required type="email" name="email" autoComplete="email" value={allowedEmail} readOnly /></label>
    <label>Phone number (optional)<input name="phone" type="tel" autoComplete="tel" placeholder="+254 7XX XXX XXX" maxLength={24} /></label>
    <label>Create a new password<input required type="password" name="password" autoComplete="new-password" minLength={12} maxLength={128} placeholder="At least 12 characters" /></label>
    <label>Confirm new password<input required type="password" name="confirmPassword" autoComplete="new-password" minLength={12} maxLength={128} placeholder="Enter the same password again" /></label>
    {state.error && <p role="alert" className="parent-auth-alert login-inline-error">{state.error}</p>}
    <p className="admin-setup-note">This is a one-time administrator activation. The setup page closes automatically after your account is activated.</p>
    <button type="submit" disabled={pending}>{pending ? "Securing your administrator account…" : "Create administrator account"} <span aria-hidden="true">→</span></button>
  </form>;
}
