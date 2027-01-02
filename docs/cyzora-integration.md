# ZeroQ Cyzora M-Pesa Integration

Status: implementation on feature branch; not yet deployed or tested against Cyzora.

## Flow

1. An authenticated parent starts the KSh 200 admission processing fee from the parent dashboard.
2. `POST /api/payments/cyzora/charge` verifies that the application belongs to the signed-in parent and creates/reuses a pending payment transaction.
3. The server calls Cyzora `POST /api/v1/charges` with amount `20000` (KES cents), an idempotency key derived from the payment transaction ID, and transaction metadata.
4. The parent approves the M-Pesa prompt.
5. Cyzora posts to `POST /api/payments/cyzora/webhook`. The handler validates the HMAC-SHA256 signature against the raw request body before parsing JSON, checks KES amount and status, then records the verified payment.
6. A successful KSh 200 payment accrues KSh 20 (10%) to the admitting school only once the application is also accepted. A database trigger handles either order of events (payment first or acceptance first) and prevents duplicate settlement entries. This replaces the former 20% school share. Settlement is accrued for reconciliation; this code does not automatically pay the school.
7. The parent dashboard polls `GET /api/payments/cyzora/status` and displays the verified status/receipt. Browser redirects or client-side success callbacks are not treated as proof of payment.

## Server environment

Local development: set these in an ignored `.env.local` file. Never commit real values.

- `CYZORA_API_BASE_URL=https://api.cyzora.co.ke/api/v1`
- `CYZORA_SECRET_KEY=sk_test_...` for sandbox; use `sk_live_...` only after testing.
- `CYZORA_WEBHOOK_SECRET=whsec_...`
- `SUPABASE_SERVICE_ROLE_KEY=...` is server-only and is already part of the app's server environment.
- `NEXT_PUBLIC_SUPABASE_URL` and the publishable key must also be configured.

## Cyzora dashboard setup

1. Create a **Test** API key first.
2. Add a webhook with this URL: `https://zeroq.titlymark.workers.dev/api/payments/cyzora/webhook` (use the actual production hostname if it differs).
3. Copy the webhook signing secret once and store it as `CYZORA_WEBHOOK_SECRET`.
4. Keep the secret API key as `CYZORA_SECRET_KEY`; do not use a public key for server calls.
5. Ensure the API key's allowed redirect domains are not relevant for this STK-push-only flow; no hosted-checkout redirect is used here.
6. Use the dashboard's **Send test** webhook action after setting the signing secret.

For Cloudflare, configure the secrets in the ZeroQ Worker environment's Variables and Secrets settings. Do not commit the values to GitHub or send them in chat. The current feature branch is not deployed. Adding/updating a Worker secret through Wrangler can create and deploy a new Worker version, so do not do that until a deployment is explicitly approved.

## Sandbox test cases

Use a Cyzora test secret key and these test phone numbers:

| Phone | Expected outcome |
|---|---|
| `254700000001` | Succeeds |
| `254700000002` | Fails: insufficient balance |
| `254700000003` | Customer cancels |
| `254700000004` | Times out |

Expected checks:
- One request creates one payment transaction and one STK prompt; retries reuse the same Cyzora idempotency key.
- A forged or invalid webhook signature returns HTTP 401.
- A valid test success with the wrong amount/currency is rejected.
- A verified KSh 200 success plus an accepted application creates one KSh 20 school settlement row.
- Duplicate success webhooks do not create duplicate school settlement entries.
- Failed/expired events never create an admission settlement.
- A parent cannot initiate or read another parent's application payment.

## Important boundaries

- No real key values are stored in this repository.
- No production secrets have been changed.
- No database migration has been applied to the live Supabase project.
- No Cloudflare Worker deployment has been made.
- The admission settlement is an accrual record, not a bank/M-Pesa payout. Actual school disbursement and reconciliation workflow still needs implementation.
- Campus Market checkout, vendor KSh 1,000 fee collection and vendor settlement are not wired to Cyzora yet; this integration currently covers the KSh 200 admission fee only.
