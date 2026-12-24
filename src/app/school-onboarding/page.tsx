import Link from "next/link";
import { signUp } from "@/app/auth/actions";
import { ParentAuthShell } from "@/components/parent-auth-shell";

export default async function SchoolOnboardingPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const params = await searchParams;
  return (
    <ParentAuthShell
      eyebrow="SCHOOL PARTNERS"
      title="Bring your school onto ZeroQ."
      description="Create a representative account to begin. Our platform administrator verifies the school and assigns the approved school administrator access."
      footer={<>Already have a ZeroQ account? <Link href="/login">Sign in</Link> · <Link href="/">Back to home</Link></>}
    >
      {params.error && <p role="alert" className="parent-auth-alert">{params.error}</p>}
      <form action={signUp} className="parent-auth-form">
        <input type="hidden" name="accountType" value="school" />
        <label>School representative’s full name<input required minLength={2} maxLength={100} name="fullName" autoComplete="name" placeholder="Your full name" /></label>
        <label>Official work email<input required type="email" name="email" autoComplete="email" placeholder="name@school.ac.ke" /></label>
        <label>Phone number<input required type="tel" name="phone" autoComplete="tel" placeholder="07XX XXX XXX" /></label>
        <label>Create password<input required type="password" name="password" minLength={10} autoComplete="new-password" placeholder="At least 10 characters" /></label>
        <button type="submit">Create school representative account <span aria-hidden="true">→</span></button>
        <p className="parent-auth-note">Creating an account does not automatically grant school access. After email verification, ZeroQ’s platform administrator confirms your school and assigns your approved role.</p>
      </form>
    </ParentAuthShell>
  );
}
