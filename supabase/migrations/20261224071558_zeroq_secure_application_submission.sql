-- Parent-controlled submission is a narrow, authenticated RPC.
-- It validates ownership and an open admissions window, then records a unique public reference.
create or replace function public.submit_zeroq_application(target_application uuid)
returns table(application_id uuid, application_number text, status public.application_status)
language plpgsql
security definer
set search_path = public
as $$
declare
  current_application public.applications%rowtype;
  new_number text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select a.* into current_application
  from public.applications a
  join public.learners l on l.id = a.learner_id
  where a.id = target_application
    and l.parent_id = auth.uid()
  for update of a;

  if not found then
    raise exception 'Application not found' using errcode = 'P0002';
  end if;
  if current_application.status <> 'draft' then
    raise exception 'Only draft applications can be submitted' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.admissions_periods p
    where p.id = current_application.admissions_period_id
      and p.status = 'open'
      and (p.opens_at is null or p.opens_at <= now())
      and (p.closes_at is null or p.closes_at >= now())
  ) then
    raise exception 'The admissions period is not currently open' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.application_documents d
    where d.application_id = current_application.id
  ) then
    raise exception 'Upload at least one supporting document before submitting' using errcode = '22023';
  end if;

  new_number := 'ZQ-' || to_char(now() at time zone 'UTC', 'YY') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));

  update public.applications a
  set status = 'submitted',
      application_number = new_number,
      submitted_at = now(),
      updated_at = now()
  where a.id = current_application.id;

  insert into public.audit_logs(actor_id, action, entity_type, entity_id, metadata)
  values (auth.uid(), 'application_submitted', 'application', current_application.id::text,
          jsonb_build_object('application_number', new_number));

  return query
  select a.id, a.application_number, a.status
  from public.applications a
  where a.id = current_application.id;
end;
$$;

revoke all on function public.submit_zeroq_application(uuid) from public, anon;
grant execute on function public.submit_zeroq_application(uuid) to authenticated;
