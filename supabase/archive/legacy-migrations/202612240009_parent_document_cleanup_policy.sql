-- Allow a parent to clean up an uploaded object if recording its metadata fails,
-- but only inside that parent's own draft application folder.
create policy "zeroq documents parent delete draft upload"
on storage.objects for delete to authenticated
using (
  bucket_id = 'zeroq-documents'
  and exists (
    select 1
    from public.applications a
    join public.learners l on l.id = a.learner_id
    where l.parent_id = auth.uid()
      and a.status = 'draft'
      and (storage.foldername(name))[1] = a.id::text
  )
);
