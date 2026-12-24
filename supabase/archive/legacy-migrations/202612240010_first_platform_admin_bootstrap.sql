-- One-time, email-allowlisted bootstrap for the first ZeroQ platform administrator.
create table if not exists zeroq_private.platform_admin_bootstrap_allowlist (
  email text primary key check (email = lower(trim(email))),
  created_at timestamptz not null default now()
);
revoke all on table zeroq_private.platform_admin_bootstrap_allowlist from public, anon, authenticated;

create or replace function zeroq_private.bootstrap_first_platform_admin()
returns boolean
language plpgsql
security definer
set search_path = public, zeroq_private
as $$
declare
  actor uuid := auth.uid();
  actor_email text;
begin
  if actor is null then
    raise exception 'authentication_required' using errcode='28000';
  end if;

  select lower(u.email) into actor_email
  from auth.users u
  where u.id = actor and u.email_confirmed_at is not null;

  if actor_email is null then
    raise exception 'verified_email_required' using errcode='42501';
  end if;

  if exists(select 1 from public.profiles where role='platform_admin') then
    raise exception 'platform_admin_already_bootstrapped' using errcode='42501';
  end if;

  perform 1 from zeroq_private.platform_admin_bootstrap_allowlist
  where email=actor_email for update;
  if not found then
    raise exception 'email_not_allowlisted_for_bootstrap' using errcode='42501';
  end if;

  update public.profiles
  set role='platform_admin', updated_at=now()
  where id=actor;

  if not found then
    raise exception 'profile_not_found' using errcode='P0002';
  end if;

  delete from zeroq_private.platform_admin_bootstrap_allowlist where email=actor_email;

  insert into public.audit_logs(actor_id,action,entity_type,entity_id,metadata)
  values(actor,'first_platform_admin_bootstrapped','profile',actor::text,jsonb_build_object('email',actor_email));

  return true;
end;
$$;

revoke all on function zeroq_private.bootstrap_first_platform_admin() from public, anon;
grant execute on function zeroq_private.bootstrap_first_platform_admin() to authenticated;

create or replace function public.zeroq_bootstrap_first_admin()
returns boolean
language sql
security invoker
set search_path=public,zeroq_private
as $$ select zeroq_private.bootstrap_first_platform_admin() $$;
revoke all on function public.zeroq_bootstrap_first_admin() from public, anon;
grant execute on function public.zeroq_bootstrap_first_admin() to authenticated;
