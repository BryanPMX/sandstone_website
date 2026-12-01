BEGIN;

CREATE TABLE public.agent_showing_notes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    showing_id uuid NOT NULL
        REFERENCES public.showing_requests(id)
        ON DELETE CASCADE,
    author_id uuid NOT NULL DEFAULT auth.uid()
        REFERENCES auth.users(id),
    body text NOT NULL
        CHECK (char_length(trim(body)) BETWEEN 1 AND 10000),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.agent_showing_notes
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.agent_showing_notes
FROM PUBLIC, anon, authenticated;

GRANT SELECT, DELETE
ON public.agent_showing_notes
TO authenticated;

GRANT INSERT (showing_id, body)
ON public.agent_showing_notes
TO authenticated;

GRANT UPDATE (body)
ON public.agent_showing_notes
TO authenticated;

CREATE INDEX agent_showing_notes_showing_idx
ON public.agent_showing_notes(showing_id, created_at DESC);

CREATE POLICY "Staff view authorized showing notes"
ON public.agent_showing_notes
FOR SELECT TO authenticated
USING (
    (SELECT private.is_owner_administrator())
    OR (
        author_id = (SELECT auth.uid())
        AND EXISTS (
            SELECT 1
            FROM public.showing_requests s
            WHERE s.id = showing_id
              AND private.agent_can_access_client(s.user_id)
        )
    )
);

CREATE POLICY "Staff create authorized showing notes"
ON public.agent_showing_notes
FOR INSERT TO authenticated
WITH CHECK (
    author_id = (SELECT auth.uid())
    AND (
        (SELECT private.is_owner_administrator())
        OR EXISTS (
            SELECT 1
            FROM public.showing_requests s
            WHERE s.id = showing_id
              AND private.agent_can_access_client(s.user_id)
        )
    )
);

CREATE POLICY "Staff update authorized showing notes"
ON public.agent_showing_notes
FOR UPDATE TO authenticated
USING (
    (SELECT private.is_owner_administrator())
    OR (
        author_id = (SELECT auth.uid())
        AND EXISTS (
            SELECT 1
            FROM public.showing_requests s
            WHERE s.id = showing_id
              AND private.agent_can_access_client(s.user_id)
        )
    )
)
WITH CHECK (
    (SELECT private.is_owner_administrator())
    OR (
        author_id = (SELECT auth.uid())
        AND EXISTS (
            SELECT 1
            FROM public.showing_requests s
            WHERE s.id = showing_id
              AND private.agent_can_access_client(s.user_id)
        )
    )
);

CREATE POLICY "Staff delete authorized showing notes"
ON public.agent_showing_notes
FOR DELETE TO authenticated
USING (
    (SELECT private.is_owner_administrator())
    OR (
        author_id = (SELECT auth.uid())
        AND EXISTS (
            SELECT 1
            FROM public.showing_requests s
            WHERE s.id = showing_id
              AND private.agent_can_access_client(s.user_id)
        )
    )
);

CREATE TRIGGER set_agent_showing_note_updated_at
BEFORE UPDATE ON public.agent_showing_notes
FOR EACH ROW
EXECUTE FUNCTION private.set_staff_record_updated_at();

GRANT UPDATE (status, confirmed_at)
ON public.showing_requests
TO authenticated;

CREATE POLICY "Agents manage assigned client showings"
ON public.showing_requests
FOR UPDATE TO authenticated
USING (
    private.agent_can_access_client(user_id)
    AND status IN ('pending', 'confirmed')
)
WITH CHECK (
    private.agent_can_access_client(user_id)
    AND status IN ('confirmed', 'declined', 'completed', 'cancelled')
    AND (
        status <> 'confirmed'
        OR confirmed_at IS NOT NULL
    )
);

CREATE OR REPLACE FUNCTION private.enforce_agent_showing_transition()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
BEGIN
    IF private.agent_can_access_client(OLD.user_id) THEN

        IF OLD.status = 'pending'
           AND NEW.status NOT IN ('confirmed', 'declined')
        THEN
            RAISE EXCEPTION 'Invalid pending showing transition';
        END IF;

        IF OLD.status = 'confirmed'
           AND NEW.status NOT IN (
               'confirmed', 'completed', 'cancelled'
           )
        THEN
            RAISE EXCEPTION 'Invalid confirmed showing transition';
        END IF;

        IF OLD.status NOT IN ('pending', 'confirmed') THEN
            RAISE EXCEPTION 'Showing is already closed';
        END IF;

        IF NEW.status = 'confirmed'
           AND (
               NEW.confirmed_at IS NULL
               OR NEW.confirmed_at <= now()
           )
        THEN
            RAISE EXCEPTION 'Showing confirmation must be in the future';
        END IF;

        IF NEW.status = 'completed'
           AND (
               OLD.confirmed_at IS NULL
               OR OLD.confirmed_at > now()
               OR NEW.confirmed_at IS DISTINCT FROM OLD.confirmed_at
           )
        THEN
            RAISE EXCEPTION 'Showing cannot be completed yet';
        END IF;

        IF NEW.status IN ('declined', 'cancelled')
           AND NEW.confirmed_at IS DISTINCT FROM OLD.confirmed_at
        THEN
            RAISE EXCEPTION 'Cannot modify closed showing appointment';
        END IF;

    ELSIF current_user = 'authenticated' THEN

        IF NEW.confirmed_at IS DISTINCT FROM OLD.confirmed_at THEN
            RAISE EXCEPTION 'Appointment modification is not authorized';
        END IF;

    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION
private.enforce_agent_showing_transition()
FROM PUBLIC, anon, authenticated;

CREATE TRIGGER enforce_agent_showing_transition
BEFORE UPDATE ON public.showing_requests
FOR EACH ROW
EXECUTE FUNCTION private.enforce_agent_showing_transition();

COMMIT;