-- Run in the Supabase SQL Editor.
-- The current ZeroQ application role is "platform_admin"; "super_admin" is
-- included as an accepted alias for environments that use that role name.

create or replace function public.is_zeroq_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role::text in ('platform_admin', 'super_admin')
  );
$$;

revoke all on function public.is_zeroq_platform_admin() from public;
grant execute on function public.is_zeroq_platform_admin() to authenticated;

alter table public.zeroq_verification_criteria enable row level security;
grant select, insert, update on table public.zeroq_verification_criteria to authenticated;

drop policy if exists "zeroq_criteria_platform_admin_select"
  on public.zeroq_verification_criteria;
create policy "zeroq_criteria_platform_admin_select"
  on public.zeroq_verification_criteria
  for select
  to authenticated
  using (public.is_zeroq_platform_admin());

drop policy if exists "zeroq_criteria_platform_admin_insert"
  on public.zeroq_verification_criteria;
create policy "zeroq_criteria_platform_admin_insert"
  on public.zeroq_verification_criteria
  for insert
  to authenticated
  with check (public.is_zeroq_platform_admin());

drop policy if exists "zeroq_criteria_platform_admin_update"
  on public.zeroq_verification_criteria;
create policy "zeroq_criteria_platform_admin_update"
  on public.zeroq_verification_criteria
  for update
  to authenticated
  using (public.is_zeroq_platform_admin())
  with check (public.is_zeroq_platform_admin());
