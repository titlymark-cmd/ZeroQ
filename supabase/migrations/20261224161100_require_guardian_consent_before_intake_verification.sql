-- A school may verify a learner only after guardian consent or an approved exception.
alter policy "School staff can review assigned learner intakes"
on public.learner_intakes
with check (
  status = any(array['pending'::text,'verified'::text,'needs_correction'::text,'rejected'::text])
  and (status <> 'verified' or guardian_consent = true or guardian_exception_status = 'approved')
  and (
    exists (
      select 1 from public.school_staff ss
      where ss.user_id = (select auth.uid())
        and ss.active = true
        and ss.role = 'school_admin'::public.app_role
        and ss.school_id = learner_intakes.selected_school_id
    )
    or exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and p.role = 'platform_admin'::public.app_role
    )
  )
);
