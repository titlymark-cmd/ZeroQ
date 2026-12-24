-- Grant only the table operations required by the application.
-- Row-level security policies remain responsible for deciding which records
-- each authenticated user may read or change.
grant usage on schema public to anon, authenticated;
grant select on public.schools to anon;

grant select, insert, update, delete on public.admission_passes to authenticated;
grant select, insert, update, delete on public.admissions_periods to authenticated;
grant select, insert, update on public.application_documents to authenticated;
grant select, insert, update on public.applications to authenticated;
grant select, insert on public.audit_logs to authenticated;
grant select, insert on public.gate_scan_logs to authenticated;
grant select, insert, update, delete on public.learners to authenticated;
grant select on public.payment_transactions to authenticated;
grant select on public.profiles to authenticated;
grant select, insert, update, delete on public.reporting_slots to authenticated;
grant select, insert, update, delete on public.school_staff to authenticated;
grant select, insert, update, delete on public.schools to authenticated;
grant select on public.slot_bookings to authenticated;

grant execute on function public.assign_zeroq_staff(text, uuid, public.app_role) to authenticated;
grant execute on function public.submit_zeroq_application(uuid) to authenticated;
grant execute on function public.zeroq_book_slot(uuid, uuid) to authenticated;
grant execute on function public.zeroq_bootstrap_first_admin() to authenticated;
grant execute on function public.zeroq_cancel_slot(uuid) to authenticated;
grant execute on function public.zeroq_gate_scan(text, uuid) to authenticated;
grant execute on function public.zeroq_get_pass(uuid) to authenticated;
grant execute on function public.zeroq_submit_application(uuid) to authenticated;
grant execute on function public.zeroq_track(text) to authenticated;
