BEGIN;

-- Employee session authorization.

CREATE OR REPLACE FUNCTION public.agent_session_authorized()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.employee_session_valid();
$function$;

REVOKE ALL ON FUNCTION public.agent_session_authorized()
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.agent_session_authorized()
TO authenticated;


-- Private note revision history.

CREATE TABLE public.client_private_note_revisions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    note_id uuid NOT NULL,
    client_id uuid NOT NULL REFERENCES auth.users(id),
    author_id uuid NOT NULL REFERENCES auth.users(id),
    changed_by uuid REFERENCES auth.users(id),
    title text NOT NULL,
    body text NOT NULL,
    category text NOT NULL,
    pinned boolean NOT NULL,
    operation text NOT NULL CHECK (
        operation IN ('updated', 'deleted')
    ),
    recorded_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.client_private_note_revisions
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.client_private_note_revisions
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.client_private_note_revisions
TO authenticated;

CREATE POLICY "Authorized staff view note revisions"
ON public.client_private_note_revisions
FOR SELECT TO authenticated
USING (
    private.is_owner_administrator()
    OR (
        author_id = (SELECT auth.uid())
        AND private.agent_can_access_client(client_id)
    )
);

CREATE INDEX private_note_revisions_note_idx
ON public.client_private_note_revisions (
    note_id, recorded_at DESC
);

CREATE INDEX private_note_revisions_client_idx
ON public.client_private_note_revisions (
    client_id, recorded_at DESC
);

CREATE OR REPLACE FUNCTION private.record_private_note_revision()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF ROW(
            OLD.title,
            OLD.body,
            OLD.category,
            OLD.pinned
        ) IS NOT DISTINCT FROM ROW(
            NEW.title,
            NEW.body,
            NEW.category,
            NEW.pinned
        ) THEN
            RETURN NEW;
        END IF;
    END IF;

    INSERT INTO public.client_private_note_revisions (
        note_id,
        client_id,
        author_id,
        changed_by,
        title,
        body,
        category,
        pinned,
        operation
    )
    VALUES (
        OLD.id,
        OLD.client_id,
        OLD.author_id,
        auth.uid(),
        OLD.title,
        OLD.body,
        OLD.category,
        OLD.pinned,
        CASE
            WHEN TG_OP = 'DELETE' THEN 'deleted'
            ELSE 'updated'
        END
    );

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.record_private_note_revision()
FROM PUBLIC, anon, authenticated;

CREATE TRIGGER record_private_note_revision
BEFORE UPDATE OR DELETE
ON public.client_private_notes
FOR EACH ROW
EXECUTE FUNCTION private.record_private_note_revision();


-- Unread message and notification counts.
-- Existing RLS policies determine which records are visible.

CREATE OR REPLACE FUNCTION public.agent_unread_counts()
RETURNS TABLE (
    unread_messages bigint,
    unread_notifications bigint
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT
        (
            SELECT count(*)
            FROM public.messages m
            WHERE m.sender_id <> auth.uid()
              AND NOT EXISTS (
                  SELECT 1
                  FROM public.message_receipts mr
                  WHERE mr.message_id = m.id
                    AND mr.user_id = auth.uid()
              )
        ),
        (
            SELECT count(*)
            FROM public.agent_notifications n
            WHERE n.agent_id = auth.uid()
              AND n.read_at IS NULL
        )
    WHERE private.employee_session_valid();
$function$;

REVOKE ALL ON FUNCTION public.agent_unread_counts()
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.agent_unread_counts()
TO authenticated;


-- Automatic task reminders.

CREATE TABLE private.agent_task_reminder_log (
    task_id uuid NOT NULL
        REFERENCES public.agent_tasks(id) ON DELETE CASCADE,
    due_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (task_id, due_at)
);

ALTER TABLE private.agent_task_reminder_log
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON private.agent_task_reminder_log
FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.generate_agent_task_reminders()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
    WITH eligible AS (
        SELECT
            t.id,
            t.agent_id,
            t.client_id,
            t.due_at
        FROM public.agent_tasks t
        JOIN public.agent_accounts aa
            ON aa.user_id = t.agent_id
        JOIN public.user_roles r
            ON r.user_id = t.agent_id
        JOIN auth.users u
            ON u.id = t.agent_id
        LEFT JOIN public.agent_preferences p
            ON p.agent_id = t.agent_id
        WHERE t.status IN ('pending', 'in_progress')
          AND t.due_at IS NOT NULL
          AND t.due_at <= now() + interval '24 hours'
          AND t.due_at > now() - interval '24 hours'
          AND aa.active
          AND aa.removed_at IS NULL
          AND NOT aa.must_change_password
          AND r.role = 'agent'
          AND u.email_confirmed_at IS NOT NULL
          AND NOT coalesce(u.is_anonymous, false)
          AND (
              u.banned_until IS NULL
              OR u.banned_until <= now()
          )
          AND coalesce(p.task_notifications, true)
          AND (
              t.client_id IS NULL
              OR EXISTS (
                  SELECT 1
                  FROM public.client_agent_assignments ca
                  WHERE ca.user_id = t.client_id
                    AND ca.agent_slug = aa.agent_slug
              )
          )
    ),
    claimed AS (
        INSERT INTO private.agent_task_reminder_log (
            task_id,
            due_at
        )
        SELECT id, due_at
        FROM eligible
        ON CONFLICT DO NOTHING
        RETURNING task_id, due_at
    )
    INSERT INTO public.agent_notifications (
        agent_id,
        client_id,
        title,
        body,
        category,
        destination
    )
    SELECT
        e.agent_id,
        e.client_id,
        CASE
            WHEN e.due_at < now() THEN 'Overdue task'
            ELSE 'Upcoming task'
        END,
        CASE
            WHEN e.due_at < now()
                THEN 'A task requires your attention.'
            ELSE 'A task is due within the next 24 hours.'
        END,
        'task',
        '/agent-portal/tasks'
    FROM eligible e
    JOIN claimed c
        ON c.task_id = e.id
        AND c.due_at = e.due_at;
END;
$function$;

REVOKE ALL ON FUNCTION private.generate_agent_task_reminders()
FROM PUBLIC, anon, authenticated;

CREATE EXTENSION IF NOT EXISTS pg_cron;

SELECT cron.schedule(
    'sandstone-agent-task-reminders',
    '*/15 * * * *',
    'SELECT private.generate_agent_task_reminders();'
);

COMMIT;