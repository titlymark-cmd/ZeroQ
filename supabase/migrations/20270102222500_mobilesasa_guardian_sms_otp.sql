-- Mobile Sasa-backed guardian SMS OTP. Codes are hashed and can only be consumed by the server.
alter table public.guardian_consent_records
  alter column guardian_auth_user_id drop not null;

alter table public.guardian_consent_records
  add column if not exists consent_method text not null default 'supabase_phone_auth';

create table if not exists public.guardian_sms_otps (
  id uuid primary key default gen_random_uuid(),
  intake_id uuid not null references public.learner_intakes(id) on delete cascade,
  phone_e164 text not null,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0 check (attempts between 0 and 5),
  consumed_at timestamptz,
  mobilesasa_message_id text,
  created_at timestamptz not null default now()
);
create index if not exists guardian_sms_otps_lookup_idx
  on public.guardian_sms_otps(intake_id, phone_e164, created_at desc);
alter table public.guardian_sms_otps enable row level security;
revoke all on public.guardian_sms_otps from anon, authenticated;
grant all on public.guardian_sms_otps to service_role;

create or replace function public.zeroq_verify_guardian_sms_otp(
  p_intake_id uuid,
  p_phone_e164 text,
  p_code_hash text,
  p_signature_name text,
  p_declaration_version text
) returns boolean
language plpgsql security definer
set search_path = public
as $$
declare
  v_otp public.guardian_sms_otps%rowtype;
  v_intake public.learner_intakes%rowtype;
  v_declaration constant text := 'I confirm that I am this learner''s parent or authorised guardian, that the information provided is accurate to the best of my knowledge, and I consent to the selected school processing this admission.';
begin
  if p_declaration_version <> '2026-12-24-v1' then
    raise exception 'The consent declaration has changed. Refresh and try again.';
  end if;
  if char_length(trim(coalesce(p_signature_name,''))) not between 3 and 160 then
    raise exception 'Enter the guardian full name as an electronic signature.';
  end if;

  select * into v_intake from public.learner_intakes
  where id=p_intake_id for update;
  if not found then raise exception 'Learner registration not found.'; end if;
  if v_intake.guardian_phone_e164 is distinct from p_phone_e164 then
    raise exception 'The phone number does not match the saved guardian contact.';
  end if;
  if lower(trim(coalesce(v_intake.guardian_name,''))) <> lower(trim(p_signature_name)) then
    raise exception 'The signature name must match the saved guardian name.';
  end if;

  select * into v_otp from public.guardian_sms_otps
  where intake_id=p_intake_id and phone_e164=p_phone_e164
    and consumed_at is null
  order by created_at desc limit 1 for update;

  if not found or v_otp.expires_at <= now() or v_otp.attempts >= 5 then
    raise exception 'This code has expired or the maximum attempts were used. Request a new code.';
  end if;
  if v_otp.code_hash <> p_code_hash then
    update public.guardian_sms_otps set attempts=attempts+1 where id=v_otp.id;
    raise exception 'Incorrect verification code. Check the code and try again.';
  end if;

  update public.guardian_sms_otps set consumed_at=now() where id=v_otp.id;
  insert into public.guardian_consent_records(
    intake_id,guardian_auth_user_id,guardian_phone_e164,declaration_version,
    declaration_text,signature_name,consent_method
  ) values (
    p_intake_id,null,p_phone_e164,p_declaration_version,
    v_declaration,trim(p_signature_name),'mobilesasa_sms_otp'
  );

  update public.learner_intakes
  set guardian_consent=true,guardian_consent_status='verified',
      guardian_consent_at=now(),guardian_consent_version=p_declaration_version
  where id=p_intake_id;
  return true;
end;
$$;

revoke all on function public.zeroq_verify_guardian_sms_otp(uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.zeroq_verify_guardian_sms_otp(uuid,text,text,text,text) to service_role;
