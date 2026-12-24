-- Move SECURITY DEFINER policy helpers out of PostgREST-exposed public schema.
create schema if not exists zeroq_private;
revoke all on schema zeroq_private from public, anon;
grant usage on schema zeroq_private to authenticated;

alter function public.is_platform_admin() set schema zeroq_private;
alter function public.is_school_staff(uuid, public.app_role[]) set schema zeroq_private;
alter function public.can_access_application(uuid) set schema zeroq_private;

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
        or zeroq_private.is_school_staff(a.school_id)
      )
  )
$$;

grant execute on function zeroq_private.is_platform_admin() to authenticated;
grant execute on function zeroq_private.is_school_staff(uuid, public.app_role[]) to authenticated;
grant execute on function zeroq_private.can_access_application(uuid) to authenticated;
revoke all on function zeroq_private.is_platform_admin() from public, anon;
revoke all on function zeroq_private.is_school_staff(uuid, public.app_role[]) from public, anon;
revoke all on function zeroq_private.can_access_application(uuid) from public, anon;

-- Update trigger function after moving the platform-admin helper.
create or replace function public.prevent_self_role_escalation()
returns trigger language plpgsql security definer set search_path = public, zeroq_private
as $$
begin
  if new.role is distinct from old.role and not zeroq_private.is_platform_admin() then
    raise exception 'Only a platform administrator can change account roles';
  end if;
  new.updated_at = now();
  return new;
end;
$$;
revoke all on function public.prevent_self_role_escalation() from public, anon, authenticated;
