create or replace function public.zeroq_guard_learner()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  untrusted boolean := current_user in ('authenticated','anon');
  cycle_year integer;
begin
  if tg_op = 'INSERT' then
    if untrusted and new.consent_at is null then
      raise exception 'consent_required';
    end if;
    if new.consent_at is not null then
      new.consent_at := now();
    end if;

    select max(academic_year::integer)
      into cycle_year
      from public.admissions_periods
     where status = 'open'
       and academic_year ~ '^20[0-9]{2}$';

    if cycle_year is null then
      cycle_year := extract(year from now())::integer;
    end if;

    new.zeroq_id := 'ZQ-' || cycle_year::text || '-' ||
      upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
    return new;
  end if;

  if untrusted then
    if new.zeroq_id is distinct from old.zeroq_id
       or new.consent_at is distinct from old.consent_at
       or (new.parent_id <> old.parent_id and not zeroq_private.is_platform_admin()) then
      raise exception 'not_allowed';
    end if;
  end if;
  return new;
end;
$$;
