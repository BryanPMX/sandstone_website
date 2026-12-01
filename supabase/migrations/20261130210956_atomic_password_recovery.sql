-- Sandstone Real Estate Group
-- SEC.7: Atomic password recovery authorization

CREATE TABLE private.recovery_authorizations (
    session_id uuid PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    token_hash text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    expires_at timestamptz NOT NULL,
    consumed_at timestamptz,

    CONSTRAINT recovery_token_hash_check
        CHECK (token_hash ~ '^[a-f0-9]{64}$'),

    CONSTRAINT recovery_expiration_check
        CHECK (
            expires_at > created_at
            AND expires_at <= created_at + interval '10 minutes'
        )
);

ALTER TABLE private.recovery_authorizations
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE private.recovery_authorizations
    FROM PUBLIC, anon, authenticated, service_role;

CREATE INDEX recovery_authorizations_user_idx
    ON private.recovery_authorizations (user_id);

CREATE INDEX recovery_authorizations_expiry_idx
    ON private.recovery_authorizations (expires_at);

CREATE FUNCTION private.consume_recovery_authorization(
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
              FROM auth.sessions AS s
              WHERE s.id = r.session_id
                AND s.user_id = r.user_id
                AND (
                    s.not_after IS NULL
                    OR s.not_after > clock_timestamp()
                )
          )
        RETURNING r.session_id
    )
    SELECT EXISTS (SELECT 1 FROM consumed);
$function$;

REVOKE ALL ON FUNCTION private.consume_recovery_authorization(
    uuid, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
