-- ZeroQ function permission hardening.
-- Policy helper functions remain executable for authenticated RLS checks,
-- but are not callable by anonymous users. Trigger functions are not RPC APIs.
revoke all on function public.is_platform_admin() from public, anon;
revoke all on function public.is_school_staff(uuid, public.app_role[]) from public, anon;
revoke all on function public.can_access_application(uuid) from public, anon;
grant execute on function public.is_platform_admin() to authenticated;
grant execute on function public.is_school_staff(uuid, public.app_role[]) to authenticated;
grant execute on function public.can_access_application(uuid) to authenticated;

revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.prevent_self_role_escalation() from public, anon, authenticated;
revoke all on function public.touch_updated_at() from public, anon, authenticated;

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = public
as $$ begin new.updated_at=now(); return new; end; $$;
