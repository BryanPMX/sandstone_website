BEGIN;

GRANT USAGE ON SCHEMA auth
TO sandstone_recovery_server;

CREATE POLICY sandstone_recovery_active_sessions
ON auth.sessions
FOR SELECT
TO sandstone_recovery_server
USING (
    not_after IS NULL
    OR not_after > now()
);

COMMIT;
