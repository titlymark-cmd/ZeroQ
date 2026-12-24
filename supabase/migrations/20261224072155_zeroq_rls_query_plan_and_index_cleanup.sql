-- Evaluate auth.uid() once per statement for better RLS query plans.
drop policy if exists "authenticated audit insert" on public.audit_logs;
create policy "authenticated audit insert" on public.audit_logs for insert to authenticated
with check (actor_id = (select auth.uid()) or actor_id is null);

drop policy if exists "gate staff insert own scans" on public.gate_scan_logs;
create policy "gate staff insert own scans" on public.gate_scan_logs for insert to authenticated
with check (
  scanned_by = (select auth.uid())
  and zeroq_private.is_school_staff(school_id, array['school_admin','gate_officer']::public.app_role[])
);

drop policy if exists "parents manage own learners" on public.learners;
create policy "parents manage own learners" on public.learners for all to authenticated
using (parent_id = (select auth.uid()) or zeroq_private.is_platform_admin())
with check (parent_id = (select auth.uid()) or zeroq_private.is_platform_admin());

drop policy if exists "payer reads own payments" on public.payment_transactions;
create policy "payer reads own payments" on public.payment_transactions for select to authenticated
using (
  payer_id = (select auth.uid())
  or zeroq_private.is_platform_admin()
  or (application_id is not null and zeroq_private.can_access_application(application_id))
);

drop policy if exists "profiles read self or platform admin" on public.profiles;
create policy "profiles read self or platform admin" on public.profiles for select to authenticated
using (id = (select auth.uid()) or zeroq_private.is_platform_admin());

drop policy if exists "profiles update self" on public.profiles;
create policy "profiles update self" on public.profiles for update to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));

drop policy if exists "staff visible to self or platform admin" on public.school_staff;
create policy "staff visible to self or platform admin" on public.school_staff for select to authenticated
using (
  user_id = (select auth.uid())
  or zeroq_private.is_platform_admin()
  or zeroq_private.is_school_staff(school_id, array['school_admin']::public.app_role[])
);

drop index if exists public.uq_app_learner_period_school;
