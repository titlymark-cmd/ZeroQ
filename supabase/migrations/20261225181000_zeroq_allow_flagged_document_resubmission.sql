drop policy if exists "parents add docs to own flagged application" on public.application_documents;
create policy "parents add docs to own flagged application" on public.application_documents for insert to authenticated with check (
 exists(select 1 from public.applications a join public.learners l on l.id=a.learner_id where a.id=application_id and l.parent_id=auth.uid() and a.verification_status='flagged')
);
drop policy if exists "zeroq documents parent flagged upload" on storage.objects;
create policy "zeroq documents parent flagged upload" on storage.objects for insert to authenticated with check (
 bucket_id='zeroq-documents' and exists(select 1 from public.applications a join public.learners l on l.id=a.learner_id
 where l.parent_id=auth.uid() and a.verification_status='flagged' and (storage.foldername(name))[1]=a.id::text)
);
