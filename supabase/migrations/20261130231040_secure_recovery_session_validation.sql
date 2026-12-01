-- Sandstone: SEC.7 secure recovery session validation

CREATE VIEW private.recovery_active_sessions
WITH (
    security_barrier = true,
    security_invoker = false
)
AS
SELECT id, user_id, not_after
FROM auth.sessions
WHERE not_after IS NULL
   OR not_after > clock_timestamp();

REVOKE ALL ON private.recovery_active_sessions
FROM PUBLIC, anon, authenticated, service_role,
     sandstone_recovery_server;

GRANT SELECT ON private.recovery_active_sessions
TO sandstone_recovery_server;

CREATE OR REPLACE FUNCTION private.consume_recovery_authorization(
    p_user_id uuid,
    p_session_id uuid,
    p_token_hash text
)
RETURNS boolean
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    WITH consumed AS (
        UPDATE private.recovery_authorizations AS r
        SET consumed_at = clock_timestamp()
        WHERE r.user_id = p_user_id
          AND r.session_id = p_session_id
          AND r.token_hash = p_token_hash
          AND r.consumed_at IS NULL
          AND r.expires_at > clock_timestamp()
          AND EXISTS (
              SELECT 1
              FROM private.recovery_active_sessions AS s
              WHERE s.id = r.session_id
                AND s.user_id = r.user_id
          )
        RETURNING r.session_id
    )
    SELECT EXISTS (SELECT 1 FROM consumed);
$function$;

REVOKE ALL ON FUNCTION
    private.consume_recovery_authorization(uuid, uuid, text)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    private.consume_recovery_authorization(uuid, uuid, text)
TO sandstone_recovery_server;

-- Remove obsolete direct session access

REVOKE SELECT (id, user_id, not_after)
ON auth.sessions
FROM sandstone_recovery_server;

REVOKE USAGE ON SCHEMA auth
FROM sandstone_recovery_server;

