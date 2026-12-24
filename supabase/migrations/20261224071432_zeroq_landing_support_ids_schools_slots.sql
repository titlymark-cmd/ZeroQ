-- Senior-school admissions support fields, school catalogue metadata and reporting appointments.
alter table public.schools
  add column if not exists gender_type text check (gender_type in ('Boys','Girls','Mixed')),
  add column if not exists boarding_type text check (boarding_type in ('Day','Boarding','Day and boarding')),
  add column if not exists pathways text[] not null default '{}',
  add column if not exists cluster text,
  add column if not exists knec_code text,
  add column if not exists capacity integer check (capacity is null or capacity >= 0),
  add column if not exists verified boolean not null default false;

alter table public.learners
  add column if not exists zeroq_id text unique,
  add column if not exists kjsea_reference text,
  add column if not exists guardian_name text,
  add column if not exists guardian_relationship text check (guardian_relationship in ('Parent','Guardian','Other')),
  add column if not exists guardian_phone text check (guardian_phone is null or guardian_phone ~ '^(\+254|0)[0-9]{9}$'),
  add column if not exists boarding_preference text check (boarding_preference in ('Boarding','Day','Either')),
  add column if not exists career_interests text check (career_interests is null or char_length(career_interests) <= 300),
  add column if not exists consent_at timestamptz;

create table if not exists public.reporting_slots (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  capacity integer not null check (capacity > 0),
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index if not exists idx_reporting_slots_school_start
  on public.reporting_slots(school_id, starts_at);

create table if not exists public.slot_bookings (
  id uuid primary key default gen_random_uuid(),
  slot_id uuid not null references public.reporting_slots(id) on delete cascade,
  application_id uuid not null unique references public.applications(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists idx_slot_bookings_slot on public.slot_bookings(slot_id);

alter table public.reporting_slots enable row level security;
alter table public.slot_bookings enable row level security;

create policy "slots visible for active schools" on public.reporting_slots for select
using (
  exists(select 1 from public.schools s where s.id=reporting_slots.school_id and s.is_active)
  or public.is_platform_admin()
  or public.is_school_staff(school_id)
);
create policy "school admins manage slots" on public.reporting_slots for all to authenticated
using (public.is_platform_admin() or public.is_school_staff(school_id,array['school_admin']::public.app_role[]))
with check (public.is_platform_admin() or public.is_school_staff(school_id,array['school_admin']::public.app_role[]));
create policy "bookings read through application access" on public.slot_bookings for select to authenticated
using (public.can_access_application(application_id));

create or replace function public.zeroq_book_slot(p_application uuid, p_slot uuid)
returns timestamptz language plpgsql security definer set search_path = public
as $$
declare app public.applications; sl public.reporting_slots; taken integer;
begin
  select a.* into app from applications a join learners l on l.id = a.learner_id
   where a.id = p_application and l.parent_id = auth.uid();
  if not found then raise exception 'not_allowed'; end if;
  if app.status <> 'accepted' then raise exception 'not_accepted'; end if;
  if exists (select 1 from admission_passes where application_id = p_application and used_at is not null) then
    raise exception 'already_admitted'; end if;
  select * into sl from reporting_slots where id = p_slot for update;
  if not found or sl.school_id <> app.school_id then raise exception 'slot_not_available'; end if;
  if sl.starts_at <= now() then raise exception 'slot_passed'; end if;
  select count(*) into taken from slot_bookings where slot_id = p_slot and application_id <> p_application;
  if taken >= sl.capacity then raise exception 'slot_full'; end if;
  insert into slot_bookings(slot_id, application_id) values (p_slot, p_application)
    on conflict (application_id) do update set slot_id = excluded.slot_id;
  insert into audit_logs(actor_id, action, entity_type, entity_id)
    values (auth.uid(), 'book_slot', 'application', p_application::text);
  return sl.starts_at;
end
$$;

create or replace function public.zeroq_cancel_slot(p_application uuid)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if not exists (
    select 1 from applications a join learners l on l.id = a.learner_id
    where a.id = p_application and l.parent_id = auth.uid()
  ) then raise exception 'not_allowed'; end if;
  delete from slot_bookings where application_id = p_application;
end
$$;

create or replace function public.zeroq_track(p_zeroq_id text)
returns jsonb language sql stable security definer set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'school', s.name, 'status', a.status, 'application_number', a.application_number,
    'slot_starts_at', rs.starts_at
  )), '[]'::jsonb)
  from learners l
  join applications a on a.learner_id = l.id
  join schools s on s.id = a.school_id
  left join slot_bookings sb on sb.application_id = a.id
  left join reporting_slots rs on rs.id = sb.slot_id
  where l.zeroq_id = upper(trim(p_zeroq_id))
$$;

-- Explicitly labelled sandbox data only. This school is unverified and cannot receive parent applications.
do $$
declare demo_school uuid;
begin
  select id into demo_school from public.schools where name='Demo School' and county='Homa Bay' limit 1;
  if demo_school is null then
    insert into public.schools(name,county,gender_type,boarding_type,pathways,capacity,verified,is_active)
    values('Demo School','Homa Bay','Mixed','Day and boarding',array['STEM','Social Sciences'],120,false,true)
    returning id into demo_school;
  end if;

  if not exists(select 1 from public.admissions_periods where name='Grade 10 Intake' and academic_year='2027') then
    insert into public.admissions_periods(name,academic_year,opens_at,status)
    values('Grade 10 Intake','2027','2026-12-24 06:56:47.53616+00','open');
  end if;

  if not exists(select 1 from public.reporting_slots where school_id=demo_school and starts_at='2027-01-11 05:00:00+00') then
    insert into public.reporting_slots(school_id,starts_at,ends_at,capacity) values
      (demo_school,'2027-01-11 05:00:00+00','2027-01-11 07:00:00+00',40),
      (demo_school,'2027-01-11 07:00:00+00','2027-01-11 09:00:00+00',40),
      (demo_school,'2027-01-11 09:00:00+00','2027-01-11 11:00:00+00',40);
  end if;
end $$;
