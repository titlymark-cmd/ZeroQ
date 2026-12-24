-- Gate officers validate tokens through zeroq_gate_scan; they do not need access to learner profiles or documents.
create or replace function zeroq_private.can_access_application(target_application uuid)
returns boolean
language sql
stable
security definer
set search_path = public, zeroq_private
as $$
  select exists (
    select 1
    from public.applications a
    join public.learners l on l.id = a.learner_id
    where a.id = target_application
      and (
        l.parent_id = auth.uid()
        or zeroq_private.is_platform_admin()
        or zeroq_private.is_school_staff(a.school_id, array['school_admin','teacher']::public.app_role[])
      )
  )
$$;

create or replace function zeroq_private.zeroq_staff_sees_learner(p_learner uuid)
returns boolean
language sql
stable
security definer
set search_path = public, zeroq_private
as $$
  select exists (
    select 1 from public.applications a
    where a.learner_id = p_learner
      and zeroq_private.is_school_staff(a.school_id, array['school_admin','teacher']::public.app_role[])
  )
$$;

drop policy if exists "parents read own applications" on public.applications;
create policy "parents and academic staff read applications" on public.applications for select to authenticated
using (
  zeroq_private.zeroq_owns_learner(learner_id)
  or zeroq_private.is_platform_admin()
  or zeroq_private.is_school_staff(school_id, array['school_admin','teacher']::public.app_role[])
);
