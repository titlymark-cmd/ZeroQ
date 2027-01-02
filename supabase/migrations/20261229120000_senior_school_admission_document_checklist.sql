create policy "parents read criteria for own applications"
on public.zeroq_verification_criteria
for select
to authenticated
using (
  school_id is not null
  and exists (
    select 1
    from public.applications a
    join public.learners l on l.id = a.learner_id
    where a.school_id = zeroq_verification_criteria.school_id
      and l.parent_id = (select auth.uid())
  )
);

update public.zeroq_verification_criteria
set required_document_types = array[
  'Official Grade 10 Admission Letter',
  'KJSEA Results Slip',
  'Birth Certificate',
  'Learner Passport Photo'
],
allowed_mime_types = array['application/pdf','image/jpeg','image/png'],
max_file_size_bytes = 10485760,
active = true,
updated_at = now()
where school_id is null;
