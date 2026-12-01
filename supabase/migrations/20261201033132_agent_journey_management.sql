BEGIN;

GRANT INSERT (user_id, journey_type, completed_milestones)
ON public.client_journeys
TO authenticated;

GRANT UPDATE (completed_milestones)
ON public.client_journeys
TO authenticated;

CREATE POLICY "Agents start assigned client journeys"
ON public.client_journeys
FOR INSERT TO authenticated
WITH CHECK (
    private.agent_can_access_client(user_id)
    AND completed_milestones = 0
);

CREATE POLICY "Agents update assigned client journeys"
ON public.client_journeys
FOR UPDATE TO authenticated
USING (
    private.agent_can_access_client(user_id)
)
WITH CHECK (
    private.agent_can_access_client(user_id)
    AND completed_milestones BETWEEN 0 AND 5
);

CREATE OR REPLACE FUNCTION private.enforce_agent_journey_progress()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
BEGIN
    IF current_user = 'authenticated' THEN

        IF NOT private.agent_can_access_client(OLD.user_id) THEN
            RAISE EXCEPTION 'Journey modification is not authorized';
        END IF;

        IF NEW.user_id IS DISTINCT FROM OLD.user_id
           OR NEW.journey_type IS DISTINCT FROM OLD.journey_type
        THEN
            RAISE EXCEPTION 'Journey identity cannot be modified';
        END IF;

        IF abs(
            NEW.completed_milestones - OLD.completed_milestones
        ) > 1 THEN
            RAISE EXCEPTION 'Update one milestone at a time';
        END IF;

    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.enforce_agent_journey_progress()
FROM PUBLIC, anon, authenticated;

CREATE TRIGGER enforce_agent_journey_progress
BEFORE UPDATE ON public.client_journeys
FOR EACH ROW
EXECUTE FUNCTION private.enforce_agent_journey_progress();

COMMIT;