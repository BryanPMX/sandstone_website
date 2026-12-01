BEGIN;

-- 1. Strengthen conversation authorization.

CREATE OR REPLACE FUNCTION private.portal_conversation_access(
    target_id uuid,
    require_active boolean DEFAULT false
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT private.portal_verified_user()
    AND EXISTS (
        SELECT 1
        FROM public.conversations AS c
        JOIN public.conversation_participants AS p
          ON p.conversation_id = c.id
        JOIN public.user_roles AS r
          ON r.user_id = p.user_id
        WHERE c.id = target_id
          AND p.user_id = auth.uid()
          AND (
              NOT require_active
              OR c.status = 'active'
          )
          AND (
              (
                  p.participant_role = 'client'
                  AND r.role = 'client'
                  AND c.client_id = auth.uid()
                  AND (
                      NOT require_active
                      OR EXISTS (
                          SELECT 1
                          FROM public.client_agent_assignments AS a
                          JOIN public.agent_accounts AS aa
                            ON aa.agent_slug = a.agent_slug
                          JOIN public.user_roles AS ar
                            ON ar.user_id = aa.user_id
                          JOIN auth.users AS au
                            ON au.id = aa.user_id
                          JOIN public.conversation_participants AS ap
                            ON ap.conversation_id = c.id
                           AND ap.user_id = aa.user_id
                           AND ap.participant_role = 'agent'
                          WHERE a.user_id = c.client_id
                            AND a.agent_slug = c.agent_slug
                            AND aa.active
                            AND ar.role = 'agent'
                            AND au.email_confirmed_at IS NOT NULL
                            AND NOT coalesce(au.is_anonymous, false)
                            AND (
                                au.banned_until IS NULL
                                OR au.banned_until <= now()
                            )
                      )
                  )
              )
              OR
              (
                  p.participant_role = 'agent'
                  AND r.role = 'agent'
                  AND c.status = 'active'
                  AND EXISTS (
                      SELECT 1
                      FROM public.agent_accounts AS aa
                      JOIN public.client_agent_assignments AS a
                        ON a.agent_slug = aa.agent_slug
                      JOIN public.user_roles AS cr
                        ON cr.user_id = a.user_id
                      JOIN auth.users AS cu
                        ON cu.id = a.user_id
                      WHERE aa.user_id = auth.uid()
                        AND aa.active
                        AND aa.agent_slug = c.agent_slug
                        AND a.user_id = c.client_id
                        AND cr.role = 'client'
                        AND cu.email_confirmed_at IS NOT NULL
                        AND NOT coalesce(cu.is_anonymous, false)
                        AND (
                            cu.banned_until IS NULL
                            OR cu.banned_until <= now()
                        )
                  )
              )
          )
    );
$$;

REVOKE ALL ON FUNCTION
    private.portal_conversation_access(uuid, boolean)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    private.portal_conversation_access(uuid, boolean)
TO authenticated;


-- 2. Showing request notifications.

CREATE FUNCTION private.notify_client_of_showing()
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
        event_title := 'Showing request submitted';
        event_body := 'Your showing request has been received.';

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
                event_body := 'Your showing request has been cancelled.';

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
        event_body := 'Visit Showing Requests to view the updated schedule.';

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

REVOKE ALL ON FUNCTION
    private.notify_client_of_showing()
FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER notify_client_on_showing
AFTER INSERT OR UPDATE OF status, confirmed_at, requested_at
ON public.showing_requests
FOR EACH ROW
EXECUTE FUNCTION private.notify_client_of_showing();


-- 3. Real estate journey notifications.

CREATE FUNCTION private.notify_client_of_journey()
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
        event_title := 'Your real estate journey has started';
        event_body := 'Visit My Journey to explore your next steps.';

    ELSIF OLD.journey_type IS DISTINCT FROM NEW.journey_type THEN
        event_title := 'Your journey has been updated';
        event_body := 'Your real estate journey type has changed.';

    ELSIF OLD.completed_milestones
        IS DISTINCT FROM NEW.completed_milestones
    THEN
        IF NEW.completed_milestones = 5 THEN
            event_title := 'Congratulations on completing your journey!';
            event_body := 'All five real estate milestones are complete.';

        ELSIF NEW.completed_milestones > OLD.completed_milestones THEN
            event_title := 'New journey milestone completed';
            event_body := 'You are one step closer to your real estate goals.';

        ELSE
            event_title := 'Journey progress updated';
            event_body := 'Visit My Journey to review your updated progress.';
        END IF;

    ELSE
        RETURN NEW;
    END IF;

    PERFORM private.create_client_notification(
        NEW.user_id,
        event_title,
        event_body,
        'journey',
        '/portal/journey'
    );

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION
    private.notify_client_of_journey()
FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER notify_client_on_journey
AFTER INSERT OR UPDATE OF journey_type, completed_milestones
ON public.client_journeys
FOR EACH ROW
EXECUTE FUNCTION private.notify_client_of_journey();


-- 4. Synchronize conversations when account eligibility changes.

CREATE FUNCTION private.sync_conversations_for_user(
    target_user uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    affected_client uuid;
BEGIN
    FOR affected_client IN
        SELECT DISTINCT affected.user_id
        FROM (
            SELECT assignment.user_id
            FROM public.client_agent_assignments AS assignment
            WHERE assignment.user_id = target_user

            UNION

            SELECT assignment.user_id
            FROM public.client_agent_assignments AS assignment
            JOIN public.agent_accounts AS account
              ON account.agent_slug = assignment.agent_slug
            WHERE account.user_id = target_user

            UNION

            SELECT conversation.client_id
            FROM public.conversations AS conversation
            JOIN public.conversation_participants AS participant
              ON participant.conversation_id = conversation.id
            WHERE participant.user_id = target_user
              AND conversation.status = 'active'
        ) AS affected
        ORDER BY affected.user_id
    LOOP
        PERFORM private.sync_client_conversation(
            affected_client
        );
    END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION
    private.sync_conversations_for_user(uuid)
FROM PUBLIC, anon, authenticated, service_role;


-- 5. Respond to role changes.

CREATE FUNCTION private.handle_communication_role_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        PERFORM private.sync_conversations_for_user(
            OLD.user_id
        );

        RETURN OLD;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF OLD.user_id IS DISTINCT FROM NEW.user_id THEN
            PERFORM private.sync_conversations_for_user(
                OLD.user_id
            );
        END IF;
    END IF;

    PERFORM private.sync_conversations_for_user(
        NEW.user_id
    );

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION
    private.handle_communication_role_change()
FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER sync_conversations_on_role_change
AFTER INSERT OR UPDATE OF role, user_id OR DELETE
ON public.user_roles
FOR EACH ROW
EXECUTE FUNCTION private.handle_communication_role_change();


-- 6. Respond to authentication eligibility changes.

CREATE FUNCTION private.handle_communication_auth_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF OLD.email_confirmed_at
        IS DISTINCT FROM NEW.email_confirmed_at
       OR OLD.is_anonymous
        IS DISTINCT FROM NEW.is_anonymous
       OR OLD.banned_until
        IS DISTINCT FROM NEW.banned_until
    THEN
        PERFORM private.sync_conversations_for_user(
            NEW.id
        );
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION
    private.handle_communication_auth_change()
FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER sync_conversations_on_auth_change
AFTER UPDATE OF email_confirmed_at, is_anonymous, banned_until
ON auth.users
FOR EACH ROW
EXECUTE FUNCTION private.handle_communication_auth_change();

COMMIT;