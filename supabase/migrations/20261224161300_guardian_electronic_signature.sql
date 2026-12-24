alter table public.guardian_consent_records
  add column if not exists signature_name text;

drop function if exists public.zeroq_confirm_guardian_consent(uuid,text);

create or replace function public.zeroq_confirm_guardian_consent_v2(
  p_intake_id uuid,
  p_declaration_version text,
  p_signature_name text
)
returns boolean language plpgsql security definer set search_path=public,auth
as $function$
declare
  v_uid uuid;
  v_auth_phone text;
  v_digits text;
  v_intake public.learner_intakes%rowtype;
  v_declaration constant text := 'I confirm that I am this learner''s parent or authorised guardian, that the information provided is accurate to the best of my knowledge, and I consent to the selected school processing this admission.';
begin
  v_uid := auth.uid();
  if v_uid is null then raise exception 'Verify the guardian mobile number first'; end if;
  if p_declaration_version <> '2026-12-24-v1' then raise exception 'The consent declaration has changed. Refresh and try again.'; end if;
  if char_length(trim(coalesce(p_signature_name,''))) not between 3 and 160 then raise exception 'Type the parent or guardian full name to sign'; end if;

  v_digits := translate(coalesce(auth.jwt()->>'phone',''), '+ ()-', '');
  if length(v_digits)=10 and left(v_digits,1)='0' then v_digits := '254' || substr(v_digits,2); end if;
  if length(v_digits)=12 and left(v_digits,3)='254' then v_auth_phone := '+' || v_digits; else v_auth_phone := null; end if;

  select * into v_intake from public.learner_intakes where id=p_intake_id for update;
  if not found then raise exception 'Learner registration not found'; end if;
  if v_auth_phone is null or v_auth_phone <> v_intake.guardian_phone_e164 then raise exception 'The verified phone number does not match the guardian contact on this application'; end if;
  if lower(trim(p_signature_name)) <> lower(trim(coalesce(v_intake.guardian_name,''))) then
    raise exception 'The signature name must match the guardian name entered for this learner';
  end if;

  insert into public.guardian_consent_records(
    intake_id,guardian_auth_user_id,guardian_phone_e164,declaration_version,declaration_text,signature_name
  ) values(
    p_intake_id,v_uid,v_intake.guardian_phone_e164,p_declaration_version,v_declaration,trim(p_signature_name)
  );

  update public.learner_intakes
  set guardian_consent=true,guardian_consent_status='verified',guardian_consent_at=now(),
      guardian_consent_version=p_declaration_version,guardian_auth_user_id=v_uid,guardian_exception_status='none'
  where id=p_intake_id;
  return true;
end;
$function$;

revoke all on function public.zeroq_confirm_guardian_consent_v2(uuid,text,text) from public,anon;
grant execute on function public.zeroq_confirm_guardian_consent_v2(uuid,text,text) to authenticated;
