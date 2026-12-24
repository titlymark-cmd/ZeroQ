# ZeroQ Supabase setup

1. Create a **new Supabase project dedicated to ZeroQ**. Do not reuse a project from another product.
2. Apply migrations in `supabase/migrations` in timestamp order using the Supabase SQL editor or the connected Supabase project tools.
3. Configure `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in Vercel Preview and Production. The code accepts the legacy anon key as a fallback, but the publishable key is preferred. Keep service-role and webhook secrets server-only.
4. Enable email confirmation and configure the production site URL plus allowed redirect URLs.
5. Create the first platform administrator through a trusted server-side/admin process. Never allow public signup to choose privileged roles.
6. Test parent, school admin, teacher, and gate officer accounts separately before importing real learner records.

The initial migration creates the core admissions schema, role helpers, row-level security, and a private document bucket. It does not create real school records, admit learners, configure payments, or turn on live QR issuance by itself.

## Required environment variables

Copy `.env.example` to the hosting provider's environment settings. Never commit real keys.

## Before production

- Review all RLS policies against the actual school operating model.
- Configure Supabase Auth email/SMS provider and recovery templates.
- Configure storage lifecycle, backup, retention, and access logs.
- Add rate limits and abuse monitoring to all public endpoints.
- Verify payment provider API docs, callback signatures, idempotency and reconciliation before accepting money.
- Use test learner data until security and operational checks pass.
