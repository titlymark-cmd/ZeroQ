-- Learner registration must be allowed before guardian OTP consent is completed.
-- The previous check required guardian_consent = true for every row, which
-- contradicted the learner-first workflow and rejected all new registrations.
-- Keep the actual admission safeguard: a learner cannot be marked verified
-- until guardian consent is true or an authorised school exception is approved.
alter table public.learner_intakes
  drop constraint if exists learner_intakes_guardian_consent_check;

alter table public.learner_intakes
  add constraint learner_intakes_guardian_consent_check
  check (
    guardian_consent = true
    or status <> 'verified'
    or guardian_exception_status = 'approved'
  );
