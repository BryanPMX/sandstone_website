BEGIN;

CREATE TABLE public.agent_google_event_snapshots (
    agent_id uuid PRIMARY KEY
        REFERENCES auth.users(id) ON DELETE CASCADE,

    calendar_id text NOT NULL,

    events jsonb NOT NULL DEFAULT '[]'::jsonb
        CHECK (jsonb_typeof(events) = 'array'),

    synced_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.agent_google_event_snapshots
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.agent_google_event_snapshots
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
ON TABLE public.agent_google_event_snapshots
TO service_role;

COMMIT;
