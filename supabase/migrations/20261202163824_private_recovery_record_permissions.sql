BEGIN;

REVOKE ALL ON TABLE
    private.recovery_authorizations,
    private.recovery_active_sessions
FROM PUBLIC, anon, authenticated;

ALTER TABLE private.recovery_authorizations
    ENABLE ROW LEVEL SECURITY;

-- Preserve the dedicated recovery server role and
-- its existing narrowly scoped permissions.
--
-- recovery_active_sessions is intentionally left
-- unchanged with respect to RLS because its dedicated
-- server access requires separate policy review.

COMMIT;