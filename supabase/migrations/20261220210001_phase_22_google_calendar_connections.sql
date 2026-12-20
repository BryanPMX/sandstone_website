BEGIN;

CREATE TABLE public.agent_google_calendar_connections (
    agent_id uuid PRIMARY KEY
        REFERENCES auth.users(id) ON DELETE CASCADE,

    calendar_id text,
    encrypted_refresh_token text,
    connected_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT calendar_connection_token_check
    CHECK (
        encrypted_refresh_token IS NULL
        OR calendar_id IS NOT NULL
    )
);

ALTER TABLE public.agent_google_calendar_connections
ENABLE ROW LEVEL SECURITY;

REVOKE ALL
ON TABLE public.agent_google_calendar_connections
FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT, INSERT, UPDATE, DELETE
ON TABLE public.agent_google_calendar_connections
TO service_role;

-- No browser role receives direct access, including agents.
-- Authorized server operations determine agent identity
-- from the existing Sandstone session.

COMMIT;