-- Application tracking is private to the authenticated parent account.
create or replace function public.zeroq_track(p_zeroq_id text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    jsonb_agg(jsonb_build_object(
      'school', s.name,
      'status', a.status,
      'application_number', a.application_number,
      'slot_starts_at', rs.starts_at
    )),
    '[]'::jsonb
  )
  from public.learners l
  join public.applications a on a.learner_id = l.id
  join public.schools s on s.id = a.school_id
  left join public.slot_bookings sb on sb.application_id = a.id
  left join public.reporting_slots rs on rs.id = sb.slot_id
  where l.zeroq_id = upper(trim(p_zeroq_id))
    and l.parent_id = auth.uid()
$$;

revoke all on function public.zeroq_track(text) from public, anon;
grant execute on function public.zeroq_track(text) to authenticated;
