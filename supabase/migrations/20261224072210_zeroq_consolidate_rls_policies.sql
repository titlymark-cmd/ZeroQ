-- Consolidate overlapping permissive policies without changing the intended access model.

-- Admission passes: read access is separate from privileged writes.
drop policy if exists "platform or school admins manage passes" on public.admission_passes;
create policy "privileged users create passes" on public.admission_passes for insert to authenticated
with check (
  zeroq_private.is_platform_admin()
  or exists (select 1 from public.applications a where a.id=application_id and zeroq_private.is_school_staff(a.school_id,array['school_admin']::public.app_role[]))
);
create policy "privileged users update passes" on public.admission_passes for update to authenticated
using (
  zeroq_private.is_platform_admin()
  or exists (select 1 from public.applications a where a.id=application_id and zeroq_private.is_school_staff(a.school_id,array['school_admin']::public.app_role[]))
)
with check (
  zeroq_private.is_platform_admin()
  or exists (select 1 from public.applications a where a.id=application_id and zeroq_private.is_school_staff(a.school_id,array['school_admin']::public.app_role[]))
);
create policy "privileged users delete passes" on public.admission_passes for delete to authenticated
using (
  zeroq_private.is_platform_admin()
  or exists (select 1 from public.applications a where a.id=application_id and zeroq_private.is_school_staff(a.school_id,array['school_admin']::public.app_role[]))
);

-- Applications: one UPDATE policy for parent drafts and authorised school/platform reviewers.
drop policy if exists "parents update own drafts" on public.applications;
drop policy if exists "school staff update applications" on public.applications;
create policy "owners and reviewers update applications" on public.applications for update to authenticated
using (
  (status='draft' and exists(select 1 from public.learners l where l.id=learner_id and l.parent_id=(select auth.uid())))
  or zeroq_private.is_platform_admin()
  or zeroq_private.is_school_staff(school_id,array['school_admin']::public.app_role[])
)
with check (
  (status='draft' and exists(select 1 from public.learners l where l.id=learner_id and l.parent_id=(select auth.uid())))
  or zeroq_private.is_platform_admin()
  or zeroq_private.is_school_staff(school_id,array['school_admin']::public.app_role[])
);

-- Learners: combine read access, keep parent write privileges scoped to their own records.
drop policy if exists "parents manage own learners" on public.learners;
drop policy if exists "school staff read applicants" on public.learners;
create policy "parents and assigned staff read learners" on public.learners for select to authenticated
using (
  parent_id=(select auth.uid())
  or zeroq_private.is_platform_admin()
  or zeroq_private.zeroq_staff_sees_learner(id)
);
create policy "parents create own learners" on public.learners for insert to authenticated
with check (parent_id=(select auth.uid()) or zeroq_private.is_platform_admin());
create policy "parents update own learners" on public.learners for update to authenticated
using (parent_id=(select auth.uid()) or zeroq_private.is_platform_admin())
with check (parent_id=(select auth.uid()) or zeroq_private.is_platform_admin());
create policy "parents delete own learners" on public.learners for delete to authenticated
using (parent_id=(select auth.uid()) or zeroq_private.is_platform_admin());

-- Reporting slots: public/parent visibility is distinct from staff management.
drop policy if exists "school admins manage slots" on public.reporting_slots;
drop policy if exists "slots visible for active schools" on public.reporting_slots;
create policy "verified school slots readable" on public.reporting_slots for select to authenticated
using (
  exists(select 1 from public.schools s where s.id=school_id and s.is_active and s.verified)
  or zeroq_private.is_platform_admin()
  or zeroq_private.is_school_staff(school_id)
);
create policy "school admins create slots" on public.reporting_slots for insert to authenticated
with check (zeroq_private.is_platform_admin() or zeroq_private.is_school_staff(school_id,array['school_admin']::public.app_role[]));
create policy "school admins update slots" on public.reporting_slots for update to authenticated
using (zeroq_private.is_platform_admin() or zeroq_private.is_school_staff(school_id,array['school_admin']::public.app_role[]))
with check (zeroq_private.is_platform_admin() or zeroq_private.is_school_staff(school_id,array['school_admin']::public.app_role[]));
create policy "school admins delete slots" on public.reporting_slots for delete to authenticated
using (zeroq_private.is_platform_admin() or zeroq_private.is_school_staff(school_id,array['school_admin']::public.app_role[]));

-- School staff: select access is scoped; only platform admins mutate assignments.
drop policy if exists "platform admin manage staff" on public.school_staff;
drop policy if exists "staff visible to self or platform admin" on public.school_staff;
create policy "staff read own assignment" on public.school_staff for select to authenticated
using (
  user_id=(select auth.uid())
  or zeroq_private.is_platform_admin()
  or zeroq_private.is_school_staff(school_id,array['school_admin']::public.app_role[])
);
create policy "platform admins add staff" on public.school_staff for insert to authenticated
with check (zeroq_private.is_platform_admin());
create policy "platform admins update staff" on public.school_staff for update to authenticated
using (zeroq_private.is_platform_admin()) with check (zeroq_private.is_platform_admin());
create policy "platform admins remove staff" on public.school_staff for delete to authenticated
using (zeroq_private.is_platform_admin());

-- Schools: public read is restricted to verified active schools; admin writes stay privileged.
drop policy if exists "platform admin manage schools" on public.schools;
drop policy if exists "verified schools public read" on public.schools;
create policy "verified active schools readable" on public.schools for select to authenticated
using (
  (is_active and verified)
  or zeroq_private.is_platform_admin()
  or zeroq_private.is_school_staff(id)
);
create policy "platform admins add schools" on public.schools for insert to authenticated
with check (zeroq_private.is_platform_admin());
create policy "platform admins update schools" on public.schools for update to authenticated
using (zeroq_private.is_platform_admin()) with check (zeroq_private.is_platform_admin());
create policy "platform admins delete schools" on public.schools for delete to authenticated
using (zeroq_private.is_platform_admin());
