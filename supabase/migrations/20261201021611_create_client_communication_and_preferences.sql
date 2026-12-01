BEGIN;

-- Authenticated agent identities.

CREATE TABLE public.agent_accounts (
    agent_slug text PRIMARY KEY,
    user_id uuid NOT NULL UNIQUE
        REFERENCES public.user_roles(user_id) ON DELETE RESTRICT,
    active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (agent_slug IN (
        'alejandro-gamboa',
        'jorge-gamboa-jr',
        'jorge-gamboa',
        'begona-gomez',
        'abril-hernandez'
    ))
);

-- Conversation infrastructure.

CREATE TABLE public.conversations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id uuid NOT NULL
        REFERENCES auth.users(id) ON DELETE RESTRICT,
    agent_slug text NOT NULL
        REFERENCES public.agent_accounts(agent_slug) ON DELETE RESTRICT,
    status text NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'closed')),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX conversations_active_client_idx
ON public.conversations(client_id)
WHERE status = 'active';

CREATE TABLE public.conversation_participants (
    conversation_id uuid NOT NULL
        REFERENCES public.conversations(id) ON DELETE CASCADE,
    user_id uuid NOT NULL
        REFERENCES auth.users(id) ON DELETE RESTRICT,
    participant_role text NOT NULL
        CHECK (participant_role IN ('client', 'agent')),
    joined_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (conversation_id, user_id),
    UNIQUE (conversation_id, participant_role)
);

CREATE TABLE public.messages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id uuid NOT NULL,
    sender_id uuid NOT NULL DEFAULT auth.uid(),
    client_request_id uuid NOT NULL,
    body text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),

    FOREIGN KEY (conversation_id, sender_id)
        REFERENCES public.conversation_participants(
            conversation_id, user_id
        ) ON DELETE RESTRICT,

    UNIQUE (sender_id, client_request_id),

    CHECK (
        char_length(btrim(body)) BETWEEN 1 AND 5000
        AND octet_length(body) <= 20000
    )
);

CREATE TABLE public.message_receipts (
    message_id uuid NOT NULL
        REFERENCES public.messages(id) ON DELETE CASCADE,
    user_id uuid NOT NULL DEFAULT auth.uid()
        REFERENCES auth.users(id) ON DELETE RESTRICT,
    read_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (message_id, user_id)
);

-- Client notifications.

CREATE TABLE public.client_notifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL
        REFERENCES auth.users(id) ON DELETE CASCADE,
    title text NOT NULL,
    body text NOT NULL,
    category text NOT NULL DEFAULT 'general',
    destination text,
    read_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),

    CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
    CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000),

    CHECK (category IN (
        'general', 'message', 'showing',
        'document', 'journey', 'account'
    )),

    CHECK (
        destination IS NULL OR destination IN (
            '/portal',
            '/portal/messages',
            '/portal/showings',
            '/portal/documents',
            '/portal/journey',
            '/portal/agent',
            '/portal/settings'
        )
    )
);

-- Client preferences.

CREATE TABLE public.client_preferences (
    user_id uuid PRIMARY KEY DEFAULT auth.uid()
        REFERENCES auth.users(id) ON DELETE CASCADE,
    email_updates boolean NOT NULL DEFAULT false,
    marketing_emails boolean NOT NULL DEFAULT false,
    showing_notifications boolean NOT NULL DEFAULT true,
    document_notifications boolean NOT NULL DEFAULT true,
    journey_notifications boolean NOT NULL DEFAULT true,
    message_notifications boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- Performance indexes.

CREATE INDEX conversations_agent_idx
ON public.conversations(agent_slug);

CREATE INDEX participants_user_idx
ON public.conversation_participants(user_id);

CREATE INDEX messages_conversation_created_idx
ON public.messages(conversation_id, created_at DESC, id DESC);

CREATE INDEX messages_sender_created_idx
ON public.messages(sender_id, created_at DESC);

CREATE INDEX receipts_user_idx
ON public.message_receipts(user_id);

CREATE INDEX notifications_user_created_idx
ON public.client_notifications(user_id, created_at DESC);

CREATE INDEX notifications_unread_idx
ON public.client_notifications(user_id)
WHERE read_at IS NULL;

-- Explicit row-level security.

ALTER TABLE public.agent_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_preferences ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
    public.agent_accounts,
    public.conversations,
    public.conversation_participants,
    public.messages,
    public.message_receipts,
    public.client_notifications,
    public.client_preferences
FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON TABLE
    public.conversations,
    public.conversation_participants,
    public.messages,
    public.message_receipts,
    public.client_notifications,
    public.client_preferences
TO authenticated;

GRANT INSERT (
    conversation_id,
    client_request_id,
    body
) ON public.messages TO authenticated;

GRANT INSERT (message_id)
ON public.message_receipts TO authenticated;

GRANT UPDATE (read_at)
ON public.client_notifications TO authenticated;

GRANT INSERT (
    email_updates,
    marketing_emails,
    showing_notifications,
    document_notifications,
    journey_notifications,
    message_notifications
) ON public.client_preferences TO authenticated;

GRANT UPDATE (
    email_updates,
    marketing_emails,
    showing_notifications,
    document_notifications,
    journey_notifications,
    message_notifications
) ON public.client_preferences TO authenticated;

-- Centralized authorization.
-- Private functions are not exposed as public RPC endpoints.

CREATE FUNCTION private.portal_verified_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM auth.users AS u
        WHERE u.id = auth.uid()
          AND u.email_confirmed_at IS NOT NULL
          AND NOT coalesce(u.is_anonymous, false)
          AND (
              u.banned_until IS NULL
              OR u.banned_until <= now()
          )
    )
    AND coalesce(auth.jwt() ->> 'is_anonymous', 'true') = 'false';
$$;

CREATE FUNCTION private.portal_conversation_access(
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
                      WHERE aa.user_id = auth.uid()
                        AND aa.active
                        AND aa.agent_slug = c.agent_slug
                        AND a.user_id = c.client_id
                  )
              )
          )
    );
$$;

REVOKE ALL ON FUNCTION
    private.portal_verified_user(),
    private.portal_conversation_access(uuid, boolean)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    private.portal_verified_user(),
    private.portal_conversation_access(uuid, boolean)
TO authenticated;

-- Conversation policies.

CREATE POLICY "Participants can view conversations"
ON public.conversations
FOR SELECT TO authenticated
USING (
    private.portal_conversation_access(id, false)
);

CREATE POLICY "Participants can view membership"
ON public.conversation_participants
FOR SELECT TO authenticated
USING (
    private.portal_conversation_access(conversation_id, false)
);

CREATE POLICY "Participants can view messages"
ON public.messages
FOR SELECT TO authenticated
USING (
    private.portal_conversation_access(conversation_id, false)
);

CREATE POLICY "Participants can send own messages"
ON public.messages
FOR INSERT TO authenticated
WITH CHECK (
    sender_id = (SELECT auth.uid())
    AND private.portal_conversation_access(conversation_id, true)
);

-- Read receipts.

CREATE POLICY "Participants can view message receipts"
ON public.message_receipts
FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.messages AS m
        WHERE m.id = message_id
          AND private.portal_conversation_access(
              m.conversation_id, false
          )
    )
);

CREATE POLICY "Recipients can mark messages read"
ON public.message_receipts
FOR INSERT TO authenticated
WITH CHECK (
    user_id = (SELECT auth.uid())
    AND EXISTS (
        SELECT 1
        FROM public.messages AS m
        WHERE m.id = message_id
          AND m.sender_id <> (SELECT auth.uid())
          AND private.portal_conversation_access(
              m.conversation_id, false
          )
    )
);

-- Notification policies.

CREATE POLICY "Clients can view own notifications"
ON public.client_notifications
FOR SELECT TO authenticated
USING (
    user_id = (SELECT auth.uid())
    AND (SELECT private.portal_verified_user())
);

CREATE POLICY "Clients can mark own notifications read"
ON public.client_notifications
FOR UPDATE TO authenticated
USING (
    user_id = (SELECT auth.uid())
    AND (SELECT private.portal_verified_user())
)
WITH CHECK (
    user_id = (SELECT auth.uid())
    AND (SELECT private.portal_verified_user())
);

-- Preferences policies.

CREATE POLICY "Clients can view own preferences"
ON public.client_preferences
FOR SELECT TO authenticated
USING (
    user_id = (SELECT auth.uid())
    AND (SELECT private.portal_verified_user())
);

CREATE POLICY "Clients can create own preferences"
ON public.client_preferences
FOR INSERT TO authenticated
WITH CHECK (
    user_id = (SELECT auth.uid())
    AND (SELECT private.portal_verified_user())
);

CREATE POLICY "Clients can update own preferences"
ON public.client_preferences
FOR UPDATE TO authenticated
USING (
    user_id = (SELECT auth.uid())
    AND (SELECT private.portal_verified_user())
)
WITH CHECK (
    user_id = (SELECT auth.uid())
    AND (SELECT private.portal_verified_user())
);

-- Server-controlled notification read timestamps.

CREATE FUNCTION private.set_notification_read_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
    NEW.read_at := coalesce(OLD.read_at, now());
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.set_notification_read_at()
FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER notification_read_timestamp
BEFORE UPDATE OF read_at ON public.client_notifications
FOR EACH ROW
EXECUTE FUNCTION private.set_notification_read_at();

-- Database-level message rate limiting.
-- Protects direct API requests as well as application requests.

CREATE FUNCTION private.enforce_message_rate_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NEW.sender_id IS DISTINCT FROM auth.uid()
       OR NOT private.portal_conversation_access(
           NEW.conversation_id, true
       )
    THEN
        RAISE EXCEPTION 'Message access denied'
            USING ERRCODE = '42501';
    END IF;

    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(
            NEW.sender_id::text, 0
        )
    );

    IF (
        SELECT count(*)
        FROM public.messages
        WHERE sender_id = NEW.sender_id
          AND created_at >= now() - interval '1 minute'
    ) >= 20 THEN
        RAISE EXCEPTION 'Message rate limit exceeded'
            USING ERRCODE = 'P0001';
    END IF;

    NEW.body := btrim(NEW.body);
    NEW.created_at := now();

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.enforce_message_rate_limit()
FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER enforce_message_rate_limit
BEFORE INSERT ON public.messages
FOR EACH ROW
EXECUTE FUNCTION private.enforce_message_rate_limit();

COMMIT;