-- Allow school teachers to use the gate pass scanner and expose only aggregate school admission analytics.
create or replace function public.zeroq_gate_scan(p_token text, p_school uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  h text;
  r record;
  got uuid;
begin
  if not public.is_school_staff(p_school, array['gate_officer','school_admin','teacher']::public.app_role[]) then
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

create or replace function public.zeroq_gate_analytics(p_school uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  admitted bigint;
begin
  if auth.uid() is null
     or not public.is_school_staff(p_school, array['school_admin','teacher','gate_officer']::public.app_role[]) then
    raise exception 'not_allowed';
  end if;

  select count(*) into admitted
  from public.applications
  where school_id = p_school
    and status = 'accepted'
    and admission_number is not null;

  return jsonb_build_object(
    'admitted_count', admitted,
    'fees_generated', admitted * 180,
    'school_allocation', admitted * 30,
    'zeroq_share', admitted * 150
  );
end
$$;

revoke all on function public.zeroq_gate_analytics(uuid) from public, anon;
grant execute on function public.zeroq_gate_analytics(uuid) to authenticated;
