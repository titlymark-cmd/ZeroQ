-- Secure rules-based verification RPC for ZeroQ applications.
create or replace function zeroq_private.run_rules_verification(p_application uuid)
returns jsonb language plpgsql security definer set search_path=public,zeroq_private
as $$
declare
 v_app public.applications%rowtype; v_criteria public.zeroq_verification_criteria%rowtype;
 v_required text[]; v_allowed text[]; v_max_bytes bigint; v_require_consent boolean;
 v_doc record; v_required_doc text; v_findings jsonb := '[]'::jsonb;
 v_outcome text; v_message text; v_has_docs boolean := false;
begin
 select a.* into v_app from public.applications a join public.learners l on l.id=a.learner_id
 where a.id=p_application and l.parent_id=auth.uid() for update of a;
 if not found then raise exception 'Application not found or access denied'; end if;
 select * into v_criteria from public.zeroq_verification_criteria where school_id=v_app.school_id and active=true limit 1;
 if not found then select * into v_criteria from public.zeroq_verification_criteria where school_id is null and active=true limit 1; end if;
 v_required:=coalesce(v_criteria.required_document_types,array['Birth Certificate','KJSEA Assessment Report']);
 v_allowed:=coalesce(v_criteria.allowed_mime_types,array['application/pdf','image/jpeg','image/png']);
 v_max_bytes:=coalesce(v_criteria.max_file_size_bytes,10485760);
 v_require_consent:=coalesce(v_criteria.require_guardian_consent,true);
 select exists(select 1 from public.application_documents where application_id=p_application) into v_has_docs;
 if not v_has_docs then v_findings:=v_findings||jsonb_build_array(jsonb_build_object('code','NO_DOCUMENTS','label','Documents missing','detail','Upload the required admission documents.','severity','blocking')); end if;
 foreach v_required_doc in array v_required loop
  if not exists(select 1 from public.application_documents d where d.application_id=p_application
   and lower(regexp_replace(trim(d.document_type),'[^a-zA-Z0-9]+',' ','g'))=lower(regexp_replace(trim(v_required_doc),'[^a-zA-Z0-9]+',' ','g'))) then
   v_findings:=v_findings||jsonb_build_array(jsonb_build_object('code','MISSING_DOCUMENT','label',v_required_doc,'detail',v_required_doc||' has not been uploaded.','severity','blocking'));
  end if;
 end loop;
 for v_doc in select document_type,mime_type,file_size_bytes,status from public.application_documents where application_id=p_application loop
  if v_doc.mime_type is null or not(v_doc.mime_type=any(v_allowed)) then v_findings:=v_findings||jsonb_build_array(jsonb_build_object('code','UNSUPPORTED_FILE','label',v_doc.document_type,'detail','Replace this file with an accepted file format.','severity','blocking')); end if;
  if coalesce(v_doc.file_size_bytes,0)>v_max_bytes then v_findings:=v_findings||jsonb_build_array(jsonb_build_object('code','FILE_TOO_LARGE','label',v_doc.document_type,'detail','This file exceeds the school upload size limit.','severity','blocking')); end if;
  if v_doc.status='rejected' then v_findings:=v_findings||jsonb_build_array(jsonb_build_object('code','PREVIOUSLY_REJECTED','label',v_doc.document_type,'detail','A school officer previously rejected this document.','severity','review')); end if;
 end loop;
 if v_require_consent and not exists(select 1 from public.learners where id=v_app.learner_id and consent_at is not null) then
  v_findings:=v_findings||jsonb_build_array(jsonb_build_object('code','CONSENT_MISSING','label','Guardian consent','detail','Guardian consent is not recorded.','severity','blocking'));
 end if;
 v_outcome:=case when jsonb_array_length(v_findings)=0 then 'provisionally_verified' else 'flagged' end;
 v_message:=case when v_outcome='provisionally_verified' then 'Your documents passed ZeroQ initial completeness checks. Your application is provisionally verified and awaits final school confirmation.'
 else 'Your application needs attention: '||(select string_agg(x.item->>'detail',' ') from jsonb_array_elements(v_findings) as x(item))||' Upload corrected documents where resubmission is available, or present originals at the school.' end;
 insert into public.zeroq_verification_runs(application_id,engine_version,outcome,findings,student_message,processed_at)
 values(p_application,'rules-v1',v_outcome,v_findings,v_message,now())
 on conflict(application_id) do update set engine_version='rules-v1',outcome=excluded.outcome,findings=excluded.findings,student_message=excluded.student_message,processed_at=now();
 update public.applications set verification_status=v_outcome,reserved_admission_number=application_number,
 verified_at=case when v_outcome='provisionally_verified' then now() else null end where id=p_application;
 insert into public.audit_logs(actor_id,action,entity_type,entity_id,metadata)
 values(auth.uid(),'rules_verification_completed','application',p_application::text,jsonb_build_object('outcome',v_outcome,'finding_count',jsonb_array_length(v_findings),'engine_version','rules-v1'));
 return jsonb_build_object('outcome',v_outcome,'findings',v_findings,'message',v_message);
end; $$;
revoke all on function zeroq_private.run_rules_verification(uuid) from public,anon,authenticated;
grant execute on function zeroq_private.run_rules_verification(uuid) to authenticated;
create or replace function public.zeroq_run_rules_verification(p_application uuid)
returns jsonb language sql security invoker set search_path=public,zeroq_private
as $$ select zeroq_private.run_rules_verification(p_application); $$;
revoke all on function public.zeroq_run_rules_verification(uuid) from public,anon;
grant execute on function public.zeroq_run_rules_verification(uuid) to authenticated;
drop policy if exists "zeroq criteria read scoped" on public.zeroq_verification_criteria;
create policy "zeroq criteria read scoped" on public.zeroq_verification_criteria for select to authenticated using (
 school_id is null or zeroq_private.is_platform_admin()
 or zeroq_private.is_school_staff(school_id,array['school_admin']::public.app_role[])
);
