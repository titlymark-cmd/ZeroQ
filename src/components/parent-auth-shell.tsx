import Link from "next/link";
import type { ReactNode } from "react";

type Props = {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
  footer: ReactNode;
};

export function ParentAuthShell({ eyebrow, title, description, children, footer }: Props) {
  return (
    <main className="parent-auth-page">
      <div className="parent-auth-glow" aria-hidden="true" />
      <section className="parent-auth-card">
        <header className="parent-auth-header">
          <Link href="/" className="brand auth-brand" aria-label="ZeroQ home">
            <span className="brand-symbol"><img src="/images/zeroq-icon.webp" alt="" /></span>
            <span className="brand-word">Zero<span>Q</span><small>ADMISSIONS, MADE CLEAR</small></span>
          </Link>
          <span className="parent-auth-tag">PARENT & GUARDIAN PORTAL</span>
        </header>
        <div className="parent-auth-intro">
          <p className="eyebrow">{eyebrow}</p>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        {children}
        <footer className="parent-auth-footer">{footer}</footer>
      </section>
      <p className="parent-auth-caption">One secure account. Every learner. One clear journey.</p>
    </main>
  );
}
