import Link from "next/link";
import { requestPasswordReset } from "@/app/auth/actions";
import { ParentAuthShell } from "@/components/parent-auth-shell";

export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ sent?: string; error?: string }> }) {
  const params = await searchParams;
  return (
    <ParentAuthShell
      eyebrow="ACCOUNT RECOVERY"
      title="Reset your password."
      description="Enter the email address linked to your ZeroQ account. We’ll send a secure reset link if an account exists."
      footer={<>Remembered your password? <Link href="/login">Back to sign in</Link></>}
    >
      {params.sent && <p role="status" className="parent-auth-success">If that account exists, a reset link has been requested. Check your inbox and spam folder.</p>}
      {params.error && <p role="alert" className="parent-auth-alert">{params.error}</p>}
      <form action={requestPasswordReset} className="parent-auth-form">
        <label>Email address<input required type="email" name="email" autoComplete="email" placeholder="name@example.com" /></label>
        <button type="submit">Send reset link <span aria-hidden="true">→</span></button>
      </form>
    </ParentAuthShell>
  );
}
