-- Restore the intended table privileges while retaining row-level security.
-- Access remains restricted by the existing scoped policies on zeroq_verification_criteria.
grant select, insert, update on table public.zeroq_verification_criteria to authenticated;
grant all privileges on table public.zeroq_verification_criteria to service_role;
-- Invitation creation is performed only by the server-side service-role client.
grant select, insert, update on table public.school_invitations to service_role;
grant select, insert, update, delete on table public.school_staff to service_role;
