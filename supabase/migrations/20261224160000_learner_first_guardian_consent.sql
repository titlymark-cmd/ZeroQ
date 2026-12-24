-- Learner-first admission registration and guardian consent.
-- Guardian OTP is verified through Supabase Phone Auth; no parent dashboard is created.

alter table public.learner_intakes
  alter column guardian_name drop not null,
  alter column guardian_relationship drop not null,
  alter column guardian_phone drop not null;

alter table public.learner_intakes
  add column if not exists guardian_phone_e164 text,
  add column if not exists guardian_consent_status text not null default 'not_started',
  add column if not exists guardian_consent_at timestamptz,
  add column if not exists guardian_consent_version text,
  add column if not exists guardian_auth_user_id uuid references auth.users(id) on delete set null,
  add column if not exists guardian_exception_status text not null default 'none',
  add column if not exists guardian_exception_note text,
  add column if not exists guardian_exception_reviewed_by uuid references auth.users(id),
  add column if not exists guardian_exception_reviewed_at timestamptz;

create table if not exists public.guardian_consent_records (
  id uuid primary key default gen_random_uuid(),
  intake_id uuid not null references public.learner_intakes(id) on delete cascade,
  guardian_auth_user_id uuid not null references auth.users(id),
  guardian_phone_e164 text not null,
  declaration_version text not null,
  declaration_text text not null,
  accepted_at timestamptz not null default now()
);
create index if not exists guardian_consent_records_intake_idx
  on public.guardian_consent_records(intake_id, accepted_at desc);
alter table public.guardian_consent_records enable row level security;
revoke all on public.guardian_consent_records from anon, authenticated;

grant select on public.guardian_consent_records to authenticated;
drop policy if exists "School admins and platform admins read guardian consent records" on public.guardian_consent_records;
create policy "School admins and platform admins read guardian consent records"
on public.guardian_consent_records for select to authenticated
using (
  exists (
    select 1 from public.learner_intakes li
    where li.id = guardian_consent_records.intake_id
      and (
        exists (
          select 1 from public.school_staff ss
          where ss.user_id = (select auth.uid())
            and ss.active = true
            and ss.role = 'school_admin'::public.app_role
            and ss.school_id = li.selected_school_id
        )
        or exists (
          select 1 from public.profiles p
          where p.id = (select auth.uid())
            and p.role = 'platform_admin'::public.app_role
        )
      )
  )
);

create or replace function public.zeroq_register_learner(
  p_full_name text,p_date_of_birth date,p_kjsea_reference text,p_junior_school text,p_county text,
  p_guardian_name text,p_guardian_relationship text,p_guardian_phone text,p_selected_school_id uuid,
  p_boarding_preference text,p_career_interests text,p_guardian_consent boolean
)
returns text language plpgsql security definer set search_path=public
as $function$
declare v_zeroq_id text; v_year text; v_phone text; v_digits text; v_has_guardian boolean;
begin
  if char_length(trim(coalesce(p_full_name,''))) not between 3 and 160 then raise exception 'Enter the learner full name'; end if;
  if p_date_of_birth is null or p_date_of_birth > current_date then raise exception 'Enter a valid date of birth'; end if;
  if char_length(trim(coalesce(p_kjsea_reference,''))) not between 3 and 100 then raise exception 'Enter the KJSEA assessment reference'; end if;
  if char_length(trim(coalesce(p_junior_school,''))) not between 2 and 160 then raise exception 'Enter the current junior school'; end if;
  if char_length(trim(coalesce(p_county,''))) not between 2 and 80 then raise exception 'Select a county'; end if;
  if p_selected_school_id is null or not exists(select 1 from public.schools where id=p_selected_school_id and is_active=true) then raise exception 'Choose a listed senior school'; end if;
  if p_boarding_preference not in ('Boarding','Day','Either') then raise exception 'Choose a boarding preference'; end if;
  if char_length(coalesce(p_career_interests,'')) > 300 then raise exception 'Career interests are too long'; end if;
  v_has_guardian := char_length(trim(coalesce(p_guardian_name,''))) >= 3 and p_guardian_relationship in ('Parent','Guardian','Other') and coalesce(trim(p_guardian_phone),'') <> '';
  if v_has_guardian then
    v_digits := translate(trim(p_guardian_phone), '0123456789+', '');
    if v_digits <> '' or not ((left(trim(p_guardian_phone),4)='+254' and length(trim(p_guardian_phone))=13 and translate(substr(trim(p_guardian_phone),5),'0123456789','')='') or (left(trim(p_guardian_phone),1)='0' and length(trim(p_guardian_phone))=10 and translate(substr(trim(p_guardian_phone),2),'0123456789','')='')) then
      raise exception 'Enter a valid Kenyan guardian mobile number';
    end if;
    v_digits := translate(trim(p_guardian_phone), '+', '');
    if left(v_digits,1)='0' then v_digits := '254' || substr(v_digits,2); end if;
    v_phone := '+' || v_digits;
  else
    v_phone := null;
  end if;
  select coalesce((select academic_year from public.admissions_periods where status='open' order by created_at desc limit 1),extract(year from current_date)::text) into v_year;
  v_zeroq_id := 'ZQ-' || v_year || '-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,10));
  insert into public.learner_intakes(
    zeroq_id,learner_full_name,date_of_birth,kjsea_reference,junior_school,county,guardian_name,guardian_relationship,
    guardian_phone,guardian_phone_e164,selected_school_id,boarding_preference,career_interests,guardian_consent,
    guardian_consent_status,guardian_exception_status,status
  ) values (
    v_zeroq_id,trim(p_full_name),p_date_of_birth,trim(p_kjsea_reference),trim(p_junior_school),trim(p_county),
    case when v_has_guardian then trim(p_guardian_name) else null end,
    case when v_has_guardian then p_guardian_relationship else null end,
    case when v_has_guardian then trim(p_guardian_phone) else null end,
    v_phone,p_selected_school_id,p_boarding_preference,nullif(trim(coalesce(p_career_interests,'')),''),
    false,case when v_has_guardian then 'pending' else 'needs_guardian' end,
    case when v_has_guardian then 'none' else 'requested' end,'pending'
  );
  return v_zeroq_id;
end;
$function$;

create or replace function public.zeroq_register_learner_v2(
  p_full_name text,p_date_of_birth date,p_kjsea_reference text,p_junior_school text,p_county text,
  p_guardian_name text,p_guardian_relationship text,p_guardian_phone text,p_selected_school_id uuid,
  p_boarding_preference text,p_career_interests text
)
returns jsonb language plpgsql security definer set search_path=public
as $function$
declare v_zeroq_id text; v_id uuid;
begin
  v_zeroq_id := public.zeroq_register_learner(
    p_full_name,p_date_of_birth,p_kjsea_reference,p_junior_school,p_county,
    p_guardian_name,p_guardian_relationship,p_guardian_phone,p_selected_school_id,
    p_boarding_preference,p_career_interests,false
  );
  select id into v_id from public.learner_intakes where zeroq_id=v_zeroq_id;
  return jsonb_build_object('id',v_id,'zeroq_id',v_zeroq_id);
end;
$function$;

create or replace function public.zeroq_add_guardian_contact(
  p_zeroq_id text,p_kjsea_reference text,p_guardian_name text,p_guardian_relationship text,p_guardian_phone text
)
returns jsonb language plpgsql security definer set search_path=public
as $function$
declare v_id uuid; v_digits text; v_phone text;
begin
  if char_length(trim(coalesce(p_guardian_name,''))) not between 3 and 160 then raise exception 'Enter the parent or guardian full name'; end if;
  if p_guardian_relationship not in ('Parent','Guardian','Other') then raise exception 'Choose a valid relationship'; end if;
  v_digits := translate(trim(coalesce(p_guardian_phone,'')), '0123456789+', '');
  if v_digits <> '' or not ((left(trim(p_guardian_phone),4)='+254' and length(trim(p_guardian_phone))=13 and translate(substr(trim(p_guardian_phone),5),'0123456789','')='') or (left(trim(p_guardian_phone),1)='0' and length(trim(p_guardian_phone))=10 and translate(substr(trim(p_guardian_phone),2),'0123456789','')='')) then
    raise exception 'Enter a valid Kenyan guardian mobile number';
  end if;
  v_digits := translate(trim(p_guardian_phone), '+', '');
  if left(v_digits,1)='0' then v_digits := '254' || substr(v_digits,2); end if;
  v_phone := '+' || v_digits;
  update public.learner_intakes
  set guardian_name=trim(p_guardian_name),guardian_relationship=p_guardian_relationship,
      guardian_phone=trim(p_guardian_phone),guardian_phone_e164=v_phone,
      guardian_consent=false,guardian_consent_status='pending',guardian_consent_at=null,
      guardian_consent_version=null,guardian_auth_user_id=null,
      guardian_exception_status='none',guardian_exception_note=null
  where zeroq_id=upper(trim(p_zeroq_id)) and kjsea_reference=trim(p_kjsea_reference)
    and guardian_consent=false and status not in ('rejected');
  if not found then raise exception 'Learner record not found or guardian details can no longer be changed. Contact the selected school.'; end if;
  select id into v_id from public.learner_intakes where zeroq_id=upper(trim(p_zeroq_id)) and kjsea_reference=trim(p_kjsea_reference);
  return jsonb_build_object('id',v_id,'guardian_phone_e164',v_phone);
end;
$function$;

create or replace function public.zeroq_confirm_guardian_consent(p_intake_id uuid,p_declaration_version text)
returns boolean language plpgsql security definer set search_path=public,auth
as $function$
declare v_uid uuid; v_auth_phone text; v_digits text; v_intake public.learner_intakes%rowtype;
v_declaration constant text := 'I confirm that I am this learner''s parent or authorised guardian, that the information provided is accurate to the best of my knowledge, and I consent to the selected school processing this admission.';
begin
  v_uid := auth.uid();
  if v_uid is null then raise exception 'Verify the guardian mobile number first'; end if;
  if p_declaration_version <> '2026-12-24-v1' then raise exception 'The consent declaration has changed. Refresh and try again.'; end if;
  v_digits := translate(coalesce(auth.jwt()->>'phone',''), '+ ()-', '');
  if length(v_digits)=10 and left(v_digits,1)='0' then v_digits := '254' || substr(v_digits,2); end if;
  if length(v_digits)=12 and left(v_digits,3)='254' then v_auth_phone := '+' || v_digits; else v_auth_phone := null; end if;
  select * into v_intake from public.learner_intakes where id=p_intake_id for update;
  if not found then raise exception 'Learner registration not found'; end if;
  if v_auth_phone is null or v_auth_phone <> v_intake.guardian_phone_e164 then raise exception 'The verified phone number does not match the guardian contact on this application'; end if;
  insert into public.guardian_consent_records(intake_id,guardian_auth_user_id,guardian_phone_e164,declaration_version,declaration_text)
  values(p_intake_id,v_uid,v_intake.guardian_phone_e164,p_declaration_version,v_declaration);
  update public.learner_intakes set guardian_consent=true,guardian_consent_status='verified',
    guardian_consent_at=now(),guardian_consent_version=p_declaration_version,guardian_auth_user_id=v_uid,
    guardian_exception_status='none' where id=p_intake_id;
  return true;
end;
$function$;

create or replace function public.zeroq_public_track(p_zeroq_id text,p_kjsea_reference text)
returns jsonb language sql stable security definer set search_path=public
as $function$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',li.id,'zeroq_id',li.zeroq_id,'school',s.name,'status',li.status,'school_status',s.onboarding_status,
    'guardian_consent_status',li.guardian_consent_status,'guardian_exception_status',li.guardian_exception_status,
    'created_at',li.created_at
  )),'[]'::jsonb)
  from public.learner_intakes li left join public.schools s on s.id=li.selected_school_id
  where li.zeroq_id=upper(trim(p_zeroq_id)) and li.kjsea_reference=trim(p_kjsea_reference);
$function$;

revoke all on function public.zeroq_register_learner(text,date,text,text,text,text,text,text,uuid,text,text,boolean) from public,anon,authenticated;
revoke all on function public.zeroq_register_learner_v2(text,date,text,text,text,text,text,text,uuid,text,text) from public,authenticated;
grant execute on function public.zeroq_register_learner_v2(text,date,text,text,text,text,text,text,uuid,text,text) to anon;
revoke all on function public.zeroq_add_guardian_contact(text,text,text,text,text) from public,authenticated;
grant execute on function public.zeroq_add_guardian_contact(text,text,text,text,text) to anon;
revoke all on function public.zeroq_public_track(text,text) from public,authenticated;
grant execute on function public.zeroq_public_track(text,text) to anon;
revoke all on function public.zeroq_confirm_guardian_consent(uuid,text) from public,anon;
grant execute on function public.zeroq_confirm_guardian_consent(uuid,text) to authenticated;
