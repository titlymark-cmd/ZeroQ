alter table public.learner_intakes add column if not exists zeroq_id text unique;

drop policy if exists "Public can submit learner intake" on public.learner_intakes;
revoke insert on public.learner_intakes from anon, authenticated;

create or replace function public.zeroq_register_learner(
  p_full_name text, p_date_of_birth date, p_kjsea_reference text, p_junior_school text,
  p_county text, p_guardian_name text, p_guardian_relationship text, p_guardian_phone text,
  p_selected_school_id uuid, p_boarding_preference text, p_career_interests text, p_guardian_consent boolean
) returns text
language plpgsql security definer set search_path = public
as $function$
declare v_zeroq_id text; v_year text;
begin
  if p_guardian_consent is distinct from true then raise exception 'Guardian consent is required'; end if;
  if char_length(trim(coalesce(p_full_name,''))) not between 3 and 160 then raise exception 'Enter the learner full name'; end if;
  if p_date_of_birth is null or p_date_of_birth > current_date then raise exception 'Enter a valid date of birth'; end if;
  if char_length(trim(coalesce(p_kjsea_reference,''))) not between 3 and 100 then raise exception 'Enter the KJSEA assessment reference'; end if;
  if char_length(trim(coalesce(p_junior_school,''))) not between 2 and 160 then raise exception 'Enter the current junior school'; end if;
  if char_length(trim(coalesce(p_county,''))) not between 2 and 80 then raise exception 'Select a county'; end if;
  if char_length(trim(coalesce(p_guardian_name,''))) not between 3 and 160 then raise exception 'Enter the guardian name'; end if;
  if p_guardian_relationship not in ('Parent','Guardian','Other') then raise exception 'Choose a valid guardian relationship'; end if;
  if p_guardian_phone !~ '^(\+254|0)[0-9]{9}$' then raise exception 'Enter a valid Kenyan mobile number'; end if;
  if p_selected_school_id is null or not exists (select 1 from public.schools where id=p_selected_school_id and is_active=true) then raise exception 'Choose a listed senior school'; end if;
  if p_boarding_preference not in ('Boarding','Day','Either') then raise exception 'Choose a boarding preference'; end if;
  if char_length(coalesce(p_career_interests,'')) > 300 then raise exception 'Career interests are too long'; end if;
  select coalesce((select academic_year from public.admissions_periods where status='open' order by created_at desc limit 1),extract(year from current_date)::text) into v_year;
  v_zeroq_id := 'ZQ-' || v_year || '-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,10));
  insert into public.learner_intakes (zeroq_id,learner_full_name,date_of_birth,kjsea_reference,junior_school,county,guardian_name,guardian_relationship,guardian_phone,selected_school_id,boarding_preference,career_interests,guardian_consent,status)
  values (v_zeroq_id,trim(p_full_name),p_date_of_birth,trim(p_kjsea_reference),trim(p_junior_school),trim(p_county),trim(p_guardian_name),p_guardian_relationship,trim(p_guardian_phone),p_selected_school_id,p_boarding_preference,nullif(trim(coalesce(p_career_interests,'')),''),true,'pending');
  return v_zeroq_id;
end;
$function$;
revoke all on function public.zeroq_register_learner(text,date,text,text,text,text,text,text,uuid,text,text,boolean) from public;
grant execute on function public.zeroq_register_learner(text,date,text,text,text,text,text,text,uuid,text,text,boolean) to anon, authenticated;

create or replace function public.zeroq_public_track(p_zeroq_id text,p_kjsea_reference text)
returns jsonb language sql stable security definer set search_path=public
as $function$
  select coalesce(jsonb_agg(jsonb_build_object('zeroq_id',li.zeroq_id,'school',s.name,'status',li.status,'school_status',s.onboarding_status,'created_at',li.created_at)),'[]'::jsonb)
  from public.learner_intakes li left join public.schools s on s.id=li.selected_school_id
  where li.zeroq_id=upper(trim(p_zeroq_id)) and li.kjsea_reference=trim(p_kjsea_reference);
$function$;
revoke all on function public.zeroq_public_track(text,text) from public;
grant execute on function public.zeroq_public_track(text,text) to anon, authenticated;
