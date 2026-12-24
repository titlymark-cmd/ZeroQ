-- Permit only the verified, allowlisted first-admin bootstrap transaction through the role guard.
create or replace function public.prevent_self_role_escalation()
returns trigger
language plpgsql
security definer
set search_path = public, zeroq_private
as $$
begin
  if new.role is distinct from old.role and not zeroq_private.is_platform_admin() then
    if not (
      current_setting('zeroq.bootstrap', true) = 'on'
      and new.id = auth.uid()
      and old.role = 'parent'
      and new.role = 'platform_admin'
      and not exists (select 1 from public.profiles where role = 'platform_admin')
      and exists (
        select 1 from auth.users u
        join zeroq_private.platform_admin_bootstrap_allowlist a on a.email = lower(u.email)
        where u.id = auth.uid() and u.email_confirmed_at is not null
      )
    ) then
      raise exception 'Only a platform administrator can change account roles';
    end if;
  end if;
  new.updated_at = now();
  return new;
end;
$$;
revoke all on function public.prevent_self_role_escalation() from public, anon, authenticated;

create or replace function zeroq_private.bootstrap_first_platform_admin()
returns boolean
language plpgsql
security definer
set search_path = public, zeroq_private
as $$
declare actor uuid := auth.uid(); actor_email text;
begin
  if actor is null then raise exception 'authentication_required' using errcode='28000'; end if;
  select lower(u.email) into actor_email from auth.users u
  where u.id=actor and u.email_confirmed_at is not null;
  if actor_email is null then raise exception 'verified_email_required' using errcode='42501'; end if;
  if exists(select 1 from public.profiles where role='platform_admin') then
    raise exception 'platform_admin_already_bootstrapped' using errcode='42501';
  end if;
  perform 1 from zeroq_private.platform_admin_bootstrap_allowlist where email=actor_email for update;
  if not found then raise exception 'email_not_allowlisted_for_bootstrap' using errcode='42501'; end if;

  perform set_config('zeroq.bootstrap','on',true);
  update public.profiles set role='platform_admin',updated_at=now() where id=actor;
  if not found then raise exception 'profile_not_found' using errcode='P0002'; end if;

  delete from zeroq_private.platform_admin_bootstrap_allowlist where email=actor_email;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,metadata)
  values(actor,'first_platform_admin_bootstrapped','profile',actor::text,jsonb_build_object('email',actor_email));
  return true;
end;
$$;
revoke all on function zeroq_private.bootstrap_first_platform_admin() from public, anon;
grant execute on function zeroq_private.bootstrap_first_platform_admin() to authenticated;
