drop policy if exists "school admins review docs" on public.application_documents;
create policy "school admins review docs" on public.application_documents for update to authenticated
using (
  zeroq_private.is_platform_admin()
  or exists (
    select 1 from public.applications a
    where a.id = application_id
      and zeroq_private.is_school_staff(a.school_id, array['school_admin']::public.app_role[])
  )
)
with check (
  zeroq_private.is_platform_admin()
  or exists (
    select 1 from public.applications a
    where a.id = application_id
      and zeroq_private.is_school_staff(a.school_id, array['school_admin']::public.app_role[])
  )
);
