-- Mex AI document review metadata. OCR extracts only verification fields; original files remain in private storage.
alter table public.application_documents
  add column if not exists ocr_status text not null default 'not_scanned'
    check (ocr_status in ('not_scanned','processing','scanned','flagged','failed')),
  add column if not exists ocr_confidence numeric(5,2),
  add column if not exists ocr_findings jsonb not null default '[]'::jsonb,
  add column if not exists ocr_summary text,
  add column if not exists ocr_scanned_at timestamptz,
  add column if not exists ocr_duration_ms integer;
create index if not exists application_documents_ocr_review_idx
  on public.application_documents(status, ocr_status, created_at desc);
