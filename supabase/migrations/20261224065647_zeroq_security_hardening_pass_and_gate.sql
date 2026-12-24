-- Admission-pass lifecycle and write guards for learner, application and document records.
alter table public.admission_passes
  add column if not exists used_at timestamptz;

alter table public.gate_scan_logs
  drop constraint if exists gate_scan_logs_outcome_check;
alter table public.gate_scan_logs
  add constraint gate_scan_logs_outcome_check
  check (outcome in ('valid','invalid','revoked','expired','wrong_school','already_used'));

create or replace function public.zeroq_guard_application()
returns trigger language plpgsql set search_path = public
as $$
declare
  untrusted boolean := current_user in ('authenticated','anon');
  sid uuid;
  staff boolean;
begin
  if tg_op = 'INSERT' then sid := new.school_id; else sid := old.school_id; end if;
  staff := public.is_platform_admin() or public.is_school_staff(sid, array['school_admin']::public.app_role[]);

  if tg_op = 'INSERT' then
    if untrusted and not staff then
      if not exists (select 1 from public.schools where id = new.school_id and is_active) then
        raise exception 'school_not_available';
      end if;
      if not exists (
        select 1 from public.admissions_periods
        where id = new.admissions_period_id and status = 'open'
          and (opens_at is null or opens_at <= now())
          and (closes_at is null or closes_at >= now())
      ) then raise exception 'admissions_closed'; end if;
      new.status := 'draft';
      new.submitted_at := null;
      new.decision_at := null;
      new.decision_note := null;
      new.reviewed_by := null;
    end if;
    if new.application_number is null then
      new.application_number := 'ZQ-' || to_char(now(),'YYMM') || '-' ||
        upper(substr(replace(gen_random_uuid()::text,'-',''),1,6));
    end if;
    return new;
  end if;

  if untrusted and not staff then
    if new.school_id <> old.school_id or new.learner_id <> old.learner_id
       or new.admissions_period_id <> old.admissions_period_id
       or new.application_number is distinct from old.application_number
       or new.status <> old.status
       or new.submitted_at is distinct from old.submitted_at
       or new.decision_at is distinct from old.decision_at
       or new.decision_note is distinct from old.decision_note
       or new.reviewed_by is distinct from old.reviewed_by then
      raise exception 'not_allowed';
    end if;
  elsif untrusted and staff then
    if new.status is distinct from old.status then
      new.decision_at := now();
      new.reviewed_by := auth.uid();
    end if;
  end if;
  return new;
end
$$;

create or replace function public.zeroq_guard_document()
returns trigger language plpgsql set search_path = public
as $$
declare untrusted boolean := current_user in ('authenticated','anon');
begin
  if tg_op = 'INSERT' then
    if untrusted then
      new.status := 'pending';
      new.reviewed_by := null;
      new.reviewed_at := null;
      new.review_note := null;
    end if;
    return new;
  end if;
  if untrusted then
    if new.application_id <> old.application_id
       or new.storage_path <> old.storage_path
       or new.document_type <> old.document_type then
      raise exception 'not_allowed';
    end if;
    if new.status is distinct from old.status then
      new.reviewed_by := auth.uid();
      new.reviewed_at := now();
    end if;
  end if;
  return new;
end
$$;

create or replace function public.zeroq_guard_learner()
returns trigger language plpgsql set search_path = public
as $$
declare untrusted boolean := current_user in ('authenticated','anon');
begin
  if tg_op = 'INSERT' then
    if untrusted and new.consent_at is null then raise exception 'consent_required'; end if;
    if new.consent_at is not null then new.consent_at := now(); end if;
    new.zeroq_id := 'ZQ-' || to_char(now(),'YYYY') || '-' ||
      upper(substr(replace(gen_random_uuid()::text,'-',''),1,10));
    return new;
  end if;
  if untrusted then
    if new.zeroq_id is distinct from old.zeroq_id
       or new.consent_at is distinct from old.consent_at
       or (new.parent_id <> old.parent_id and not public.is_platform_admin()) then
      raise exception 'not_allowed';
    end if;
  end if;
  return new;
end
$$;

drop trigger if exists zeroq_guard_app_ins on public.applications;
create trigger zeroq_guard_app_ins before insert on public.applications
for each row execute function public.zeroq_guard_application();
drop trigger if exists zeroq_guard_app_upd on public.applications;
create trigger zeroq_guard_app_upd before update on public.applications
for each row execute function public.zeroq_guard_application();

drop trigger if exists zeroq_guard_doc_ins on public.application_documents;
create trigger zeroq_guard_doc_ins before insert on public.application_documents
for each row execute function public.zeroq_guard_document();
drop trigger if exists zeroq_guard_doc_upd on public.application_documents;
create trigger zeroq_guard_doc_upd before update on public.application_documents
for each row execute function public.zeroq_guard_document();

drop trigger if exists zeroq_guard_learner_ins on public.learners;
create trigger zeroq_guard_learner_ins before insert on public.learners
for each row execute function public.zeroq_guard_learner();
drop trigger if exists zeroq_guard_learner_upd on public.learners;
create trigger zeroq_guard_learner_upd before update on public.learners
for each row execute function public.zeroq_guard_learner();

create or replace function public.zeroq_gate_scan(p_token text, p_school uuid)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare h text; r record; got uuid;
begin
  if not public.is_school_staff(p_school, array['gate_officer','school_admin']::public.app_role[]) then
    return jsonb_build_object('result','red','reason','not_staff');
  end if;
  h := encode(sha256(convert_to(upper(trim(p_token)),'utf8')),'hex');
  select p.id pass_id, p.status pstatus, p.expires_at, p.used_at, a.school_id, a.status astatus,
         l.first_name || ' ' || l.last_name as name
    into r
    from admission_passes p
    join applications a on a.id = p.application_id
    join learners l on l.id = a.learner_id
   where p.token_hash = h;
  if not found then
    insert into gate_scan_logs(school_id, scanned_by, outcome) values (p_school, auth.uid(), 'invalid');
    return jsonb_build_object('result','red','reason','not_found');
  end if;
  if r.school_id <> p_school then
    insert into gate_scan_logs(pass_id, school_id, scanned_by, outcome) values (r.pass_id, p_school, auth.uid(), 'wrong_school');
    return jsonb_build_object('result','red','reason','wrong_school');
  end if;
  if r.pstatus = 'revoked' then
    insert into gate_scan_logs(pass_id, school_id, scanned_by, outcome) values (r.pass_id, p_school, auth.uid(), 'revoked');
    return jsonb_build_object('result','red','reason','revoked');
  end if;
  if r.pstatus = 'expired' or (r.expires_at is not null and r.expires_at < now()) or r.astatus <> 'accepted' then
    insert into gate_scan_logs(pass_id, school_id, scanned_by, outcome) values (r.pass_id, p_school, auth.uid(), 'expired');
    return jsonb_build_object('result','red','reason','expired');
  end if;
  update admission_passes set used_at = now() where id = r.pass_id and used_at is null returning id into got;
  if got is null then
    insert into gate_scan_logs(pass_id, school_id, scanned_by, outcome) values (r.pass_id, p_school, auth.uid(), 'already_used');
    return jsonb_build_object('result','amber','reason','already_admitted','name',r.name);
  end if;
  insert into gate_scan_logs(pass_id, school_id, scanned_by, outcome) values (r.pass_id, p_school, auth.uid(), 'valid');
  return jsonb_build_object('result','green','name',r.name);
end
$$;

create or replace function public.zeroq_get_pass(p_application uuid)
returns text language plpgsql security definer set search_path = public
as $$
declare tok text; h text; p admission_passes;
begin
  if not exists (
    select 1 from applications a join learners l on l.id = a.learner_id
    where a.id = p_application and l.parent_id = auth.uid() and a.status = 'accepted'
  ) then raise exception 'not_allowed'; end if;
  if not exists (select 1 from application_documents where application_id = p_application)
     or exists (select 1 from application_documents where application_id = p_application and status <> 'verified') then
    raise exception 'documents_not_verified';
  end if;
  select * into p from admission_passes where application_id = p_application;
  if found and p.used_at is not null then raise exception 'already_admitted'; end if;
  if found and p.status = 'revoked' then raise exception 'pass_revoked'; end if;
  tok := upper(substr(replace(gen_random_uuid()::text,'-',''),1,10));
  h := encode(sha256(convert_to(tok,'utf8')),'hex');
  insert into admission_passes(application_id, token_hash, status, expires_at)
    values (p_application, h, 'active', now() + interval '90 days')
  on conflict (application_id) do update set token_hash = excluded.token_hash, expires_at = excluded.expires_at;
  insert into audit_logs(actor_id, action, entity_type, entity_id)
    values (auth.uid(), 'pass_issued', 'application', p_application::text);
  return tok;
end
$$;

create or replace function public.zeroq_submit_application(p_application uuid)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if not exists (
    select 1 from applications a join learners l on l.id = a.learner_id
    where a.id = p_application and l.parent_id = auth.uid() and a.status = 'draft'
  ) then raise exception 'not_allowed'; end if;
  if not exists (select 1 from application_documents where application_id = p_application) then
    raise exception 'documents_required';
  end if;
  update applications set status = 'submitted', submitted_at = now() where id = p_application;
  insert into audit_logs(actor_id, action, entity_type, entity_id)
    values (auth.uid(), 'submit', 'application', p_application::text);
end
$$;
