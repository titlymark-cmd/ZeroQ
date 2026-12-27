-- ZeroQ browser-assisted OCR metadata and Cyzora transaction reconciliation.
-- OCR text itself is never persisted; only confidence and non-sensitive findings are stored.

alter table public.application_documents
  add column if not exists ocr_status text not null default 'not_scanned'
    check (ocr_status in ('not_scanned','scanned','manual_review','failed')),
  add column if not exists ocr_confidence numeric(5,2),
  add column if not exists ocr_findings jsonb not null default '[]'::jsonb,
  add column if not exists ocr_scanned_at timestamptz;

alter table public.payment_transactions
  add column if not exists provider_charge_id text,
  add column if not exists idempotency_key text,
  add column if not exists metadata jsonb not null default '{}'::jsonb;

create unique index if not exists payment_transactions_idempotency_key_uidx
  on public.payment_transactions(idempotency_key)
  where idempotency_key is not null;

create index if not exists payment_transactions_application_created_idx
  on public.payment_transactions(application_id, created_at desc);

create unique index if not exists payment_transactions_one_success_per_application_uidx
  on public.payment_transactions(application_id)
  where application_id is not null and status = 'succeeded';
