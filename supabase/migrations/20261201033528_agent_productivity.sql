BEGIN;

CREATE TABLE public.agent_notifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_id uuid NOT NULL REFERENCES auth.users(id),
    client_id uuid REFERENCES auth.users(id),
    title text NOT NULL,
    body text NOT NULL,
    category text NOT NULL CHECK (
        category IN ('message', 'showing', 'assignment', 'task', 'general')
    ),
    destination text,
    read_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.agent_notifications
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.agent_notifications
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.agent_notifications
TO authenticated;

GRANT UPDATE (read_at)
ON public.agent_notifications
TO authenticated;

CREATE POLICY "Agents view authorized notifications"
ON public.agent_notifications
FOR SELECT TO authenticated
USING (
    agent_id = (SELECT auth.uid())
    AND private.employee_session_valid()
    AND (
        client_id IS NULL
        OR private.agent_can_access_client(client_id)
    )
);

CREATE POLICY "Agents mark authorized notifications read"
ON public.agent_notifications
FOR UPDATE TO authenticated
USING (
    agent_id = (SELECT auth.uid())
    AND private.employee_session_valid()
    AND (
        client_id IS NULL
        OR private.agent_can_access_client(client_id)
    )
)
WITH CHECK (
    agent_id = (SELECT auth.uid())
    AND private.employee_session_valid()
    AND (
        client_id IS NULL
        OR private.agent_can_access_client(client_id)
    )
);

CREATE INDEX agent_notifications_inbox_idx
ON public.agent_notifications(agent_id, created_at DESC);

CREATE INDEX agent_notifications_unread_idx
ON public.agent_notifications(agent_id)
WHERE read_at IS NULL;


CREATE TABLE public.agent_preferences (
    agent_id uuid PRIMARY KEY DEFAULT auth.uid()
        REFERENCES auth.users(id),
    message_notifications boolean NOT NULL DEFAULT true,
    showing_notifications boolean NOT NULL DEFAULT true,
    assignment_notifications boolean NOT NULL DEFAULT true,
    task_notifications boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.agent_preferences
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.agent_preferences
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.agent_preferences
TO authenticated;

GRANT INSERT (
    message_notifications,
    showing_notifications,
    assignment_notifications,
    task_notifications
)
ON public.agent_preferences
TO authenticated;

GRANT UPDATE (
    message_notifications,
    showing_notifications,
    assignment_notifications,
    task_notifications
)
ON public.agent_preferences
TO authenticated;

CREATE POLICY "Agents view own preferences"
ON public.agent_preferences
FOR SELECT TO authenticated
USING (
    agent_id = (SELECT auth.uid())
    AND private.employee_session_valid()
);

CREATE POLICY "Agents create own preferences"
ON public.agent_preferences
FOR INSERT TO authenticated
WITH CHECK (
    agent_id = (SELECT auth.uid())
    AND private.employee_session_valid()
);

CREATE POLICY "Agents update own preferences"
ON public.agent_preferences
FOR UPDATE TO authenticated
USING (
    agent_id = (SELECT auth.uid())
    AND private.employee_session_valid()
)
WITH CHECK (
    agent_id = (SELECT auth.uid())
    AND private.employee_session_valid()
);


CREATE TABLE public.agent_tasks (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_id uuid NOT NULL DEFAULT auth.uid()
        REFERENCES auth.users(id),
    client_id uuid REFERENCES auth.users(id),
    title text NOT NULL CHECK (
        char_length(trim(title)) BETWEEN 1 AND 200
    ),
    description text CHECK (
        char_length(description) <= 5000
    ),
    priority text NOT NULL DEFAULT 'normal' CHECK (
        priority IN ('low', 'normal', 'high', 'urgent')
    ),
    status text NOT NULL DEFAULT 'pending' CHECK (
        status IN ('pending', 'in_progress', 'completed', 'cancelled')
    ),
    due_at timestamptz,
    completed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.agent_tasks
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.agent_tasks
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.agent_tasks
TO authenticated;

GRANT INSERT (
    agent_id, client_id, title, description,
    priority, status, due_at
)
ON public.agent_tasks
TO authenticated;

GRANT UPDATE (
    title, description, priority, status, due_at
)
ON public.agent_tasks
TO authenticated;

CREATE POLICY "Staff view authorized tasks"
ON public.agent_tasks
FOR SELECT TO authenticated
USING (
    private.is_owner_administrator()
    OR (
        agent_id = (SELECT auth.uid())
        AND private.employee_session_valid()
        AND (
            client_id IS NULL
            OR private.agent_can_access_client(client_id)
        )
    )
);

CREATE POLICY "Staff create authorized tasks"
ON public.agent_tasks
FOR INSERT TO authenticated
WITH CHECK (
    (
        private.is_owner_administrator()
        AND EXISTS (
            SELECT 1
            FROM public.agent_accounts aa
            WHERE aa.user_id = agent_tasks.agent_id
              AND aa.active
              AND aa.removed_at IS NULL
              AND (
                  agent_tasks.client_id IS NULL
                  OR EXISTS (
                      SELECT 1
                      FROM public.client_agent_assignments ca
                      WHERE ca.agent_slug = aa.agent_slug
                        AND ca.user_id = agent_tasks.client_id
                  )
              )
        )
    )
    OR (
        agent_id = (SELECT auth.uid())
        AND private.employee_session_valid()
        AND (
            client_id IS NULL
            OR private.agent_can_access_client(client_id)
        )
    )
);

CREATE POLICY "Staff update authorized tasks"
ON public.agent_tasks
FOR UPDATE TO authenticated
USING (
    private.is_owner_administrator()
    OR (
        agent_id = (SELECT auth.uid())
        AND private.employee_session_valid()
        AND (
            client_id IS NULL
            OR private.agent_can_access_client(client_id)
        )
    )
)
WITH CHECK (
    private.is_owner_administrator()
    OR (
        agent_id = (SELECT auth.uid())
        AND private.employee_session_valid()
        AND (
            client_id IS NULL
            OR private.agent_can_access_client(client_id)
        )
    )
);

CREATE INDEX agent_tasks_schedule_idx
ON public.agent_tasks(agent_id, status, due_at);

CREATE INDEX agent_tasks_client_idx
ON public.agent_tasks(client_id);

CREATE OR REPLACE FUNCTION private.update_agent_task()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
    NEW.updated_at := now();

    IF NEW.status = 'completed' THEN
        IF TG_OP = 'INSERT' THEN
            NEW.completed_at := now();
        ELSE
            NEW.completed_at := coalesce(OLD.completed_at, now());
        END IF;
    ELSE
        NEW.completed_at := NULL;
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.update_agent_task()
FROM PUBLIC, anon, authenticated;

CREATE TRIGGER update_agent_task
BEFORE INSERT OR UPDATE ON public.agent_tasks
FOR EACH ROW
EXECUTE FUNCTION private.update_agent_task();


CREATE OR REPLACE FUNCTION private.create_agent_notification(
    target_agent uuid,
    target_client uuid,
    notification_title text,
    notification_body text,
    notification_category text,
    notification_destination text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    enabled boolean;
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM public.agent_accounts aa
        JOIN public.user_roles r ON r.user_id = aa.user_id
        JOIN auth.users u ON u.id = aa.user_id
        WHERE aa.user_id = target_agent
          AND r.role = 'agent'
          AND aa.active
          AND aa.removed_at IS NULL
          AND u.email_confirmed_at IS NOT NULL
          AND NOT coalesce(u.is_anonymous, false)
          AND (u.banned_until IS NULL OR u.banned_until <= now())
          AND (
              target_client IS NULL
              OR EXISTS (
                  SELECT 1
                  FROM public.client_agent_assignments ca
                  WHERE ca.agent_slug = aa.agent_slug
                    AND ca.user_id = target_client
              )
          )
    ) THEN
        RETURN;
    END IF;

    SELECT CASE notification_category
        WHEN 'message' THEN p.message_notifications
        WHEN 'showing' THEN p.showing_notifications
        WHEN 'assignment' THEN p.assignment_notifications
        WHEN 'task' THEN p.task_notifications
        ELSE true
    END
    INTO enabled
    FROM public.agent_preferences p
    WHERE p.agent_id = target_agent;

    IF NOT coalesce(enabled, true) THEN
        RETURN;
    END IF;

    INSERT INTO public.agent_notifications (
        agent_id,
        client_id,
        title,
        body,
        category,
        destination
    )
    VALUES (
        target_agent,
        target_client,
        notification_title,
        notification_body,
        notification_category,
        notification_destination
    );
END;
$function$;

REVOKE ALL ON FUNCTION private.create_agent_notification(
    uuid, uuid, text, text, text, text
)
FROM PUBLIC, anon, authenticated;


CREATE OR REPLACE FUNCTION private.notify_agent_of_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    recipient uuid;
    client uuid;
BEGIN
    SELECT aa.user_id, c.client_id
    INTO recipient, client
    FROM public.conversations c
    JOIN public.agent_accounts aa
        ON aa.agent_slug = c.agent_slug
    WHERE c.id = NEW.conversation_id
      AND c.status = 'active'
      AND c.client_id = NEW.sender_id;

    IF recipient IS NOT NULL THEN
        PERFORM private.create_agent_notification(
            recipient,
            client,
            'New client message',
            'An assigned client sent you a private message.',
            'message',
            '/agent-portal/messages?conversation=' ||
                NEW.conversation_id::text
        );
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.notify_agent_of_message()
FROM PUBLIC, anon, authenticated;

CREATE TRIGGER notify_agent_of_message
AFTER INSERT ON public.messages
FOR EACH ROW
EXECUTE FUNCTION private.notify_agent_of_message();


CREATE OR REPLACE FUNCTION private.notify_agent_of_showing()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    recipient uuid;
BEGIN
    IF NEW.user_id IS DISTINCT FROM auth.uid() THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF OLD.status = NEW.status THEN
            RETURN NEW;
        END IF;

        IF NEW.status <> 'cancelled' THEN
            RETURN NEW;
        END IF;
    END IF;

    SELECT aa.user_id
    INTO recipient
    FROM public.client_agent_assignments ca
    JOIN public.agent_accounts aa
        ON aa.agent_slug = ca.agent_slug
    WHERE ca.user_id = NEW.user_id;

    IF recipient IS NOT NULL THEN
        PERFORM private.create_agent_notification(
            recipient,
            NEW.user_id,
            CASE
                WHEN TG_OP = 'INSERT'
                THEN 'New showing request'
                ELSE 'Showing cancelled'
            END,
            CASE
                WHEN TG_OP = 'INSERT'
                THEN 'An assigned client requested a property showing.'
                ELSE 'An assigned client cancelled a showing.'
            END,
            'showing',
            '/agent-portal/showings'
        );
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.notify_agent_of_showing()
FROM PUBLIC, anon, authenticated;

CREATE TRIGGER notify_agent_of_showing
AFTER INSERT OR UPDATE ON public.showing_requests
FOR EACH ROW
EXECUTE FUNCTION private.notify_agent_of_showing();


CREATE OR REPLACE FUNCTION private.notify_agent_of_assignment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    recipient uuid;
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF OLD.agent_slug = NEW.agent_slug THEN
            RETURN NEW;
        END IF;
    END IF;

    SELECT aa.user_id
    INTO recipient
    FROM public.agent_accounts aa
    WHERE aa.agent_slug = NEW.agent_slug;

    IF recipient IS NOT NULL THEN
        PERFORM private.create_agent_notification(
            recipient,
            NEW.user_id,
            'New client assignment',
            'The owner assigned a client to your account.',
            'assignment',
            '/agent-portal/clients/' || NEW.user_id::text
        );
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.notify_agent_of_assignment()
FROM PUBLIC, anon, authenticated;

CREATE TRIGGER notify_agent_of_assignment
AFTER INSERT OR UPDATE ON public.client_agent_assignments
FOR EACH ROW
EXECUTE FUNCTION private.notify_agent_of_assignment();

COMMIT;