-- Keep the public school directory readable for anonymous visitors.
-- Unverified records remain visibly marked by the application and are not eligible
-- for parent applications; school admission workflows require verified schools.
drop policy if exists "public can browse active schools" on public.schools;
create policy "public can browse active schools"
on public.schools for select to anon
using (is_active);
