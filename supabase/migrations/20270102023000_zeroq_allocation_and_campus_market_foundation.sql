-- ZeroQ Smart Allocation + Campus Market foundation.
-- Repository migration only: do not apply to production until reviewed and reconciled
-- against the live migration history.

create schema if not exists zeroq_private;

-- -----------------------------
-- Smart admission allocation
-- -----------------------------
create table if not exists public.school_allocation_plans (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  admissions_period_id uuid not null references public.admissions_periods(id) on delete restrict,
  version integer not null check (version > 0),
  number_prefix text not null default '',
  number_start bigint not null check (number_start >= 0),
  number_end bigint not null check (number_end >= number_start),
  number_padding smallint not null default 0 check (number_padding between 0 and 12),
  next_number bigint not null,
  sequence_scope text not null default 'school' check (sequence_scope = 'school'),
  boarding_required boolean not null default false,
  status text not null default 'draft' check (status in ('draft','active','locked','retired')),
  approved_by uuid references public.profiles(id) on delete set null,
  approved_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (school_id, admissions_period_id, version),
  check (next_number between number_start and number_end + 1)
);

create unique index if not exists school_allocation_one_active_plan
  on public.school_allocation_plans(school_id, admissions_period_id)
  where status = 'active';

create table if not exists public.school_streams (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.school_allocation_plans(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80),
  capacity integer not null check (capacity > 0),
  priority integer not null default 100,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (plan_id, name),
  unique (id, plan_id, school_id)
);

create table if not exists public.school_dormitories (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.school_allocation_plans(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 100),
  gender_eligibility text not null default 'any' check (gender_eligibility in ('any','male','female')),
  capacity integer not null check (capacity > 0),
  priority integer not null default 100,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (plan_id, name),
  unique (id, plan_id, school_id)
);

create table if not exists public.student_allocations (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete restrict,
  school_id uuid not null references public.schools(id) on delete restrict,
  admissions_period_id uuid not null references public.admissions_periods(id) on delete restrict,
  plan_id uuid not null references public.school_allocation_plans(id) on delete restrict,
  stream_id uuid,
  dormitory_id uuid,
  admission_number text not null,
  status text not null default 'allocated' check (status in ('allocated','needs_review','amended','cancelled')),
  assigned_by uuid references public.profiles(id) on delete set null,
  assigned_at timestamptz not null default now(),
  amended_at timestamptz,
  amendment_reason text,
  created_at timestamptz not null default now(),
  unique (application_id, admissions_period_id),
  unique (school_id, admissions_period_id, admission_number),
  foreign key (stream_id, plan_id, school_id)
    references public.school_streams(id, plan_id, school_id) on delete restrict,
  foreign key (dormitory_id, plan_id, school_id)
    references public.school_dormitories(id, plan_id, school_id) on delete restrict
);

create index if not exists student_allocations_school_period
  on public.student_allocations(school_id, admissions_period_id, status);
create index if not exists student_allocations_stream
  on public.student_allocations(stream_id) where stream_id is not null;
create index if not exists student_allocations_dormitory
  on public.student_allocations(dormitory_id) where dormitory_id is not null;

create table if not exists public.allocation_jobs (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete restrict,
  plan_id uuid not null references public.school_allocation_plans(id) on delete restrict,
  gate_scan_id uuid references public.gate_scan_logs(id) on delete set null,
  idempotency_key text not null unique,
  state text not null default 'queued' check (state in ('queued','processing','completed','needs_review','failed')),
  failure_reason text,
  result_allocation_id uuid references public.student_allocations(id) on delete set null,
  processed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (application_id, plan_id)
);

create table if not exists public.allocation_audit_events (
  id bigint generated always as identity primary key,
  school_id uuid not null references public.schools(id) on delete restrict,
  plan_id uuid references public.school_allocation_plans(id) on delete set null,
  allocation_id uuid references public.student_allocations(id) on delete set null,
  actor_id uuid references public.profiles(id) on delete set null,
  event_type text not null,
  reason text,
  before_state jsonb not null default '{}'::jsonb,
  after_state jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Reject overlapping numeric ranges in the same school and admissions period.
create or replace function zeroq_private.guard_allocation_number_range()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.school_id::text || ':' || new.admissions_period_id::text, 0));
  if exists (
    select 1
    from public.school_allocation_plans p
    where p.school_id = new.school_id
      and p.admissions_period_id = new.admissions_period_id
      and p.id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid)
      and int8range(p.number_start, p.number_end, '[]') && int8range(new.number_start, new.number_end, '[]')
      and p.status <> 'retired'
      and new.status <> 'retired'
  ) then
    raise exception 'Admission number range overlaps another plan for this school and period'
      using errcode = '23P01';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_school_allocation_number_range on public.school_allocation_plans;
create trigger guard_school_allocation_number_range
before insert or update of school_id, admissions_period_id, number_start, number_end, status
on public.school_allocation_plans
for each row execute function zeroq_private.guard_allocation_number_range();

-- Prevent edits to an allocation plan after it has started issuing numbers.
create or replace function zeroq_private.guard_locked_allocation_plan()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if old.status in ('active','locked') and (
    new.school_id is distinct from old.school_id
    or new.admissions_period_id is distinct from old.admissions_period_id
    or new.number_prefix is distinct from old.number_prefix
    or new.number_start is distinct from old.number_start
    or new.number_end is distinct from old.number_end
    or new.number_padding is distinct from old.number_padding
    or new.sequence_scope is distinct from old.sequence_scope
  ) then
    raise exception 'An active or locked allocation plan cannot change its numbering rules; create a new version';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists guard_locked_allocation_plan on public.school_allocation_plans;
create trigger guard_locked_allocation_plan
before update on public.school_allocation_plans
for each row execute function zeroq_private.guard_locked_allocation_plan();


-- Do not let administrators shrink a stream or dorm below its current occupancy.
create or replace function zeroq_private.guard_allocation_capacity()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  v_occupied bigint;
begin
  if new.capacity < old.capacity then
    if tg_table_name = 'school_streams' then
      select count(*) into v_occupied from public.student_allocations
      where stream_id=old.id and status in ('allocated','amended');
    else
      select count(*) into v_occupied from public.student_allocations
      where dormitory_id=old.id and status in ('allocated','amended');
    end if;
    if new.capacity < v_occupied then
      raise exception 'Capacity cannot be lower than current occupancy (%).', v_occupied
        using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists guard_school_stream_capacity on public.school_streams;
create trigger guard_school_stream_capacity before update of capacity on public.school_streams
for each row execute function zeroq_private.guard_allocation_capacity();
drop trigger if exists guard_school_dormitory_capacity on public.school_dormitories;
create trigger guard_school_dormitory_capacity before update of capacity on public.school_dormitories
for each row execute function zeroq_private.guard_allocation_capacity();

-- -----------------------------
-- School Campus Market
-- -----------------------------
create table if not exists public.marketplace_vendors (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references public.profiles(id) on delete restrict,
  business_name text not null check (length(trim(business_name)) between 2 and 160),
  contact_email text,
  contact_phone text,
  verification_status text not null default 'pending' check (verification_status in ('pending','verified','rejected','suspended')),
  payout_reference text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_user_id)
);

create table if not exists public.school_marketplace_settings (
  school_id uuid primary key references public.schools(id) on delete cascade,
  enabled boolean not null default false,
  permitted_categories text[] not null default array[]::text[],
  collection_instructions text,
  approved_by uuid references public.profiles(id) on delete set null,
  approved_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.school_vendor_partnerships (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  vendor_id uuid not null references public.marketplace_vendors(id) on delete restrict,
  status text not null default 'applied' check (status in ('applied','awaiting_fee','pending_approval','active','suspended','ended')),
  one_time_fee_amount numeric(12,2) not null default 1000 check (one_time_fee_amount = 1000),
  one_time_fee_status text not null default 'unpaid' check (one_time_fee_status in ('unpaid','pending','paid','refunded','waived')),
  one_time_fee_provider_reference text unique,
  commission_bps integer not null default 500 check (commission_bps = 500),
  school_share_bps integer not null check (school_share_bps between 0 and 500),
  zeroq_share_bps integer not null check (zeroq_share_bps between 0 and 500),
  agreement_version text not null default '1.0',
  approved_by uuid references public.profiles(id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (school_id, vendor_id),
  check (school_share_bps + zeroq_share_bps = commission_bps),
  check (status <> 'active' or one_time_fee_status in ('paid','waived'))
);

create table if not exists public.marketplace_products (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references public.marketplace_vendors(id) on delete restrict,
  category text not null check (category in ('boxes_luggage','mattresses_bedding','socks_innerwear','uniforms','utensils_personal_care','books_stationery','snacks','other_school_approved')),
  name text not null check (length(trim(name)) between 2 and 180),
  description text,
  price numeric(12,2) not null check (price > 0),
  currency text not null default 'KES' check (currency = 'KES'),
  stock_quantity integer not null default 0 check (stock_quantity >= 0),
  image_url text,
  ingredients_allergens text,
  active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.marketplace_product_approvals (
  id uuid primary key default gen_random_uuid(),
  partnership_id uuid not null references public.school_vendor_partnerships(id) on delete cascade,
  product_id uuid not null references public.marketplace_products(id) on delete restrict,
  status text not null default 'pending' check (status in ('pending','approved','rejected','suspended')),
  school_notes text,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (partnership_id, product_id)
);

create table if not exists public.marketplace_orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  school_id uuid not null references public.schools(id) on delete restrict,
  partnership_id uuid not null references public.school_vendor_partnerships(id) on delete restrict,
  buyer_user_id uuid not null references public.profiles(id) on delete restrict,
  learner_id uuid references public.learners(id) on delete restrict,
  goods_subtotal numeric(12,2) not null check (goods_subtotal >= 0),
  delivery_amount numeric(12,2) not null default 0 check (delivery_amount >= 0),
  tax_amount numeric(12,2) not null default 0 check (tax_amount >= 0),
  refunded_goods_amount numeric(12,2) not null default 0 check (refunded_goods_amount between 0 and goods_subtotal),
  commission_amount numeric(12,2) not null default 0 check (commission_amount >= 0),
  school_commission_amount numeric(12,2) not null default 0 check (school_commission_amount >= 0),
  zeroq_commission_amount numeric(12,2) not null default 0 check (zeroq_commission_amount >= 0),
  vendor_payable_amount numeric(12,2) not null default 0 check (vendor_payable_amount >= 0),
  payment_provider text,
  payment_reference text unique,
  payment_status text not null default 'pending' check (payment_status in ('pending','paid','failed','refunded','partially_refunded')),
  status text not null default 'pending_payment' check (status in ('pending_payment','paid','preparing','ready_for_collection','collected','cancelled','disputed','refunded')),
  collection_token_hash text unique,
  collection_expires_at timestamptz,
  collected_by uuid references public.profiles(id) on delete set null,
  collected_at timestamptz,
  settlement_eligible_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists marketplace_orders_buyer_created
  on public.marketplace_orders(buyer_user_id, created_at desc);
create index if not exists marketplace_orders_school_status
  on public.marketplace_orders(school_id, status, created_at desc);

create table if not exists public.marketplace_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.marketplace_orders(id) on delete restrict,
  product_id uuid not null references public.marketplace_products(id) on delete restrict,
  product_name_snapshot text not null,
  unit_price numeric(12,2) not null check (unit_price > 0),
  quantity integer not null check (quantity > 0),
  line_total numeric(12,2) generated always as (unit_price * quantity) stored
);

create table if not exists public.marketplace_order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.marketplace_orders(id) on delete restrict,
  actor_id uuid references public.profiles(id) on delete set null,
  event_type text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.marketplace_ledger_entries (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.marketplace_orders(id) on delete restrict,
  partnership_id uuid not null references public.school_vendor_partnerships(id) on delete restrict,
  entry_type text not null check (entry_type in ('vendor_gross','refund','commission','school_share','zeroq_share','vendor_payable','settlement','reversal')),
  amount numeric(12,2) not null,
  currency text not null default 'KES' check (currency = 'KES'),
  provider_reference text,
  created_at timestamptz not null default now()
);


-- Keep the provider charge, idempotency key and purpose metadata auditable.
alter table public.payment_transactions
  add column if not exists provider_charge_id text,
  add column if not exists idempotency_key text,
  add column if not exists metadata jsonb not null default '{}'::jsonb;

-- Admission partnership settlement: 10% of the KSh 200 admission fee (KSh 20)
-- is accrued to the school after a verified successful payment. This replaces
-- the former 20% share. Entries are unique per payment and are not paid out here.
create table if not exists public.school_admission_settlements (
  id uuid primary key default gen_random_uuid(),
  payment_transaction_id uuid not null unique references public.payment_transactions(id) on delete restrict,
  application_id uuid not null references public.applications(id) on delete restrict,
  school_id uuid not null references public.schools(id) on delete restrict,
  gross_admission_fee numeric(12,2) not null check (gross_admission_fee = 200),
  school_share_rate_bps integer not null default 1000 check (school_share_rate_bps = 1000),
  school_share_amount numeric(12,2) not null check (school_share_amount = 20),
  status text not null default 'accrued' check (status in ('accrued','paid','reversed')),
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  reversed_at timestamptz
);
create index if not exists school_admission_settlements_school_created
  on public.school_admission_settlements(school_id, created_at desc);

-- Accrue the school's KSh 20 only when both conditions are true:
-- the KSh 200 admission payment is verified and the application is accepted.
-- This works whichever event happens second and is idempotent per payment.
create or replace function zeroq_private.sync_school_admission_settlement()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, zeroq_private
as $$
declare
  v_application_id uuid;
  v_row record;
begin
  v_application_id := coalesce(
    (to_jsonb(new)->>'application_id')::uuid,
    (to_jsonb(new)->>'id')::uuid
  );
  if v_application_id is null then return new; end if;

  for v_row in
    select pt.id as payment_transaction_id, a.id as application_id,
           a.school_id, pt.amount
    from public.payment_transactions pt
    join public.applications a on a.id = pt.application_id
    where pt.application_id = v_application_id
      and pt.provider = 'cyzora'
      and pt.status = 'succeeded'
      and pt.currency = 'KES'
      and pt.amount = 200
      and a.status = 'accepted'
  loop
    insert into public.school_admission_settlements (
      payment_transaction_id, application_id, school_id,
      gross_admission_fee, school_share_rate_bps, school_share_amount, status
    ) values (
      v_row.payment_transaction_id, v_row.application_id, v_row.school_id,
      200, 1000, 20, 'accrued'
    )
    on conflict (payment_transaction_id) do nothing;
  end loop;
  return new;
end;
$$;
revoke all on function zeroq_private.sync_school_admission_settlement() from public, anon, authenticated;

drop trigger if exists zeroq_payment_admission_settlement on public.payment_transactions;
create trigger zeroq_payment_admission_settlement
after insert or update of status on public.payment_transactions
for each row execute function zeroq_private.sync_school_admission_settlement();

drop trigger if exists zeroq_application_admission_settlement on public.applications;
create trigger zeroq_application_admission_settlement
after update of status on public.applications
for each row when (new.status = 'accepted')
execute function zeroq_private.sync_school_admission_settlement();

alter table public.school_admission_settlements enable row level security;
create policy school_admin_reads_admission_settlements
  on public.school_admission_settlements for select to authenticated
  using (zeroq_private.is_platform_admin() or zeroq_private.is_school_staff(school_id, array['school_admin']::public.app_role[]));
revoke all on public.school_admission_settlements from anon, authenticated;
grant select on public.school_admission_settlements to authenticated;
grant all on public.school_admission_settlements to service_role;

-- Permit only one outstanding Cyzora admission-fee payment per application.
create unique index if not exists payment_transactions_one_pending_admission
  on public.payment_transactions(application_id)
  where provider = 'cyzora' and status = 'pending' and application_id is not null;

-- Prevent accidental modification of the financial event ledger.
create or replace function zeroq_private.reject_marketplace_ledger_mutation()
returns trigger language plpgsql set search_path = pg_catalog
as $$ begin raise exception 'Marketplace ledger entries are append-only'; end; $$;

drop trigger if exists marketplace_ledger_append_only on public.marketplace_ledger_entries;
create trigger marketplace_ledger_append_only
before update or delete on public.marketplace_ledger_entries
for each row execute function zeroq_private.reject_marketplace_ledger_mutation();

-- Enable RLS on every exposed table. Policies are intentionally role-scoped.
alter table public.school_allocation_plans enable row level security;
alter table public.school_streams enable row level security;
alter table public.school_dormitories enable row level security;
alter table public.student_allocations enable row level security;
alter table public.allocation_jobs enable row level security;
alter table public.allocation_audit_events enable row level security;
alter table public.marketplace_vendors enable row level security;
alter table public.school_marketplace_settings enable row level security;
alter table public.school_vendor_partnerships enable row level security;
alter table public.marketplace_products enable row level security;
alter table public.marketplace_product_approvals enable row level security;
alter table public.marketplace_orders enable row level security;
alter table public.marketplace_order_items enable row level security;
alter table public.marketplace_order_events enable row level security;
alter table public.marketplace_ledger_entries enable row level security;

-- Allocation: school admins manage configuration; parents may read their own allocation only.
create policy allocation_plans_school_admin_all on public.school_allocation_plans
for all to authenticated
using (zeroq_private.is_platform_admin() or zeroq_private.is_school_staff(school_id, array['school_admin']::public.app_role[]))
with check (zeroq_private.is_platform_admin() or zeroq_private.is_school_staff(school_id, array['school_admin']::public.app_role[]));

create policy allocation_streams_school_admin_all on public.school_streams
for all to authenticated
using (zeroq_private.is_platform_admin() or zeroq_private.is_school_staff(school_id, array['school_admin']::public.app_role[]))
with check (zeroq_private.is_platform_admin() or zeroq_private.is_school_staff(school_id, array['school_admin']::public.app_role[]));

create policy allocation_dorms_school_admin_all on public.school_dormitories
for all to authenticated
using (zeroq_private.is_platform_admin() or zeroq_private.is_school_staff(school_id, array['school_admin']::public.app_role[]))
with check (zeroq_private.is_platform_admin() or zeroq_private.is_school_staff(school_id, array['school_admin']::public.app_role[]));

create policy allocation_records_school_or_parent_read on public.student_allocations
for select to authenticated
using (
  zeroq_private.is_platform_admin()
  or zeroq_private.is_school_staff(school_id)
  or exists (select 1 from public.applications a join public.learners l on l.id=a.learner_id
    where a.id=application_id and l.parent_id=auth.uid())
);
create policy allocation_records_school_admin_update on public.student_allocations
for update to authenticated
using (zeroq_private.is_platform_admin() or zeroq_private.is_school_staff(school_id, array['school_admin']::public.app_role[]))
with check (zeroq_private.is_platform_admin() or zeroq_private.is_school_staff(school_id, array['school_admin']::public.app_role[]));

create policy allocation_jobs_school_admin_read on public.allocation_jobs
for select to authenticated
using (zeroq_private.is_platform_admin() or exists (
  select 1 from public.school_allocation_plans p where p.id=plan_id
  and zeroq_private.is_school_staff(p.school_id, array['school_admin']::public.app_role[])
));
create policy allocation_audit_school_admin_read on public.allocation_audit_events
for select to authenticated
using (zeroq_private.is_platform_admin() or zeroq_private.is_school_staff(school_id, array['school_admin']::public.app_role[]));

-- Marketplace: vendors see their own profile; school staff see partnership/catalogue metadata.
create policy marketplace_vendor_owner_read on public.marketplace_vendors
for select to authenticated using (owner_user_id=auth.uid() or zeroq_private.is_platform_admin());
create policy marketplace_vendor_owner_update on public.marketplace_vendors
for update to authenticated using (owner_user_id=auth.uid() or zeroq_private.is_platform_admin())
with check (owner_user_id=auth.uid() or zeroq_private.is_platform_admin());

create policy marketplace_settings_read on public.school_marketplace_settings
for select to authenticated using (enabled or zeroq_private.is_platform_admin() or zeroq_private.is_school_staff(school_id));
create policy marketplace_settings_school_admin_manage on public.school_marketplace_settings
for all to authenticated
using (zeroq_private.is_platform_admin() or zeroq_private.is_school_staff(school_id, array['school_admin']::public.app_role[]))
with check (zeroq_private.is_platform_admin() or zeroq_private.is_school_staff(school_id, array['school_admin']::public.app_role[]));

create policy marketplace_partnership_read on public.school_vendor_partnerships
for select to authenticated using (
  zeroq_private.is_platform_admin()
  or zeroq_private.is_school_staff(school_id)
  or exists (select 1 from public.marketplace_vendors v where v.id=vendor_id and v.owner_user_id=auth.uid())
);
create policy marketplace_partnership_school_admin_manage on public.school_vendor_partnerships
for all to authenticated
using (zeroq_private.is_platform_admin() or zeroq_private.is_school_staff(school_id, array['school_admin']::public.app_role[]))
with check (zeroq_private.is_platform_admin() or zeroq_private.is_school_staff(school_id, array['school_admin']::public.app_role[]));

create or replace function zeroq_private.marketplace_product_is_visible(p_product_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, zeroq_private
as $$
  select exists (
    select 1
    from public.marketplace_products mp
    join public.marketplace_product_approvals pa on pa.product_id=mp.id and pa.status='approved'
    join public.school_vendor_partnerships p on p.id=pa.partnership_id
      and p.vendor_id=mp.vendor_id and p.status='active'
    join public.school_marketplace_settings ms on ms.school_id=p.school_id and ms.enabled
    where mp.id=p_product_id and mp.active
  );
$$;
revoke all on function zeroq_private.marketplace_product_is_visible(uuid) from public, anon;
grant usage on schema zeroq_private to authenticated;
grant execute on function zeroq_private.marketplace_product_is_visible(uuid) to authenticated;

create policy marketplace_products_approved_read on public.marketplace_products
for select to authenticated using (
  zeroq_private.is_platform_admin()
  or zeroq_private.marketplace_product_is_visible(id)
  or exists (select 1 from public.marketplace_vendors v where v.id=vendor_id and v.owner_user_id=auth.uid())
);
create policy marketplace_products_vendor_manage on public.marketplace_products
for all to authenticated
using (exists (select 1 from public.marketplace_vendors v where v.id=vendor_id and v.owner_user_id=auth.uid()) or zeroq_private.is_platform_admin())
with check (exists (select 1 from public.marketplace_vendors v where v.id=vendor_id and v.owner_user_id=auth.uid()) or zeroq_private.is_platform_admin());

create policy marketplace_approvals_school_manage on public.marketplace_product_approvals
for all to authenticated
using (
  zeroq_private.is_platform_admin()
  or exists (select 1 from public.school_vendor_partnerships p where p.id=partnership_id
    and zeroq_private.is_school_staff(p.school_id, array['school_admin']::public.app_role[]))
)
with check (
  zeroq_private.is_platform_admin()
  or exists (select 1 from public.school_vendor_partnerships p where p.id=partnership_id
    and zeroq_private.is_school_staff(p.school_id, array['school_admin']::public.app_role[]))
);

create policy marketplace_orders_buyer_read on public.marketplace_orders
for select to authenticated using (
  buyer_user_id=auth.uid() or zeroq_private.is_platform_admin() or zeroq_private.is_school_staff(school_id)
);
create policy marketplace_order_items_read on public.marketplace_order_items
for select to authenticated using (exists (
  select 1 from public.marketplace_orders o where o.id=order_id
  and (o.buyer_user_id=auth.uid() or zeroq_private.is_platform_admin() or zeroq_private.is_school_staff(o.school_id))
));
create policy marketplace_order_events_read on public.marketplace_order_events
for select to authenticated using (exists (
  select 1 from public.marketplace_orders o where o.id=order_id
  and (o.buyer_user_id=auth.uid() or zeroq_private.is_platform_admin() or zeroq_private.is_school_staff(o.school_id))
));
create policy marketplace_ledger_school_platform_read on public.marketplace_ledger_entries
for select to authenticated using (
  zeroq_private.is_platform_admin()
  or exists (select 1 from public.marketplace_orders o where o.id=order_id and zeroq_private.is_school_staff(o.school_id, array['school_admin']::public.app_role[]))
);

-- Do not expose financial writes, order creation or token redemption directly through client grants.
revoke all on public.allocation_jobs, public.allocation_audit_events, public.marketplace_order_events,
  public.marketplace_ledger_entries from anon, authenticated;
grant select, insert, delete on public.school_allocation_plans to authenticated;
grant update (school_id, admissions_period_id, version, number_prefix, number_start,
  number_end, number_padding, sequence_scope, boarding_required, status, approved_by,
  approved_at, updated_at) on public.school_allocation_plans to authenticated;
grant select, insert, update, delete on public.school_streams, public.school_dormitories,
  public.marketplace_products to authenticated;
grant select, update on public.student_allocations to authenticated;
revoke update on public.marketplace_vendors from authenticated;
grant select on public.marketplace_vendors to authenticated;
grant update (business_name, contact_email, contact_phone, updated_at)
  on public.marketplace_vendors to authenticated;
grant select, insert, update, delete on public.school_marketplace_settings,
  public.marketplace_product_approvals to authenticated;
grant select, insert, delete on public.school_vendor_partnerships to authenticated;
grant update (status, agreement_version, approved_by, approved_at, updated_at)
  on public.school_vendor_partnerships to authenticated;
grant select on public.marketplace_orders, public.marketplace_order_items to authenticated;

-- Vendor onboarding, allocation commits, checkout, payment callbacks, collection-token
-- redemption and ledger writes are server-only operations and use the service role.
-- No anon access or broad sequence privileges are granted.


-- Atomic, idempotent allocator. Called only by a trusted server after a valid gate scan.
create or replace function zeroq_private.allocate_student_after_gate(
  p_application_id uuid,
  p_plan_id uuid,
  p_gate_scan_id uuid,
  p_idempotency_key text,
  p_requires_dorm boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, zeroq_private
as $$
declare
  v_app public.applications%rowtype;
  v_plan public.school_allocation_plans%rowtype;
  v_learner public.learners%rowtype;
  v_stream public.school_streams%rowtype;
  v_dorm public.school_dormitories%rowtype;
  v_existing public.student_allocations%rowtype;
  v_job public.allocation_jobs%rowtype;
  v_number text;
  v_dorm_id uuid;
begin
  if p_application_id is null or p_plan_id is null or p_gate_scan_id is null
     or length(coalesce(p_idempotency_key,'')) < 16 or length(p_idempotency_key) > 180 then
    raise exception 'Invalid allocation request' using errcode = '22023';
  end if;

  select * into v_app from public.applications where id=p_application_id for update;
  if not found or v_app.status <> 'accepted' then
    raise exception 'Only accepted applications can be allocated' using errcode = '23514';
  end if;

  select * into v_plan from public.school_allocation_plans where id=p_plan_id for update;
  if not found or v_plan.school_id <> v_app.school_id
     or v_plan.admissions_period_id <> v_app.admissions_period_id
     or v_plan.status <> 'active' then
    raise exception 'No active allocation plan matches this application' using errcode = '23514';
  end if;

  if not exists (
    select 1
    from public.gate_scan_logs g
    join public.admission_passes ap on ap.id=g.pass_id
    where g.id=p_gate_scan_id
      and g.school_id=v_app.school_id
      and g.outcome='valid'
      and ap.application_id=v_app.id
      and ap.status='active'
      and (ap.expires_at is null or ap.expires_at > now())
  ) then
    raise exception 'A valid, unexpired QR gate scan is required' using errcode = '42501';
  end if;

  select * into v_existing from public.student_allocations
  where application_id=v_app.id and admissions_period_id=v_app.admissions_period_id;
  if found then
    return jsonb_build_object(
      'state','completed','allocation_id',v_existing.id,
      'admission_number',v_existing.admission_number,
      'stream_id',v_existing.stream_id,'dormitory_id',v_existing.dormitory_id,
      'idempotent',true
    );
  end if;

  insert into public.allocation_jobs(application_id,plan_id,gate_scan_id,idempotency_key,state)
  values (v_app.id,v_plan.id,p_gate_scan_id,p_idempotency_key,'processing')
  on conflict (application_id,plan_id) do update
    set gate_scan_id=coalesce(public.allocation_jobs.gate_scan_id,excluded.gate_scan_id)
  returning * into v_job;

  if v_job.state='completed' and v_job.result_allocation_id is not null then
    select * into v_existing from public.student_allocations where id=v_job.result_allocation_id;
    return jsonb_build_object('state','completed','allocation_id',v_existing.id,
      'admission_number',v_existing.admission_number,'stream_id',v_existing.stream_id,
      'dormitory_id',v_existing.dormitory_id,'idempotent',true);
  end if;

  select * into v_learner from public.learners where id=v_app.learner_id;
  if not found then raise exception 'Learner record not found' using errcode = '23503'; end if;

  -- Lock a candidate stream row before counting occupancy so concurrent allocations
  -- to the same stream cannot exceed its configured capacity.
  select s.* into v_stream
  from public.school_streams s
  where s.plan_id=v_plan.id and s.school_id=v_plan.school_id and s.active
    and (select count(*) from public.student_allocations a
         where a.stream_id=s.id and a.status in ('allocated','amended')) < s.capacity
  order by s.priority, s.name
  limit 1
  for update;

  if not found then
    update public.allocation_jobs set state='needs_review',
      failure_reason='No active stream has remaining capacity',processed_at=now()
    where id=v_job.id;
    return jsonb_build_object('state','needs_review','reason','stream_capacity');
  end if;

  if p_requires_dorm or v_plan.boarding_required then
    select d.* into v_dorm
    from public.school_dormitories d
    where d.plan_id=v_plan.id and d.school_id=v_plan.school_id and d.active
      and (d.gender_eligibility='any' or d.gender_eligibility=v_learner.gender)
      and (select count(*) from public.student_allocations a
           where a.dormitory_id=d.id and a.status in ('allocated','amended')) < d.capacity
    order by d.priority, d.name
    limit 1
    for update;

    if not found then
      update public.allocation_jobs set state='needs_review',
        failure_reason='No eligible dormitory has remaining capacity',processed_at=now()
      where id=v_job.id;
      return jsonb_build_object('state','needs_review','reason','dormitory_capacity');
    end if;
    v_dorm_id := v_dorm.id;
  end if;

  if v_plan.next_number > v_plan.number_end then
    update public.allocation_jobs set state='needs_review',
      failure_reason='Admission number range exhausted',processed_at=now()
    where id=v_job.id;
    return jsonb_build_object('state','needs_review','reason','number_range_exhausted');
  end if;

  v_number := v_plan.number_prefix || case when v_plan.number_padding=0 then v_plan.next_number::text else lpad(v_plan.next_number::text,v_plan.number_padding,'0') end;

  insert into public.student_allocations(
    application_id,school_id,admissions_period_id,plan_id,stream_id,dormitory_id,
    admission_number,status,assigned_at
  ) values (
    v_app.id,v_app.school_id,v_app.admissions_period_id,v_plan.id,v_stream.id,v_dorm_id,
    v_number,'allocated',now()
  ) returning * into v_existing;

  update public.school_allocation_plans
  set next_number=next_number+1,
      status=case when next_number=number_end then 'locked' else status end
  where id=v_plan.id;

  update public.applications
  set admission_number=v_number,stream_name=v_stream.name,updated_at=now()
  where id=v_app.id;

  update public.allocation_jobs
  set state='completed',result_allocation_id=v_existing.id,processed_at=now(),failure_reason=null
  where id=v_job.id;

  insert into public.allocation_audit_events(
    school_id,plan_id,allocation_id,event_type,after_state
  ) values (
    v_app.school_id,v_plan.id,v_existing.id,'automatic_allocation',
    jsonb_build_object('admission_number',v_number,'stream',v_stream.name,'dormitory',v_dorm.name)
  );

  return jsonb_build_object(
    'state','completed','allocation_id',v_existing.id,'admission_number',v_number,
    'stream_id',v_stream.id,'stream_name',v_stream.name,
    'dormitory_id',v_dorm_id,'dormitory_name',v_dorm.name,'idempotent',false
  );
end;
$$;

revoke all on function zeroq_private.allocate_student_after_gate(uuid,uuid,uuid,text,boolean)
  from public, anon, authenticated;
grant usage on schema zeroq_private to service_role;
grant execute on function zeroq_private.allocate_student_after_gate(uuid,uuid,uuid,text,boolean)
  to service_role;

-- The ledger and settlement values are calculated from eligible net goods only.
alter table public.marketplace_orders
  add constraint marketplace_order_commission_formula check (
    commission_amount = case
      when settlement_eligible_at is not null
      then round((goods_subtotal - refunded_goods_amount) * 0.05, 2)
      else 0
    end
  ),
  add constraint marketplace_order_commission_split check (
    school_commission_amount + zeroq_commission_amount = commission_amount
  ),
  add constraint marketplace_order_vendor_payable_formula check (
    vendor_payable_amount = goods_subtotal - refunded_goods_amount - commission_amount
  );

-- Service-side workers and server actions use the service role explicitly; no client
-- role receives direct writes to payment, fulfilment or allocation job ledgers.
grant all privileges on public.school_allocation_plans, public.school_streams,
  public.school_dormitories, public.student_allocations, public.allocation_jobs,
  public.allocation_audit_events, public.marketplace_vendors,
  public.school_marketplace_settings, public.school_vendor_partnerships,
  public.marketplace_products, public.marketplace_product_approvals,
  public.marketplace_orders, public.marketplace_order_items,
  public.marketplace_order_events, public.marketplace_ledger_entries
to service_role;
grant usage, select on all sequences in schema public to service_role;


-- Cyzora payment and payout idempotency/audit support.
create unique index if not exists payment_transactions_cyzora_idempotency
  on public.payment_transactions(idempotency_key)
  where provider = 'cyzora' and idempotency_key is not null;

create unique index if not exists payment_transactions_pending_marketplace_order
  on public.payment_transactions((metadata->>'marketplace_order_id'))
  where provider = 'cyzora'
    and status = 'pending'
    and metadata ? 'marketplace_order_id';

create table if not exists public.cyzora_payouts (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references public.profiles(id) on delete restrict,
  idempotency_key text not null unique,
  request_fingerprint text not null,
  provider_payout_id text unique,
  amount_cents bigint not null check (amount_cents >= 3000 and amount_cents % 100 = 0),
  fee_cents bigint check (fee_cents is null or fee_cents >= 0),
  total_cents bigint check (total_cents is null or total_cents >= amount_cents),
  wallet text not null check (wallet in ('collections','payouts')),
  destination_type text not null check (destination_type in ('mobile','till','paybill','bank','channel')),
  destination_hint text,
  status text not null default 'pending' check (status in ('pending','requested','processing','paid','failed')),
  failure_code text,
  provider_transaction_id text,
  hold_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.cyzora_payouts enable row level security;
create policy platform_admin_reads_cyzora_payouts
  on public.cyzora_payouts for select to authenticated
  using (zeroq_private.is_platform_admin());
revoke all on public.cyzora_payouts from anon, authenticated;
grant select on public.cyzora_payouts to authenticated;
grant all on public.cyzora_payouts to service_role;
