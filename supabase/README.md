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


## Migration history reconciliation warning (2027-01-02)

The live database currently reports 61 applied migration records. The repository currently contains 45 migration files after adding the bootstrap-allowlist RLS hardening and server-only guardian-contact RPC migrations. The two histories are not yet aligned: 26 applied database versions have no file with the same timestamp in this repository, and 11 repository migration versions are not recorded as applied in the database.

Several entries appear to represent renamed or re-timestamped migrations (for example, the guardian-consent and rules-verification sequences). Do not run `supabase db push`, replay unmatched files, reset the database, or mark migrations as applied merely to silence the mismatch. First recover the original SQL for database-only versions and compare it with the repository's replacement files and the live schema. Only then create a deliberate reconciliation migration or restore the missing historical files.

The migrations `20270102001851_enable_rls_on_platform_admin_bootstrap_allowlist.sql` and `20270102002108_secure_guardian_contact_rpc_for_server_only.sql` are already applied to the live database and are now included in this repository branch.
