import Link from "next/link";
import { ParentAuthShell } from "@/components/parent-auth-shell";
import { LoginForm } from "@/components/login-form";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const params = await searchParams;
  return (
    <ParentAuthShell
      eyebrow="WELCOME BACK"
      title="Your ZeroQ workspace."
      description="Secure sign-in for the platform administrator and approved school teams."
      footer={<><Link href="/">Back to ZeroQ</Link></>}
    >
      <LoginForm next={params.next ?? "/dashboard"} />
    </ParentAuthShell>
  );
}
