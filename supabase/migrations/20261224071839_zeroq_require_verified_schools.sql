-- A parent may only start an application to a school verified by ZeroQ operations.
drop policy if exists "active schools public read" on public.schools;
create policy "verified schools public read" on public.schools for select
using (
  (is_active and verified)
  or zeroq_private.is_platform_admin()
  or zeroq_private.is_school_staff(id)
);

do $$
declare definition text;
begin
  select pg_get_functiondef(p.oid) into definition
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname='zeroq_guard_application'
  limit 1;
  if definition is null then raise exception 'zeroq_guard_application trigger function not found'; end if;
  definition := replace(
    definition,
    'where id = new.school_id and is_active',
    'where id = new.school_id and is_active and verified'
  );
  execute definition;
end $$;
