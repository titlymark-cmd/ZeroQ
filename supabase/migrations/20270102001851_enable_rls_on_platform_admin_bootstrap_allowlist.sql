-- Defense-in-depth for the one-time platform-admin bootstrap allowlist.
-- The table is intentionally not exposed to browser roles. Access is mediated
-- by narrowly scoped SECURITY DEFINER functions owned by postgres.
ALTER TABLE zeroq_private.platform_admin_bootstrap_allowlist
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE zeroq_private.platform_admin_bootstrap_allowlist
  FROM PUBLIC, anon, authenticated, service_role;

-- No client-facing policies are intentionally created. The table must remain
-- inaccessible to direct Data API queries; owner-executed bootstrap functions
-- retain their controlled access and enforce verified-email/first-admin checks.
