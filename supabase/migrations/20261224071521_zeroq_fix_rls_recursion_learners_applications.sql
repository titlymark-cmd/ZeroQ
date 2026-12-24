-- Break recursive learner/application RLS references with narrowly scoped SECURITY DEFINER predicates.
create or replace function public.zeroq_owns_learner(p_learner uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.learners
    where id = p_learner and parent_id = (select auth.uid())
  )
$$;

create or replace function public.zeroq_staff_sees_learner(p_learner uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.applications a
    where a.learner_id = p_learner
      and public.is_school_staff(a.school_id)
  )
$$;

drop policy if exists "school staff read applicants" on public.learners;
create policy "school staff read applicants" on public.learners for select to authenticated
using (public.zeroq_staff_sees_learner(id));

drop policy if exists "parents create own draft applications" on public.applications;
create policy "parents create own draft applications" on public.applications for insert to authenticated
with check (status='draft' and public.zeroq_owns_learner(learner_id));

drop policy if exists "parents read own applications" on public.applications;
create policy "parents read own applications" on public.applications for select to authenticated
using (
  public.zeroq_owns_learner(learner_id)
  or public.is_platform_admin()
  or public.is_school_staff(school_id)
);

drop policy if exists "parents update own drafts" on public.applications;
create policy "parents update own drafts" on public.applications for update to authenticated
using (status='draft' and public.zeroq_owns_learner(learner_id))
with check (status='draft' and public.zeroq_owns_learner(learner_id));

drop policy if exists "parents add docs to own draft" on public.application_documents;
create policy "parents add docs to own draft" on public.application_documents for insert to authenticated
with check (
  exists (
    select 1 from public.applications a
    where a.id = application_id
      and a.status = 'draft'
      and public.zeroq_owns_learner(a.learner_id)
  )
);
