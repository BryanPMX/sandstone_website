BEGIN;

CREATE TABLE public.client_agent_assignments (
    user_id uuid PRIMARY KEY
        REFERENCES auth.users(id) ON DELETE CASCADE,

    agent_slug text NOT NULL,

    assigned_at timestamptz NOT NULL DEFAULT now(),

    updated_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT client_agent_assignments_slug_check
        CHECK (
            agent_slug IN (
                'alejandro-gamboa',
                'jorge-gamboa-jr',
                'jorge-gamboa',
                'begona-gomez',
                'abril-hernandez'
            )
        )
);

ALTER TABLE public.client_agent_assignments
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.client_agent_assignments
    FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON TABLE public.client_agent_assignments
    TO authenticated;

CREATE POLICY "Clients can view own agent assignment"
    ON public.client_agent_assignments
    FOR SELECT
    TO authenticated
    USING (
        (SELECT auth.uid()) = user_id
        AND
        (SELECT auth.jwt() ->> 'is_anonymous') = 'false'
    );

CREATE INDEX client_agent_assignments_agent_idx
    ON public.client_agent_assignments (agent_slug);

CREATE FUNCTION public.set_client_agent_assignment_updated_at()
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

REVOKE ALL ON FUNCTION
    public.set_client_agent_assignment_updated_at()
    FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER client_agent_assignment_updated_at
    BEFORE UPDATE ON public.client_agent_assignments
    FOR EACH ROW
    EXECUTE FUNCTION
        public.set_client_agent_assignment_updated_at();

COMMIT;