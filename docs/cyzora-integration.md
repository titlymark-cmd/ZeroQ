# Cyzora Pay integration

Status: implemented on this feature branch; latest Cloudflare build passed, but not yet deployed or verified against Cyzora sandbox. The production Worker still needs `CYZORA_SECRET_KEY` and `CYZORA_WEBHOOK_SECRET` configured before payment tests can pass.

## What is implemented

### 1. M-Pesa STK push

Parent-facing API:

- `POST /api/payments/cyzora/charge`
- Body: `{ "applicationId": "...", "phone": "0712345678" }` for admission fee, or `{ "orderId": "...", "phone": "0712345678" }` for Campus Market.
- Optional `network`: `mpesa`, `airtel` or `tkash`; defaults to `mpesa`.
- The server validates parent ownership and amount, creates/reuses a local payment row and calls Cyzora `POST /charges`.
- Cyzora amount is integer cents. KSh 200 is sent as `20000`.
- Each local payment has a stable `Idempotency-Key`; a retry reuses it. A 409, 429 or 503 is retried once with the same idempotency key (honouring a numeric `Retry-After` header when supplied). If it remains pending, the dashboard offers a safe retry of the same local attempt; a non-retryable 4xx marks the attempt failed so a new attempt can be created.

### 2. Hosted checkout

Parent-facing API:

- `POST /api/payments/cyzora/checkout`
- Same body as STK: exactly one `applicationId` or `orderId`; optional `phone`.
- Server calls `POST /transactions/initialize` with amount in cents, idempotency key, metadata, HTTPS callback and cancel URLs.
- The API returns `checkoutUrl`; the parent dashboard redirects the browser to it.
- Checkout URLs are accepted only over HTTPS from `checkout.cyzora.co.ke`.
- Callback endpoint: `GET /api/payments/cyzora/callback?reference=...`. The query-string status is ignored. The server calls `GET /transactions/verify/{reference}` and updates the local payment only when Cyzora reports `succeeded` and the amount/currency match.
- A customer returning with `?status=success` is never sufficient proof of payment.

### 3. Verification and status

- `POST /api/payments/cyzora/verify` with `{ "reference": "..." }` calls `GET /charges/{id}` for STK transactions and `GET /transactions/verify/{reference}` for hosted checkout sessions.
- Parents can verify/read only their own payment; platform admins can verify any local payment.
- `GET /api/payments/cyzora/status?applicationId=...` or `?orderId=...` reads the parent's own local payment state.

### 4. Payouts

Platform-admin-only server endpoints:

- `GET /api/payments/cyzora/wallets` — reads live Collections/Payouts balances and `api_payout_wallet`.
- `GET /api/payments/cyzora/payouts/fee-preview?amount=3000&wallet=collections&destination=mobile` — retrieves the current fee from Cyzora. Amount is cents.
- `POST /api/payments/cyzora/payouts` — sends a payout. Requires an `Idempotency-Key` header, `amount` in cents (minimum 3000 and a multiple of 100), destination details, `confirmFee: true` and `confirmedFeeCents` from the latest preview.
- `GET /api/payments/cyzora/payouts?idempotencyKey=...` — reads the local payout state.
- `GET /api/payments/cyzora/payout-banks` — returns Cyzora's current bank codes for bank payout forms.

Supported destinations are mobile, till, paybill, bank and an already saved channel ID. The endpoint never stores full phone numbers, bank account numbers or paybill account references in the local payout audit table; it stores a masked destination hint and a request fingerprint. A live payout still requires the business to be verified, and direct destinations may require the account owner to enable API payouts in Cyzora settings. The endpoint is restricted to platform admins because a secret key can move money.

### 5. Webhooks

- URL: `POST /api/payments/cyzora/webhook`
- Verifies `X-Cyzora-Signature` using HMAC-SHA256 over the exact raw request bytes before parsing JSON; comparison is constant-time.
- Requires `X-Cyzora-Event` and checks it matches the JSON `event` field.
- `charge.succeeded`: verifies the local payment metadata, account reference, KES currency and exact amount, then idempotently marks the payment paid. For Campus Market, it updates the order payment state and appends a payment event. For admission fees, the migration's database trigger accrues the KSh 20 school share only after the application is accepted.
- `charge.failed`: a `retryable: true` event leaves the checkout pending; otherwise the local payment/order is marked failed.
- `charge.expired`: marks an unpaid checkout as failed locally.
- `payout.paid` and `payout.failed`: update the local payout audit record.
- `webhook.test` is acknowledged.
- `direct_payment.*` events are acknowledged but ignored: ZeroQ has not enabled direct-to-merchant payments.

The webhook handler returns a 2xx only after the relevant database updates succeed, allowing Cyzora to retry failed deliveries.

## Environment

Use local `.env.local` for local development. Never commit real values.

```dotenv
NEXT_PUBLIC_SITE_URL=https://zeroq.titlymark.workers.dev
CYZORA_API_BASE_URL=https://api.cyzora.co.ke/api/v1
CYZORA_SECRET_KEY=sk_test_REPLACE_WITH_TEST_SECRET
CYZORA_WEBHOOK_SECRET=whsec_REPLACE_WITH_WEBHOOK_SECRET
```

The existing Supabase server credentials must also be set:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` or the project's existing server-side `SUPABASE_SECRET_KEY`

Never use a `pk_` public key as the server API credential. The hosted redirect flow in this implementation uses the secret key server-side; no public key is required in the browser.

## Cyzora dashboard configuration

1. Create a **Test secret key** beginning with `sk_test_` under API keys.
2. Add the deployed HTTPS ZeroQ hostname to the key's allowed redirect domains.
3. Add this webhook URL under Webhooks: `https://zeroq.titlymark.workers.dev/api/payments/cyzora/webhook`.
4. Copy the `whsec_...` signing secret when Cyzora creates it and save it as `CYZORA_WEBHOOK_SECRET`.
5. Store `CYZORA_SECRET_KEY` and `CYZORA_WEBHOOK_SECRET` as server-side Cloudflare Worker secrets. Do not put them in `NEXT_PUBLIC_*` variables or GitHub.
6. Use **Send test** on the Webhooks page and confirm that the handler acknowledges `webhook.test`.
7. For live payouts, complete Cyzora business verification. If paying direct destinations, enable API payouts to raw destinations in the dashboard. Saved channels must be verified.

The callback URL generated by the app is `https://YOUR_ZEROQ_HOST/api/payments/cyzora/callback`; the cancel URL is `https://YOUR_ZEROQ_HOST/dashboard?payment=cancelled`. Both use the configured `NEXT_PUBLIC_SITE_URL` and must meet Cyzora's HTTPS/redirect-domain rules.

## End-to-end sandbox tests

Use a test key only. Cyzora test mode does not move real money.

### STK push

1. Sign in as a parent with an application eligible for the KSh 200 fee.
2. Enter one of the following test numbers and select **Send M-Pesa prompt**:
   - `254700000001` — succeeds.
   - `254700000002` — fails for insufficient balance.
   - `254700000003` — customer cancels.
   - `254700000004` — times out.
3. Confirm the browser displays pending until a verified webhook arrives.
4. Repeat a request with the same local payment row and confirm the same idempotency key is reused rather than sending a second prompt.

### Hosted checkout

1. From the parent dashboard, select **Continue to secure Cyzora checkout**.
2. Confirm the server returns a Cyzora checkout URL and the browser redirects to `checkout.cyzora.co.ke`.
3. Complete the test payment with `254700000001`.
4. Confirm the callback invokes the server-side verify endpoint and only a `succeeded` verification marks the payment/order paid.
5. Repeat with the failure, cancellation and timeout test numbers.
6. Manually visit the callback with `?status=success` but without a real successful Cyzora transaction; it must not mark anything paid.

### Webhook integrity and idempotency

1. Use Cyzora's **Send test** action.
2. Send a request with a modified body/signature; expect HTTP 401.
3. Deliver the same valid `charge.succeeded` event twice; expect one payment state transition and one marketplace order payment event.
4. Test a wrong amount or currency; it must not mark the local order paid.
5. Deliver `charge.failed` with `retryable: true`; the checkout remains pending.

### Payouts

1. Use the test secret key. Test payouts are simulated and do not move money.
2. Sign in with a platform-admin account.
3. Read `GET /api/payments/cyzora/wallets`.
4. Preview a fee, for example `GET /api/payments/cyzora/payouts/fee-preview?amount=3000&wallet=collections&destination=mobile`.
5. Submit the exact returned fee in `confirmedFeeCents`, set `confirmFee: true`, and use a unique `Idempotency-Key` header.
6. Confirm the payout record updates from processing/requested to paid or failed through the signed payout webhook.
7. Repeat with the same idempotency key and same request; confirm it does not send a second payout. Reusing that key with different details must return 409.

## Related release rules

- The admission settlement share is 10% of KSh 200 (KSh 20), accrued only after a verified successful payment and accepted application.
- Campus Market's total commission is 5% of eligible net goods subtotal. The school/ZeroQ split must be explicitly set on each partnership; there is no automatic default split.
- The KSh 1,000 vendor partnership fee beneficiary and settlement flow remain to be explicitly agreed and implemented.

## Not implemented in this scope

- Cyzora direct payments to a merchant's own Till/Paybill (`/direct/payments`) and channel management. Those are a separate collection flow that bypasses the Cyzora wallet; ZeroQ is not currently using them.
- Popup checkout (`inline.js`). The current parent dashboard uses hosted checkout redirect plus STK push.
- Vendor partnership fee collection and automatic vendor/school settlement payouts. The order checkout can collect Campus Market orders, but payout settlement policies and reconciliation need a separate reviewed workflow.
- No real payout has been sent, no live key has been added, no production database migration has been applied, and no Cloudflare Worker deployment has been made.
