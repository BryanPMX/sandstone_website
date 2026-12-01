BEGIN;

-- =====================================================
-- 1. CONVERSATION PROVISIONING
-- =====================================================

CREATE FUNCTION private.sync_client_conversation(
    target_client uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    target_agent_slug text;
    target_agent_id uuid;
    target_conversation_id uuid;
BEGIN
    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(
            'conversation:' || target_client::text,
            0
        )
    );

    SELECT
        assignment.agent_slug,
        account.user_id
    INTO
        target_agent_slug,
        target_agent_id
    FROM public.client_agent_assignments AS assignment
    JOIN public.agent_accounts AS account
        ON account.agent_slug = assignment.agent_slug
    JOIN public.user_roles AS agent_role
        ON agent_role.user_id = account.user_id
    JOIN public.user_roles AS client_role
        ON client_role.user_id = assignment.user_id
    JOIN auth.users AS agent_user
        ON agent_user.id = account.user_id
    JOIN auth.users AS client_user
        ON client_user.id = assignment.user_id
    WHERE assignment.user_id = target_client
        AND account.active = true
        AND agent_role.role = 'agent'
        AND client_role.role = 'client'
        AND account.user_id <> target_client
        AND agent_user.email_confirmed_at IS NOT NULL
        AND client_user.email_confirmed_at IS NOT NULL
        AND NOT coalesce(agent_user.is_anonymous, false)
        AND NOT coalesce(client_user.is_anonymous, false)
        AND (
            agent_user.banned_until IS NULL
            OR agent_user.banned_until <= now()
        )
        AND (
            client_user.banned_until IS NULL
            OR client_user.banned_until <= now()
        );

    -- Archive conversations that no longer match
    -- the current authorized assignment.

    UPDATE public.conversations AS conversation
    SET status = 'closed'
    WHERE conversation.client_id = target_client
        AND conversation.status = 'active'
        AND (
            target_agent_id IS NULL
            OR conversation.agent_slug
                IS DISTINCT FROM target_agent_slug
            OR NOT EXISTS (
                SELECT 1
                FROM public.conversation_participants AS participant
                WHERE participant.conversation_id = conversation.id
                    AND participant.user_id = target_agent_id
                    AND participant.participant_role = 'agent'
            )
            OR NOT EXISTS (
                SELECT 1
                FROM public.conversation_participants AS participant
                WHERE participant.conversation_id = conversation.id
                    AND participant.user_id = target_client
                    AND participant.participant_role = 'client'
            )
        );

    IF target_agent_id IS NULL THEN
        RETURN;
    END IF;

    SELECT id
    INTO target_conversation_id
    FROM public.conversations
    WHERE client_id = target_client
        AND status = 'active';

    IF target_conversation_id IS NOT NULL THEN
        RETURN;
    END IF;

    INSERT INTO public.conversations (
        client_id,
        agent_slug,
        status
    )
    VALUES (
        target_client,
        target_agent_slug,
        'active'
    )
    RETURNING id INTO target_conversation_id;

    INSERT INTO public.conversation_participants (
        conversation_id,
        user_id,
        participant_role
    )
    VALUES
        (
            target_conversation_id,
            target_client,
            'client'
        ),
        (
            target_conversation_id,
            target_agent_id,
            'agent'
        );
END;
$$;

REVOKE ALL ON FUNCTION
    private.sync_client_conversation(uuid)
FROM PUBLIC, anon, authenticated, service_role;


-- =====================================================
-- 2. AGENT ASSIGNMENT CHANGES
-- =====================================================

CREATE FUNCTION private.handle_client_assignment_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        PERFORM private.sync_client_conversation(
            OLD.user_id
        );

        RETURN OLD;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF OLD.user_id IS DISTINCT FROM NEW.user_id THEN
            PERFORM private.sync_client_conversation(
                OLD.user_id
            );
        END IF;
    END IF;

    PERFORM private.sync_client_conversation(
        NEW.user_id
    );

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION
    private.handle_client_assignment_change()
FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER sync_conversation_on_assignment
AFTER INSERT OR UPDATE OR DELETE
ON public.client_agent_assignments
FOR EACH ROW
EXECUTE FUNCTION private.handle_client_assignment_change();


-- =====================================================
-- 3. AGENT ACCOUNT CHANGES
-- =====================================================

CREATE FUNCTION private.handle_agent_account_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    affected_client uuid;
    old_slug text;
    new_slug text;
BEGIN
    IF TG_OP <> 'INSERT' THEN
        old_slug := OLD.agent_slug;
    END IF;

    IF TG_OP <> 'DELETE' THEN
        new_slug := NEW.agent_slug;
    END IF;

    FOR affected_client IN
        SELECT assignment.user_id
        FROM public.client_agent_assignments AS assignment
        WHERE assignment.agent_slug = old_slug
            OR assignment.agent_slug = new_slug
        ORDER BY assignment.user_id
    LOOP
        PERFORM private.sync_client_conversation(
            affected_client
        );
    END LOOP;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION
    private.handle_agent_account_change()
FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER sync_conversations_on_agent_account
AFTER INSERT OR UPDATE OR DELETE
ON public.agent_accounts
FOR EACH ROW
EXECUTE FUNCTION private.handle_agent_account_change();


-- =====================================================
-- 4. INTERNAL NOTIFICATION CREATION
-- =====================================================

CREATE FUNCTION private.create_client_notification(
    target_user uuid,
    notification_title text,
    notification_body text,
    notification_category text,
    notification_destination text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    notification_enabled boolean;
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM public.user_roles AS account_role
        JOIN auth.users AS account_user
            ON account_user.id = account_role.user_id
        WHERE account_role.user_id = target_user
            AND account_role.role = 'client'
            AND account_user.email_confirmed_at IS NOT NULL
            AND NOT coalesce(account_user.is_anonymous, false)
            AND (
                account_user.banned_until IS NULL
                OR account_user.banned_until <= now()
            )
    ) THEN
        RETURN;
    END IF;

    SELECT
        CASE notification_category
            WHEN 'message'
                THEN preference.message_notifications
            WHEN 'showing'
                THEN preference.showing_notifications
            WHEN 'document'
                THEN preference.document_notifications
            WHEN 'journey'
                THEN preference.journey_notifications
            ELSE true
        END
    INTO notification_enabled
    FROM public.client_preferences AS preference
    WHERE preference.user_id = target_user;

    IF NOT coalesce(notification_enabled, true) THEN
        RETURN;
    END IF;

    INSERT INTO public.client_notifications (
        user_id,
        title,
        body,
        category,
        destination
    )
    VALUES (
        target_user,
        notification_title,
        notification_body,
        notification_category,
        notification_destination
    );
END;
$$;

REVOKE ALL ON FUNCTION
    private.create_client_notification(
        uuid, text, text, text, text
    )
FROM PUBLIC, anon, authenticated, service_role;


-- =====================================================
-- 5. NEW MESSAGE NOTIFICATIONS
-- =====================================================

CREATE FUNCTION private.notify_client_of_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    recipient_id uuid;
BEGIN
    IF NEW.sender_id IS DISTINCT FROM auth.uid()
        OR NOT private.portal_conversation_access(
            NEW.conversation_id,
            true
        )
    THEN
        RAISE EXCEPTION 'Message access denied'
            USING ERRCODE = '42501';
    END IF;

    SELECT conversation.client_id
    INTO recipient_id
    FROM public.conversations AS conversation
    WHERE conversation.id = NEW.conversation_id
        AND conversation.status = 'active'
        AND conversation.client_id <> NEW.sender_id;

    IF recipient_id IS NOT NULL THEN
        PERFORM private.create_client_notification(
            recipient_id,
            'New message from your agent',
            'You have received a new private message.',
            'message',
            '/portal/messages'
        );
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION
    private.notify_client_of_message()
FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER notify_client_on_message
AFTER INSERT
ON public.messages
FOR EACH ROW
EXECUTE FUNCTION private.notify_client_of_message();


-- =====================================================
-- 6. DOCUMENT NOTIFICATIONS
-- =====================================================

CREATE FUNCTION private.notify_client_of_document()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        PERFORM private.create_client_notification(
            NEW.user_id,
            'New real estate document',
            'A document has been shared with your portal.',
            'document',
            '/portal/documents'
        );

    ELSIF OLD.status IS DISTINCT FROM NEW.status THEN
        PERFORM private.create_client_notification(
            NEW.user_id,
            'Document status updated',
            'One of your real estate documents has been updated.',
            'document',
            '/portal/documents'
        );
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION
    private.notify_client_of_document()
FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER notify_client_on_document
AFTER INSERT OR UPDATE OF status
ON public.client_documents
FOR EACH ROW
EXECUTE FUNCTION private.notify_client_of_document();


-- =====================================================
-- 7. AGENT ASSIGNMENT NOTIFICATIONS
-- =====================================================

CREATE FUNCTION private.notify_client_of_assignment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        PERFORM private.create_client_notification(
            NEW.user_id,
            'Your agent has been assigned',
            'Visit My Agent to meet your Sandstone real estate agent.',
            'general',
            '/portal/agent'
        );

    ELSIF OLD.agent_slug IS DISTINCT FROM NEW.agent_slug THEN
        PERFORM private.create_client_notification(
            NEW.user_id,
            'Your agent assignment has changed',
            'Visit My Agent to view your updated assignment.',
            'general',
            '/portal/agent'
        );
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION
    private.notify_client_of_assignment()
FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER notify_client_on_assignment
AFTER INSERT OR UPDATE OF agent_slug
ON public.client_agent_assignments
FOR EACH ROW
EXECUTE FUNCTION private.notify_client_of_assignment();


-- =====================================================
-- 8. INITIAL CONVERSATION SYNCHRONIZATION
-- =====================================================

DO $$
DECLARE
    existing_client uuid;
BEGIN
    FOR existing_client IN
        SELECT user_id
        FROM public.client_agent_assignments
        ORDER BY user_id
    LOOP
        PERFORM private.sync_client_conversation(
            existing_client
        );
    END LOOP;
END;
$$;

COMMIT;
