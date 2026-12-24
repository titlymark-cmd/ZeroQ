import Link from "next/link";
import { signIn } from "@/app/auth/actions";
import { ParentAuthShell } from "@/components/parent-auth-shell";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const params = await searchParams;
  return (
    <ParentAuthShell
      eyebrow="WELCOME BACK"
      title="Your ZeroQ workspace."
      description="Secure sign-in for the platform administrator and approved school teams."
      footer={<>First-time platform setup? <Link href="/setup/first-admin">Activate the authorised admin account</Link> · <Link href="/">Back to ZeroQ</Link></>}
    >
      {params.error && <p role="alert" className="parent-auth-alert">{params.error}</p>}
      <form action={signIn} className="parent-auth-form">
        <input type="hidden" name="next" value={params.next ?? "/dashboard"} />
        <label>Email address<input required type="email" name="email" autoComplete="email" placeholder="name@example.com" /></label>
        <label>Password<input required type="password" name="password" autoComplete="current-password" placeholder="Enter your password" /></label>
        <div className="parent-auth-links"><Link href="/forgot-password">Forgot password?</Link></div>
        <button type="submit">Sign in to your account <span aria-hidden="true">→</span></button>
      </form>
    </ParentAuthShell>
  );
}
