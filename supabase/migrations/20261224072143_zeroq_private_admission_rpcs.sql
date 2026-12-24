-- Keep privileged admission operations in the non-exposed schema.
-- Thin SECURITY INVOKER wrappers preserve the app RPC names while the private
-- implementation performs its own auth.uid() ownership/staff checks.
alter function public.zeroq_book_slot(uuid, uuid) set schema zeroq_private;
alter function public.zeroq_cancel_slot(uuid) set schema zeroq_private;
alter function public.zeroq_gate_scan(text, uuid) set schema zeroq_private;
alter function public.zeroq_get_pass(uuid) set schema zeroq_private;
alter function public.zeroq_submit_application(uuid) set schema zeroq_private;
alter function public.zeroq_track(text) set schema zeroq_private;
alter function public.submit_zeroq_application(uuid) set schema zeroq_private;

create or replace function public.zeroq_book_slot(p_application uuid, p_slot uuid)
returns timestamptz language sql security invoker set search_path = public, zeroq_private
as $$ select zeroq_private.zeroq_book_slot(p_application, p_slot) $$;
create or replace function public.zeroq_cancel_slot(p_application uuid)
returns void language sql security invoker set search_path = public, zeroq_private
as $$ select zeroq_private.zeroq_cancel_slot(p_application) $$;
create or replace function public.zeroq_gate_scan(p_token text, p_school uuid)
returns jsonb language sql security invoker set search_path = public, zeroq_private
as $$ select zeroq_private.zeroq_gate_scan(p_token, p_school) $$;
create or replace function public.zeroq_get_pass(p_application uuid)
returns text language sql security invoker set search_path = public, zeroq_private
as $$ select zeroq_private.zeroq_get_pass(p_application) $$;
create or replace function public.zeroq_submit_application(p_application uuid)
returns void language sql security invoker set search_path = public, zeroq_private
as $$ select zeroq_private.zeroq_submit_application(p_application) $$;
create or replace function public.zeroq_track(p_zeroq_id text)
returns jsonb language sql security invoker set search_path = public, zeroq_private
as $$ select zeroq_private.zeroq_track(p_zeroq_id) $$;
create or replace function public.submit_zeroq_application(target_application uuid)
returns table(application_id uuid, application_number text, status public.application_status)
language sql security invoker set search_path = public, zeroq_private
as $$ select * from zeroq_private.submit_zeroq_application(target_application) $$;

grant execute on function zeroq_private.zeroq_book_slot(uuid, uuid) to authenticated;
grant execute on function zeroq_private.zeroq_cancel_slot(uuid) to authenticated;
grant execute on function zeroq_private.zeroq_gate_scan(text, uuid) to authenticated;
grant execute on function zeroq_private.zeroq_get_pass(uuid) to authenticated;
grant execute on function zeroq_private.zeroq_submit_application(uuid) to authenticated;
grant execute on function zeroq_private.zeroq_track(text) to authenticated;
grant execute on function zeroq_private.submit_zeroq_application(uuid) to authenticated;

revoke all on function public.zeroq_book_slot(uuid, uuid) from public, anon;
revoke all on function public.zeroq_cancel_slot(uuid) from public, anon;
revoke all on function public.zeroq_gate_scan(text, uuid) from public, anon;
revoke all on function public.zeroq_get_pass(uuid) from public, anon;
revoke all on function public.zeroq_submit_application(uuid) from public, anon;
revoke all on function public.zeroq_track(text) from public, anon;
revoke all on function public.submit_zeroq_application(uuid) from public, anon;

grant execute on function public.zeroq_book_slot(uuid, uuid) to authenticated;
grant execute on function public.zeroq_cancel_slot(uuid) to authenticated;
grant execute on function public.zeroq_gate_scan(text, uuid) to authenticated;
grant execute on function public.zeroq_get_pass(uuid) to authenticated;
grant execute on function public.zeroq_submit_application(uuid) to authenticated;
grant execute on function public.zeroq_track(text) to authenticated;
grant execute on function public.submit_zeroq_application(uuid) to authenticated;
