import Link from "next/link";
import { signIn } from "@/app/auth/actions";
import { ArrowLeft, ArrowRight, CheckCircle2, GraduationCap, LockKeyhole, ShieldCheck } from "lucide-react";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const params = await searchParams;
  return (
    <main className="login-shell">
      <div className="login-orbit login-orbit-a" />
      <div className="login-orbit login-orbit-b" />
      <header className="login-header">
        <Link href="/" className="login-brand">
          <span className="login-brandmark"><GraduationCap size={23}/></span>
          <span>Zero<span className="login-green">Q</span><small>POWERED BY ELIMUNOVA</small></span>
        </Link>
        <Link href="/" className="login-back"><ArrowLeft size={15}/> Back to home</Link>
      </header>

      <div className="login-layout">
        <section className="login-story">
          <div className="login-eyebrow"><span/> YOUR ADMISSIONS JOURNEY, IN ONE PLACE</div>
          <h1>Welcome back.<br/><em>Your next chapter awaits.</em></h1>
          <p>Sign in to continue managing learner details, school applications and admission updates.</p>
          <div className="login-benefits">
            <div><span><CheckCircle2 size={17}/></span><p><b>One learner journey</b><small>Keep applications and next steps together.</small></p></div>
            <div><span><ShieldCheck size={17}/></span><p><b>Protected access</b><small>Your account controls what you can see.</small></p></div>
            <div><span><LockKeyhole size={17}/></span><p><b>Secure sign-in</b><small>Sessions are managed through Supabase Auth.</small></p></div>
          </div>
          <div className="login-powered">ZEROQ <i/> SMART ADMISSIONS <i/> ELIMUNOVA</div>
        </section>

        <section className="login-card">
          <div className="login-card-icon"><LockKeyhole size={22}/></div>
          <p className="login-kicker">ZEROQ ACCOUNT</p>
          <h2>Sign in</h2>
          <p className="login-subtitle">Use the email and password linked to your account.</p>
          {params.error && <p role="alert" className="login-error">{params.error}</p>}
          <form action={signIn} className="login-form">
            <input type="hidden" name="next" value={params.next ?? "/dashboard"} />
            <label>Email address<input required type="email" name="email" autoComplete="email" placeholder="you@example.com" /></label>
            <label>Password<input required type="password" name="password" autoComplete="current-password" placeholder="Enter your password" /></label>
            <div className="login-form-meta"><span><ShieldCheck size={13}/> Secure account access</span><Link href="/forgot-password">Forgot password?</Link></div>
            <button type="submit">Continue to ZeroQ <ArrowRight size={17}/></button>
          </form>
          <div className="login-divider"><span/> NEW TO ZEROQ? <span/></div>
          <Link href="/register" className="login-create">Create a parent / guardian account <ArrowRight size={15}/></Link>
          <p className="login-foot">School and gate staff accounts are assigned by a ZeroQ administrator.</p>
        </section>
      </div>
      <footer className="login-footer"><span>© 2026 ZeroQ</span><span>Admissions, made clearer.</span><span>Demo environment</span></footer>
    </main>
  );
}
