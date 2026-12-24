-- Platform-admin-only assignment of an existing authenticated account to a school role.
create or replace function zeroq_private.assign_school_staff(
  p_email text,
  p_school_id uuid,
  p_role public.app_role
)
returns uuid
language plpgsql
security definer
set search_path = public, zeroq_private
as $$
declare target_user_id uuid;
begin
  if auth.uid() is null or not zeroq_private.is_platform_admin() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_role not in ('school_admin'::public.app_role, 'teacher'::public.app_role, 'gate_officer'::public.app_role) then
    raise exception 'invalid_staff_role' using errcode = '22023';
  end if;
  if p_email is null or length(trim(p_email)) > 254 or trim(p_email) !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'invalid_email' using errcode = '22023';
  end if;
  if not exists(select 1 from public.schools where id=p_school_id) then
    raise exception 'school_not_found' using errcode = 'P0002';
  end if;

  select u.id into target_user_id
  from auth.users u
  where lower(u.email)=lower(trim(p_email))
  limit 1;
  if target_user_id is null then
    raise exception 'account_not_found: the staff member must register first' using errcode = 'P0002';
  end if;

  update public.profiles set role=p_role, updated_at=now() where id=target_user_id;
  insert into public.school_staff(school_id,user_id,role,active)
  values(p_school_id,target_user_id,p_role,true)
  on conflict(school_id,user_id) do update set role=excluded.role,active=true;

  insert into public.audit_logs(actor_id,action,entity_type,entity_id,metadata)
  values(auth.uid(),'school_staff_assigned','school_staff',target_user_id::text,
         jsonb_build_object('school_id',p_school_id,'role',p_role,'email',lower(trim(p_email))));
  return target_user_id;
end;
$$;

revoke all on function zeroq_private.assign_school_staff(text,uuid,public.app_role) from public,anon;
grant execute on function zeroq_private.assign_school_staff(text,uuid,public.app_role) to authenticated;

create or replace function public.assign_zeroq_staff(p_email text,p_school_id uuid,p_role public.app_role)
returns uuid
language sql
security invoker
set search_path = public, zeroq_private
as $$ select zeroq_private.assign_school_staff(p_email,p_school_id,p_role) $$;

revoke all on function public.assign_zeroq_staff(text,uuid,public.app_role) from public,anon;
grant execute on function public.assign_zeroq_staff(text,uuid,public.app_role) to authenticated;
