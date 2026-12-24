import Link from "next/link";
import { signUp } from "@/app/auth/actions";
import { ParentAuthShell } from "@/components/parent-auth-shell";

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const params = await searchParams;
  return (
    <ParentAuthShell
      eyebrow="GET STARTED"
      title="Create your guardian account."
      description="Use your own details. You can add and manage more than one learner from this account."
      footer={<>Already have an account? <Link href="/login">Sign in</Link> · <Link href="/school-onboarding">School staff?</Link></>}
    >
      {params.error && <p role="alert" className="parent-auth-alert">{params.error}</p>}
      <form action={signUp} className="parent-auth-form">
        <label>Full name<input required minLength={2} maxLength={100} name="fullName" autoComplete="name" placeholder="Your full name" /></label>
        <label>Email address<input required type="email" name="email" autoComplete="email" placeholder="name@example.com" /></label>
        <label>Phone number <span className="parent-auth-optional">Optional</span><input type="tel" name="phone" autoComplete="tel" placeholder="07XX XXX XXX" /></label>
        <label>Password<input required type="password" name="password" minLength={10} autoComplete="new-password" placeholder="At least 10 characters" /></label>
        <button type="submit">Create guardian account <span aria-hidden="true">→</span></button>
        <p className="parent-auth-note">Your account keeps your learners’ details and admission updates together.</p>
      </form>
    </ParentAuthShell>
  );
}
