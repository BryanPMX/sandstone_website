BEGIN;

CREATE TABLE public.client_journeys (
    user_id uuid PRIMARY KEY
        REFERENCES auth.users(id) ON DELETE CASCADE,

    journey_type text NOT NULL,

    completed_milestones smallint NOT NULL DEFAULT 0,

    created_at timestamptz NOT NULL DEFAULT now(),

    updated_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT client_journeys_type_check
        CHECK (journey_type IN ('buying', 'selling')),

    CONSTRAINT client_journeys_progress_check
        CHECK (completed_milestones BETWEEN 0 AND 5)
);

ALTER TABLE public.client_journeys
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.client_journeys
    FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON TABLE public.client_journeys
    TO authenticated;

CREATE POLICY "Clients can view own journey"
    ON public.client_journeys
    FOR SELECT
    TO authenticated
    USING (
        (SELECT auth.uid()) = user_id
        AND
        (SELECT auth.jwt() ->> 'is_anonymous') = 'false'
    );

CREATE FUNCTION public.set_client_journey_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.set_client_journey_updated_at()
    FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER client_journey_updated_at
    BEFORE UPDATE ON public.client_journeys
    FOR EACH ROW
    EXECUTE FUNCTION public.set_client_journey_updated_at();

COMMIT;