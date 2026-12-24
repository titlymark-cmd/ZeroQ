-- Move the legacy RLS helper functions into the private schema too.
alter function public.zeroq_owns_learner(uuid) set schema zeroq_private;
alter function public.zeroq_staff_sees_learner(uuid) set schema zeroq_private;

create or replace function zeroq_private.zeroq_staff_sees_learner(p_learner uuid)
returns boolean language sql stable security definer set search_path = public, zeroq_private
as $$
  select exists (
    select 1 from public.applications a
    where a.learner_id = p_learner
      and zeroq_private.is_school_staff(a.school_id)
  )
$$;

grant execute on function zeroq_private.zeroq_owns_learner(uuid) to authenticated;
grant execute on function zeroq_private.zeroq_staff_sees_learner(uuid) to authenticated;
revoke all on function zeroq_private.zeroq_owns_learner(uuid) from public, anon;
revoke all on function zeroq_private.zeroq_staff_sees_learner(uuid) from public, anon;

-- Existing trigger and gate functions were authored against the former public helpers.
-- Rewrite their qualified references without changing their existing business rules.
do $$
declare fn record; definition text;
begin
  for fn in
    select p.oid
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('zeroq_guard_application','zeroq_guard_learner','zeroq_gate_scan')
  loop
    definition := pg_get_functiondef(fn.oid);
    definition := replace(definition, 'public.is_platform_admin()', 'zeroq_private.is_platform_admin()');
    definition := replace(definition, 'public.is_school_staff(', 'zeroq_private.is_school_staff(');
    execute definition;
  end loop;
end $$;
