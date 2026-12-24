create policy "platform admins create admissions periods" on public.admissions_periods for insert to authenticated
with check (zeroq_private.is_platform_admin());
create policy "platform admins update admissions periods" on public.admissions_periods for update to authenticated
using (zeroq_private.is_platform_admin())
with check (zeroq_private.is_platform_admin());
create policy "platform admins delete admissions periods" on public.admissions_periods for delete to authenticated
using (zeroq_private.is_platform_admin());
