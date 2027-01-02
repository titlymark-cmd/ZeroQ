# ZeroQ Supabase setup

ZeroQ is hosted on **Cloudflare Workers** and uses this dedicated Supabase project for its database, authentication and private document storage.

## Project connection

- Supabase project: `Zeroq`
- Project URL: `https://fibtktwjqygappapgwdq.supabase.co`
- Apply migrations in `supabase/migrations` in timestamp order. Do not reset or recreate the existing production database.
- Configure Supabase Auth email confirmation, password recovery and the allowed redirect URLs for the Cloudflare production hostname.
- Create the first platform administrator only through the trusted server-side bootstrap process. Never allow public signup to choose privileged roles.

## Cloudflare Worker configuration

Set the following Worker variables/secrets on the `zeroq` Worker:

| Name | Type | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | Variable | `https://zeroq.titlymark.workers.dev` (replace if a custom production hostname is configured) |
| `NEXT_PUBLIC_SUPABASE_URL` | Variable or secret | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Secret | Supabase browser-safe publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret | Server-only privileged database access; never expose to the browser |
| `MOBILESASA_API_KEY` | Secret | Guardian OTP SMS delivery |
| `MOBILESASA_SENDER_ID` | Variable | Optional approved MobileSasa sender ID |
| `ZEROQ_QR_SIGNING_SECRET` | Secret | QR/admission-pass signing, if enabled by the deployed code |

Copy `.env.example` only for local development. Never commit real credentials.

## Current product scope

The active workflow covers learner registration, guardian consent and MobileSasa OTP, school directory, parent accounts, applications, private document uploads, school review, reporting appointments and QR admission passes. Payments remain out of scope until the official provider contract, callback signature, idempotency and reconciliation have been verified.

## Before production use

- Review all RLS policies against the actual school operating model.
- Configure Supabase Auth email/SMS provider and recovery templates with the production Cloudflare URL.
- Configure storage lifecycle, backup, retention and access logs.
- Add rate limits and abuse monitoring to public endpoints.
- Test parent, school admin, teacher and gate officer accounts separately with test learner data before importing real learner records.
