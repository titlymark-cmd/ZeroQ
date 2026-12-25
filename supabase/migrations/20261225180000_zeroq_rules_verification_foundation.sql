-- Rules-based verification foundation. AI/OCR can be connected later.
create table if not exists public.zeroq_verification_criteria (
 id uuid primary key default gen_random_uuid(),
 school_id uuid references public.schools(id) on delete cascade,
 required_document_types text[] not null default '{}',
 allowed_mime_types text[] not null default array['application/pdf','image/jpeg','image/png'],
 max_file_size_bytes bigint not null default 10485760 check (max_file_size_bytes between 1024 and 10485760),
 require_guardian_consent boolean not null default true,
 active boolean not null default true,
 updated_by uuid references public.profiles(id),
 updated_at timestamptz not null default now(),
 unique(school_id)
);
insert into public.zeroq_verification_criteria(school_id,required_document_types)
values(null,array['Birth Certificate','KJSEA Assessment Report'])
on conflict (school_id) do nothing;
alter table public.applications
 add column if not exists verification_status text not null default 'not_run'
 check (verification_status in ('not_run','processing','provisionally_verified','flagged','manual_review','school_confirmed')),
 add column if not exists reserved_admission_number text,
 add column if not exists admission_number text,
 add column if not exists stream_name text,
 add column if not exists verified_at timestamptz;
create table if not exists public.zeroq_verification_runs (
 id uuid primary key default gen_random_uuid(),
 application_id uuid not null unique references public.applications(id) on delete cascade,
 engine_version text not null default 'rules-v1',
 outcome text not null check (outcome in ('provisionally_verified','flagged','manual_review')),
 findings jsonb not null default '[]'::jsonb,
 student_message text not null,
 processed_at timestamptz not null default now()
);
alter table public.zeroq_verification_criteria enable row level security;
alter table public.zeroq_verification_runs enable row level security;
drop policy if exists "zeroq criteria read scoped" on public.zeroq_verification_criteria;
create policy "zeroq criteria read scoped" on public.zeroq_verification_criteria for select to authenticated using (
 (school_id is null and zeroq_private.is_platform_admin()) or
 (school_id is not null and (zeroq_private.is_platform_admin() or zeroq_private.is_school_staff(school_id,array['school_admin']::public.app_role[])))
);
drop policy if exists "zeroq criteria manage scoped" on public.zeroq_verification_criteria;
create policy "zeroq criteria manage scoped" on public.zeroq_verification_criteria for all to authenticated using (
 zeroq_private.is_platform_admin() or (school_id is not null and zeroq_private.is_school_staff(school_id,array['school_admin']::public.app_role[]))
) with check (
 zeroq_private.is_platform_admin() or (school_id is not null and zeroq_private.is_school_staff(school_id,array['school_admin']::public.app_role[]))
);
drop policy if exists "zeroq verification results read scoped" on public.zeroq_verification_runs;
create policy "zeroq verification results read scoped" on public.zeroq_verification_runs for select to authenticated using (
 zeroq_private.is_platform_admin()
 or exists(select 1 from public.applications a where a.id=application_id and zeroq_private.is_school_staff(a.school_id,array['school_admin']::public.app_role[]))
 or exists(select 1 from public.applications a join public.learners l on l.id=a.learner_id where a.id=application_id and l.parent_id=auth.uid())
);
