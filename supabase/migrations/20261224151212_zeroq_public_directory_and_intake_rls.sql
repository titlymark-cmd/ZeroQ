drop policy if exists "verified active schools readable" on public.schools;
create policy "active schools readable to signed in users" on public.schools
for select to authenticated using (is_active or zeroq_private.is_platform_admin() or zeroq_private.is_school_staff(id));

drop policy if exists "School staff can review assigned learner intakes" on public.learner_intakes;
create policy "School staff can review assigned learner intakes" on public.learner_intakes
for update to authenticated using (
  exists (
    select 1 from public.school_staff ss
    where ss.user_id = auth.uid() and ss.active = true and ss.role = 'school_admin'
      and ss.school_id = learner_intakes.selected_school_id
  )
  or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'platform_admin')
) with check (
  status in ('pending','verified','needs_correction','rejected')
  and (
    exists (
      select 1 from public.school_staff ss
      where ss.user_id = auth.uid() and ss.active = true and ss.role = 'school_admin'
        and ss.school_id = learner_intakes.selected_school_id
    )
    or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'platform_admin')
  )
);

drop policy if exists "Public can submit learner intake" on public.learner_intakes;
create policy "Public can submit learner intake" on public.learner_intakes
for insert to anon, authenticated with check (
  guardian_consent = true and status = 'pending'
  and reviewed_by is null and reviewed_at is null and school_review_note is null
);
