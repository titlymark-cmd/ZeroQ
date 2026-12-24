-- Prevent users from elevating their own profile role through the profile update policy.
create or replace function public.prevent_self_role_escalation()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if new.role is distinct from old.role and not public.is_platform_admin() then
    raise exception 'Only a platform administrator can change account roles';
  end if;
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists protect_profile_role on public.profiles;
create trigger protect_profile_role
before update on public.profiles
for each row execute procedure public.prevent_self_role_escalation();

create or replace function public.touch_updated_at()
returns trigger language plpgsql
as $$ begin new.updated_at = now(); return new; end; $$;

drop trigger if exists touch_learners_updated_at on public.learners;
create trigger touch_learners_updated_at before update on public.learners
for each row execute procedure public.touch_updated_at();

drop trigger if exists touch_applications_updated_at on public.applications;
create trigger touch_applications_updated_at before update on public.applications
for each row execute procedure public.touch_updated_at();
