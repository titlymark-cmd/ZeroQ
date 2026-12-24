-- Link the public learner-first registration record to the existing applications workflow.
-- Legacy parent-created learner applications continue using learner_id; public intakes use intake_id.

alter table public.applications
  alter column learner_id drop not null,
  add column if not exists intake_id uuid references public.learner_intakes(id) on delete restrict;

alter table public.applications
  drop constraint if exists applications_exactly_one_learner_source;
alter table public.applications
  add constraint applications_exactly_one_learner_source
  check ((learner_id is not null and intake_id is null) or (learner_id is null and intake_id is not null));

create unique index if not exists applications_intake_period_school_key
  on public.applications(intake_id, admissions_period_id, school_id)
  where intake_id is not null;

create or replace function zeroq_private.start_intake_application(
  p_zeroq_id text,
  p_kjsea_reference text
)
returns jsonb
language plpgsql
security definer
set search_path=public
as $function$
declare
  v_intake public.learner_intakes%rowtype;
  v_period public.admissions_periods%rowtype;
  v_application public.applications%rowtype;
  v_number text;
begin
  if char_length(trim(coalesce(p_zeroq_id,''))) not between 8 and 40
     or char_length(trim(coalesce(p_kjsea_reference,''))) not between 3 and 100 then
    raise exception 'Enter your ZeroQ ID and KJSEA reference';
  end if;

  select * into v_intake
  from public.learner_intakes
  where zeroq_id=upper(trim(p_zeroq_id))
    and kjsea_reference=trim(p_kjsea_reference)
  for update;

  if not found then raise exception 'Learner record not found. Check both references.'; end if;
  if v_intake.status <> 'verified' then
    raise exception 'Your learner details are still awaiting school verification.';
  end if;
  if not (v_intake.guardian_consent or v_intake.guardian_exception_status='approved') then
    raise exception 'Guardian consent or a school-approved exception is required before continuing.';
  end if;
  if v_intake.selected_school_id is null or not exists(
    select 1 from public.schools where id=v_intake.selected_school_id and is_active=true and verified=true
  ) then
    raise exception 'Your selected school is not yet enabled for online applications. Contact the school.';
  end if;

  select * into v_period
  from public.admissions_periods
  where status='open'
    and (opens_at is null or opens_at<=now())
    and (closes_at is null or closes_at>=now())
  order by created_at desc limit 1;

  if not found then raise exception 'There is no open admissions period at the moment.'; end if;

  select * into v_application
  from public.applications
  where intake_id=v_intake.id
    and admissions_period_id=v_period.id
    and school_id=v_intake.selected_school_id;

  if found then
    return jsonb_build_object(
      'id',v_application.id,
      'application_number',v_application.application_number,
      'status',v_application.status,
      'created',false
    );
  end if;

  v_number := 'ZQ-' || to_char(now() at time zone 'Africa/Nairobi','YY') || '-'
    || upper(substr(replace(gen_random_uuid()::text,'-',''),1,8));

  insert into public.applications(
    learner_id,intake_id,admissions_period_id,school_id,status,application_number,submitted_at
  ) values (
    null,v_intake.id,v_period.id,v_intake.selected_school_id,'submitted',v_number,now()
  )
  returning * into v_application;

  insert into public.audit_logs(actor_id,action,entity_type,entity_id,metadata)
  values(null,'intake_application_created','application',v_application.id::text,
    jsonb_build_object('zeroq_id',v_intake.zeroq_id,'school_id',v_intake.selected_school_id,'admissions_period_id',v_period.id));

  return jsonb_build_object(
    'id',v_application.id,
    'application_number',v_application.application_number,
    'status',v_application.status,
    'created',true
  );
end;
$function$;

revoke all on function zeroq_private.start_intake_application(text,text) from public,anon,authenticated;
grant usage on schema zeroq_private to anon;
grant execute on function zeroq_private.start_intake_application(text,text) to anon;

create or replace function public.zeroq_start_intake_application(
  p_zeroq_id text,
  p_kjsea_reference text
)
returns jsonb
language sql
security invoker
set search_path=public,zeroq_private
as $function$
  select zeroq_private.start_intake_application(p_zeroq_id,p_kjsea_reference);
$function$;

revoke all on function public.zeroq_start_intake_application(text,text) from public,authenticated;
grant execute on function public.zeroq_start_intake_application(text,text) to anon;

create or replace function public.zeroq_public_track(p_zeroq_id text,p_kjsea_reference text)
returns jsonb
language sql
stable
security definer
set search_path=public
as $function$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',li.id,
    'zeroq_id',li.zeroq_id,
    'school',s.name,
    'status',li.status,
    'school_status',s.onboarding_status,
    'guardian_consent_status',li.guardian_consent_status,
    'guardian_exception_status',li.guardian_exception_status,
    'application',(
      select jsonb_build_object(
        'id',a.id,
        'application_number',a.application_number,
        'status',a.status
      )
      from public.applications a
      where a.intake_id=li.id
      order by a.created_at desc limit 1
    ),
    'created_at',li.created_at
  )),'[]'::jsonb)
  from public.learner_intakes li
  left join public.schools s on s.id=li.selected_school_id
  where li.zeroq_id=upper(trim(p_zeroq_id))
    and li.kjsea_reference=trim(p_kjsea_reference);
$function$;

revoke all on function public.zeroq_public_track(text,text) from public,authenticated;
grant execute on function public.zeroq_public_track(text,text) to anon;
