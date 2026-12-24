import Link from "next/link";
import { signIn } from "@/app/auth/actions";
import { ArrowRight, GraduationCap, ShieldCheck } from "lucide-react";

function BrandMark() {
  return <span className="login-brandmark" aria-hidden="true"><svg viewBox="0 0 64 64" width="34" height="34"><defs><linearGradient id="login-metal" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f4fff8"/><stop offset=".5" stopColor="#a9c8b5"/><stop offset="1" stopColor="#39d353"/></linearGradient></defs><path d="M32 12 54 24 32 36 10 24 32 12Z" fill="#101b15" stroke="#e7f5eb" strokeWidth="2"/><circle cx="31" cy="37" r="17" fill="none" stroke="url(#login-metal)" strokeWidth="5"/><path d="M42 49 54 58" stroke="#39d353" strokeWidth="6" strokeLinecap="round"/><path d="M54 24v9" stroke="#d9a441" strokeWidth="2" strokeLinecap="round"/></svg></span>;
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const params = await searchParams;
  return <main className="login-shell parent-login">
    <div className="login-orbit login-orbit-a"/><div className="login-orbit login-orbit-b"/>
    <header className="login-header">
      <Link href="/" className="login-brand"><BrandMark/><span>Zero<span className="login-green">Q</span><small>POWERED BY ELIMUNOVA</small></span></Link>
      <nav className="login-tabs"><Link href="/">Home</Link><Link href="/track">Track</Link><Link href="/register">Register</Link></nav>
    </header>
    <div className="parent-login-wrap">
      <section className="login-card parent-login-card">
        <div className="login-card-icon"><ShieldCheck size={22}/></div>
        <p className="login-kicker">PARENT / GUARDIAN PORTAL</p>
        <h1>Welcome back.</h1>
        <p className="login-subtitle">Sign in to manage your learner’s admissions journey.</p>
        {params.error && <p role="alert" className="login-error">{params.error}</p>}
        <form action={signIn} className="login-form">
          <input type="hidden" name="next" value={params.next ?? "/dashboard"}/>
          <label>Email address<input required type="email" name="email" autoComplete="email" placeholder="you@example.com"/></label>
          <label>Password<input required type="password" name="password" autoComplete="current-password" placeholder="Enter your password"/></label>
          <div className="login-form-meta"><span><ShieldCheck size={13}/> Secure guardian access</span><Link href="/forgot-password">Forgot password?</Link></div>
          <button type="submit">Sign in <ArrowRight size={17}/></button>
        </form>
        <div className="login-divider"><span/> NEW TO ZEROQ? <span/></div>
        <Link href="/register" className="login-create">Create parent / guardian account <ArrowRight size={15}/></Link>
        <p className="login-foot">Learner records are only available to authorised guardians.</p>
      </section>
    </div>
    <footer className="login-footer"><span>© 2026 ZeroQ</span><span>Powered by ElimuNova</span><span>Secure admissions portal</span></footer>
  </main>;
}
