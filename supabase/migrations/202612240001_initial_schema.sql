-- ZeroQ initial schema. Apply to a NEW, dedicated Supabase project.
create extension if not exists pgcrypto;

do $$ begin
  create type public.app_role as enum ('parent','learner','school_admin','teacher','gate_officer','platform_admin');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.application_status as enum ('draft','submitted','under_review','needs_correction','accepted','waitlisted','rejected','withdrawn');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.document_status as enum ('pending','verified','rejected');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.pass_status as enum ('active','revoked','expired');
exception when duplicate_object then null; end $$;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  phone text,
  role public.app_role not null default 'parent',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.schools (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  school_code text unique,
  county text,
  sub_county text,
  address text,
  contact_email text,
  contact_phone text,
  website_url text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.school_staff (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role public.app_role not null check (role in ('school_admin','teacher','gate_officer')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (school_id,user_id)
);

create table if not exists public.admissions_periods (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  academic_year text not null,
  opens_at timestamptz,
  closes_at timestamptz,
  status text not null default 'draft' check (status in ('draft','open','closed')),
  created_at timestamptz not null default now()
);

create table if not exists public.learners (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid not null references public.profiles(id) on delete restrict,
  first_name text not null,
  middle_name text,
  last_name text not null,
  date_of_birth date,
  gender text check (gender in ('female','male','other','prefer_not_to_say')),
  upi_number text,
  current_school text,
  county text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.applications (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references public.learners(id) on delete restrict,
  admissions_period_id uuid not null references public.admissions_periods(id) on delete restrict,
  school_id uuid not null references public.schools(id) on delete restrict,
  status public.application_status not null default 'draft',
  application_number text unique,
  submitted_at timestamptz,
  decision_at timestamptz,
  decision_note text,
  reviewed_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (learner_id, admissions_period_id, school_id)
);

create table if not exists public.application_documents (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete cascade,
  document_type text not null,
  storage_path text not null unique,
  original_filename text,
  mime_type text,
  file_size_bytes bigint check (file_size_bytes is null or file_size_bytes <= 10485760),
  status public.document_status not null default 'pending',
  review_note text,
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.admission_passes (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null unique references public.applications(id) on delete cascade,
  token_hash text not null unique,
  status public.pass_status not null default 'active',
  expires_at timestamptz,
  revoked_at timestamptz,
  issued_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists public.gate_scan_logs (
  id uuid primary key default gen_random_uuid(),
  pass_id uuid references public.admission_passes(id) on delete set null,
  school_id uuid not null references public.schools(id) on delete restrict,
  scanned_by uuid not null references public.profiles(id) on delete restrict,
  outcome text not null check (outcome in ('valid','invalid','revoked','expired','wrong_school')),
  scanned_at timestamptz not null default now()
);

create table if not exists public.payment_transactions (
  id uuid primary key default gen_random_uuid(),
  application_id uuid references public.applications(id) on delete set null,
  payer_id uuid not null references public.profiles(id) on delete restrict,
  provider text not null default 'cyzora',
  provider_reference text unique,
  amount numeric(12,2) not null check (amount >= 0),
  currency text not null default 'KES',
  status text not null default 'pending' check (status in ('pending','succeeded','failed','reversed')),
  receipt_number text,
  verified_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_learners_parent on public.learners(parent_id);
create index if not exists idx_applications_school_status on public.applications(school_id,status);
create index if not exists idx_applications_learner on public.applications(learner_id);
create index if not exists idx_documents_application on public.application_documents(application_id);
create index if not exists idx_scan_logs_school_time on public.gate_scan_logs(school_id,scanned_at desc);
create index if not exists idx_audit_logs_entity on public.audit_logs(entity_type,entity_id);

create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'platform_admin') $$;

create or replace function public.is_school_staff(target_school uuid, allowed_roles public.app_role[] default array['school_admin','teacher','gate_officer']::public.app_role[])
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.school_staff ss where ss.school_id = target_school and ss.user_id = auth.uid() and ss.active and ss.role = any(allowed_roles)) $$;

create or replace function public.can_access_application(target_application uuid)
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.applications a
    join public.learners l on l.id = a.learner_id
    where a.id = target_application
      and (l.parent_id = auth.uid() or public.is_platform_admin() or public.is_school_staff(a.school_id))
  )
$$;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles(id, full_name, phone, role)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name',''), new.phone, 'parent')
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_zeroq on auth.users;
create trigger on_auth_user_created_zeroq after insert on auth.users
for each row execute procedure public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.schools enable row level security;
alter table public.school_staff enable row level security;
alter table public.admissions_periods enable row level security;
alter table public.learners enable row level security;
alter table public.applications enable row level security;
alter table public.application_documents enable row level security;
alter table public.admission_passes enable row level security;
alter table public.gate_scan_logs enable row level security;
alter table public.payment_transactions enable row level security;
alter table public.audit_logs enable row level security;

create policy "profiles read self or platform admin" on public.profiles for select to authenticated
using (id = auth.uid() or public.is_platform_admin());
create policy "profiles update self" on public.profiles for update to authenticated
using (id = auth.uid()) with check (id = auth.uid());

create policy "active schools public read" on public.schools for select
using (is_active or public.is_platform_admin() or public.is_school_staff(id));
create policy "platform admin manage schools" on public.schools for all to authenticated
using (public.is_platform_admin()) with check (public.is_platform_admin());

create policy "staff visible to self or platform admin" on public.school_staff for select to authenticated
using (user_id = auth.uid() or public.is_platform_admin() or public.is_school_staff(school_id, array['school_admin']::public.app_role[]));
create policy "platform admin manage staff" on public.school_staff for all to authenticated
using (public.is_platform_admin()) with check (public.is_platform_admin());

create policy "admissions periods readable" on public.admissions_periods for select
using (status = 'open' or public.is_platform_admin());

create policy "parents manage own learners" on public.learners for all to authenticated
using (parent_id = auth.uid() or public.is_platform_admin())
with check (parent_id = auth.uid() or public.is_platform_admin());
create policy "school staff read applicants" on public.learners for select to authenticated
using (exists (select 1 from public.applications a where a.learner_id = learners.id and public.is_school_staff(a.school_id)));

create policy "parents read own applications" on public.applications for select to authenticated
using (exists (select 1 from public.learners l where l.id = learner_id and l.parent_id = auth.uid()) or public.is_platform_admin() or public.is_school_staff(school_id));
create policy "parents create own draft applications" on public.applications for insert to authenticated
with check (status = 'draft' and exists (select 1 from public.learners l where l.id = learner_id and l.parent_id = auth.uid()));
create policy "parents update own drafts" on public.applications for update to authenticated
using (status = 'draft' and exists (select 1 from public.learners l where l.id = learner_id and l.parent_id = auth.uid()))
with check (status = 'draft' and exists (select 1 from public.learners l where l.id = learner_id and l.parent_id = auth.uid()));
create policy "school staff update applications" on public.applications for update to authenticated
using (public.is_platform_admin() or public.is_school_staff(school_id, array['school_admin']::public.app_role[]))
with check (public.is_platform_admin() or public.is_school_staff(school_id, array['school_admin']::public.app_role[]));

create policy "documents read through application access" on public.application_documents for select to authenticated
using (public.can_access_application(application_id));
create policy "parents add docs to own draft" on public.application_documents for insert to authenticated
with check (exists (select 1 from public.applications a join public.learners l on l.id=a.learner_id where a.id=application_id and l.parent_id=auth.uid() and a.status='draft'));
create policy "school admins review docs" on public.application_documents for update to authenticated
using (exists (select 1 from public.applications a where a.id=application_id and public.is_school_staff(a.school_id, array['school_admin']::public.app_role[])))
with check (exists (select 1 from public.applications a where a.id=application_id and public.is_school_staff(a.school_id, array['school_admin']::public.app_role[])));

create policy "passes read by applicant or school staff" on public.admission_passes for select to authenticated
using (public.can_access_application(application_id));
create policy "platform or school admins manage passes" on public.admission_passes for all to authenticated
using (public.is_platform_admin() or exists (select 1 from public.applications a where a.id=application_id and public.is_school_staff(a.school_id, array['school_admin']::public.app_role[])))
with check (public.is_platform_admin() or exists (select 1 from public.applications a where a.id=application_id and public.is_school_staff(a.school_id, array['school_admin']::public.app_role[])));

create policy "gate staff read own school scans" on public.gate_scan_logs for select to authenticated
using (public.is_platform_admin() or public.is_school_staff(school_id));
create policy "gate staff insert own scans" on public.gate_scan_logs for insert to authenticated
with check (scanned_by = auth.uid() and public.is_school_staff(school_id, array['school_admin','gate_officer']::public.app_role[]));

create policy "payer reads own payments" on public.payment_transactions for select to authenticated
using (payer_id = auth.uid() or public.is_platform_admin() or (application_id is not null and public.can_access_application(application_id)));

create policy "audit log visible to platform admins" on public.audit_logs for select to authenticated
using (public.is_platform_admin());
create policy "authenticated audit insert" on public.audit_logs for insert to authenticated
with check (actor_id = auth.uid() or actor_id is null);

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('zeroq-documents','zeroq-documents',false,10485760,array['application/pdf','image/jpeg','image/png'])
on conflict (id) do nothing;

create policy "zeroq documents parent upload" on storage.objects for insert to authenticated
with check (
  bucket_id = 'zeroq-documents'
  and exists (
    select 1 from public.applications a
    join public.learners l on l.id=a.learner_id
    where l.parent_id=auth.uid() and a.status='draft'
      and (storage.foldername(name))[1] = a.id::text
  )
);
create policy "zeroq documents authorised read" on storage.objects for select to authenticated
using (
  bucket_id = 'zeroq-documents'
  and exists (
    select 1 from public.application_documents d
    where d.storage_path = name and public.can_access_application(d.application_id)
  )
);
