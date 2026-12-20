BEGIN;

-- Clients are read-only participants.
DROP POLICY "Clients can create own showing requests"
ON public.showing_requests;

DROP POLICY "Clients can cancel own pending requests"
ON public.showing_requests;

DROP POLICY "Clients can view own showing requests"
ON public.showing_requests;

REVOKE INSERT (client_notes)
ON public.showing_requests
FROM authenticated;

-- Clients see appointments scheduled for their own account only.
CREATE POLICY "Clients view their scheduled showings"
ON public.showing_requests
FOR SELECT TO authenticated
USING (
    user_id = (SELECT auth.uid())
    AND (SELECT auth.jwt() ->> 'is_anonymous') = 'false'
    AND confirmed_at IS NOT NULL
    AND status IN ('confirmed', 'completed', 'cancelled')
);

-- Assigned agents can create confirmed appointments.
GRANT INSERT (
    user_id,
    listing_id,
    spark_id,
    listing_source,
    requested_at,
    confirmed_at,
    status
)
ON public.showing_requests
TO authenticated;

CREATE POLICY "Agents schedule assigned client showings"
ON public.showing_requests
FOR INSERT TO authenticated
WITH CHECK (
    private.agent_can_access_client(user_id)
    AND status = 'confirmed'
    AND confirmed_at IS NOT NULL
    AND confirmed_at > now()
    AND confirmed_at = requested_at
    AND confirmed_at <= now() + interval '90 days'
    AND client_notes IS NULL
);

-- Preserve the existing notification trigger.
-- Direct confirmed inserts now receive the correct notification.
CREATE OR REPLACE FUNCTION private.notify_client_of_showing()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    event_title text;
    event_body text;
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.status = 'confirmed' THEN
            event_title := 'Showing scheduled';
            event_body := 'Your agent has scheduled a property showing. Visit My Showings for details.';
        ELSE
            event_title := 'Showing request submitted';
            event_body := 'Your showing request has been received.';
        END IF;

    ELSIF OLD.status IS DISTINCT FROM NEW.status THEN
        CASE NEW.status
            WHEN 'confirmed' THEN
                event_title := 'Showing confirmed';
                event_body := 'Your property showing has been confirmed.';

            WHEN 'declined' THEN
                event_title := 'Showing request declined';
                event_body := 'Your showing request could not be confirmed.';

            WHEN 'cancelled' THEN
                event_title := 'Showing cancelled';
                event_body := 'Your property showing has been cancelled.';

            WHEN 'completed' THEN
                event_title := 'Showing completed';
                event_body := 'Your property showing has been marked complete.';

            WHEN 'pending' THEN
                event_title := 'Showing request pending';
                event_body := 'Your showing request is awaiting confirmation.';
        END CASE;

    ELSIF OLD.confirmed_at IS DISTINCT FROM NEW.confirmed_at
       OR OLD.requested_at IS DISTINCT FROM NEW.requested_at
    THEN
        event_title := 'Showing schedule updated';
        event_body := 'Visit My Showings to view the updated schedule.';

    ELSE
        RETURN NEW;
    END IF;

    IF event_title IS NOT NULL THEN
        PERFORM private.create_client_notification(
            NEW.user_id,
            event_title,
            event_body,
            'showing',
            '/portal/showings'
        );
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.notify_client_of_showing()
FROM PUBLIC, anon, authenticated, service_role;

COMMIT;