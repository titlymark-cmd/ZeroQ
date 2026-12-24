-- Public tracking is intentionally unauthenticated; all state-changing admission RPCs require a signed-in caller.
revoke all on function public.zeroq_book_slot(uuid, uuid) from public, anon;
revoke all on function public.zeroq_cancel_slot(uuid) from public, anon;
revoke all on function public.zeroq_gate_scan(text, uuid) from public, anon;
revoke all on function public.zeroq_get_pass(uuid) from public, anon;
revoke all on function public.zeroq_submit_application(uuid) from public, anon;
revoke all on function public.submit_zeroq_application(uuid) from public, anon;

grant execute on function public.zeroq_book_slot(uuid, uuid) to authenticated;
grant execute on function public.zeroq_cancel_slot(uuid) to authenticated;
grant execute on function public.zeroq_gate_scan(text, uuid) to authenticated;
grant execute on function public.zeroq_get_pass(uuid) to authenticated;
grant execute on function public.zeroq_submit_application(uuid) to authenticated;
grant execute on function public.submit_zeroq_application(uuid) to authenticated;
