-- Phone OTP used only for guardian consent must not create a parent dashboard profile.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path=public
as $function$
begin
  if coalesce(new.raw_user_meta_data->>'auth_purpose','') = 'guardian_consent' then
    return new;
  end if;

  insert into public.profiles(id,full_name,phone,role)
  values(
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'),''),''),
    coalesce(new.phone,nullif(trim(new.raw_user_meta_data->>'phone'),'')),
    'parent'
  )
  on conflict(id) do nothing;
  return new;
end;
$function$;
