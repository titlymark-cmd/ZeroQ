alter table public.schools
  add column if not exists onboarding_status text not null default 'not_registered'
  check (onboarding_status in ('registered','pending','not_registered'));

update public.schools
set onboarding_status = case
  when exists (select 1 from public.school_staff ss where ss.school_id = schools.id and ss.active = true) then 'registered'
  when name = 'Demo School' then 'pending'
  else 'not_registered'
end;

create table if not exists public.learner_intakes (
  id uuid primary key default gen_random_uuid(),
  learner_full_name text not null check (char_length(learner_full_name) between 3 and 160),
  date_of_birth date not null,
  kjsea_reference text not null check (char_length(kjsea_reference) between 3 and 100),
  junior_school text not null check (char_length(junior_school) between 2 and 160),
  county text not null check (char_length(county) between 2 and 80),
  guardian_name text not null check (char_length(guardian_name) between 3 and 160),
  guardian_relationship text not null check (guardian_relationship in ('Parent','Guardian','Other')),
  guardian_phone text not null check (guardian_phone ~ '^(\\+254|0)[0-9]{9}$'),
  selected_school_id uuid references public.schools(id) on delete set null,
  boarding_preference text not null check (boarding_preference in ('Boarding','Day','Either')),
  career_interests text,
  guardian_consent boolean not null default false check (guardian_consent = true),
  status text not null default 'pending' check (status in ('pending','verified','needs_correction','rejected')),
  school_review_note text,
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists learner_intakes_school_status_idx on public.learner_intakes(selected_school_id,status,created_at desc);
alter table public.learner_intakes enable row level security;

create policy "Public can submit learner intake" on public.learner_intakes
for insert to anon, authenticated with check (
  guardian_consent = true and status = 'pending'
  and reviewed_by is null and reviewed_at is null and school_review_note is null
);

create policy "School staff can view assigned learner intakes" on public.learner_intakes
for select to authenticated using (
  exists (
    select 1 from public.school_staff ss
    where ss.user_id = auth.uid() and ss.active = true
      and ss.role = 'school_admin' and ss.school_id = learner_intakes.selected_school_id
  )
  or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'platform_admin')
);

create policy "School staff can review assigned learner intakes" on public.learner_intakes
for update to authenticated using (
  exists (
    select 1 from public.school_staff ss
    where ss.user_id = auth.uid() and ss.active = true
      and ss.role = 'school_admin' and ss.school_id = learner_intakes.selected_school_id
  )
  or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'platform_admin')
) with check (
  status in ('pending','verified','needs_correction','rejected')
  and (
    exists (
      select 1 from public.school_staff ss
      where ss.user_id = auth.uid() and ss.active = true
        and ss.role = 'school_admin' and ss.school_id = learner_intakes.selected_school_id
    )
    or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'platform_admin')
  )
);

grant insert on public.learner_intakes to anon, authenticated;
grant select, update on public.learner_intakes to authenticated;
grant select (id,name,county,gender_type,boarding_type,pathways,cluster,verified,is_active,onboarding_status) on public.schools to anon, authenticated;
