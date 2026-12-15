BEGIN;

GRANT SELECT (
    id, user_id, confirmed_at, status
)
ON public.showing_requests TO service_role;

GRANT SELECT (
    user_id, email_updates, showing_notifications
)
ON public.client_preferences TO service_role;

GRANT SELECT (
    user_id, agent_slug
)
ON public.client_agent_assignments TO service_role;

GRANT SELECT (
    id, agent_id, client_id, due_at, status, completed_at
)
ON public.agent_tasks TO service_role;

GRANT SELECT (
    id, opportunity_id, status,
    inspection_deadline, financing_deadline,
    expected_close_date
)
ON public.crm_transactions TO service_role;

GRANT SELECT (
    id, contact_id, status
)
ON public.crm_opportunities TO service_role;

GRANT SELECT (
    id, client_user_id, assigned_agent_id,
    status, archived_at
)
ON public.crm_contacts TO service_role;

GRANT INSERT (
    id, user_id, title, body, category, destination
)
ON public.client_notifications TO service_role;

GRANT INSERT (
    id, agent_id, client_id, title,
    body, category, destination
)
ON public.agent_notifications TO service_role;

CREATE TABLE public.portal_notification_reminders (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    source_type text NOT NULL CHECK (
        source_type IN (
            'showing',
            'task',
            'inspection',
            'financing',
            'closing'
        )
    ),

    source_id uuid NOT NULL,

    recipient_user_id uuid NOT NULL
        REFERENCES auth.users(id) ON DELETE CASCADE,

    recipient_role text NOT NULL CHECK (
        recipient_role IN ('client', 'agent')
    ),

    related_client_id uuid,

    due_at timestamptz NOT NULL,

    lead_minutes integer NOT NULL CHECK (
        lead_minutes IN (60, 1440)
    ),

    notification_id uuid NOT NULL UNIQUE
        DEFAULT gen_random_uuid(),

    created_at timestamptz NOT NULL DEFAULT now(),

    UNIQUE (
        source_type,
        source_id,
        recipient_user_id,
        recipient_role,
        due_at,
        lead_minutes
    )
);

ALTER TABLE public.portal_notification_reminders
ENABLE ROW LEVEL SECURITY;

REVOKE ALL
ON public.portal_notification_reminders
FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT, INSERT
ON public.portal_notification_reminders
TO service_role;

CREATE INDEX portal_notification_reminders_source_idx
ON public.portal_notification_reminders (
    source_type,
    source_id
);

-- Current reminder candidates.
-- No customer names, addresses or transaction amounts
-- are included in this view.

CREATE VIEW public.portal_notification_reminder_candidates
WITH (security_invoker = true)
AS

-- Client showing reminders.

SELECT
    'showing'::text AS source_type,
    s.id AS source_id,
    s.user_id AS recipient_user_id,
    'client'::text AS recipient_role,
    s.user_id AS related_client_id,
    s.confirmed_at AS due_at,
    lead.minutes AS lead_minutes,
    'showing'::text AS category
FROM public.showing_requests s
CROSS JOIN (
    VALUES (1440), (60)
) AS lead(minutes)
JOIN public.client_preferences p
    ON p.user_id = s.user_id
WHERE s.status = 'confirmed'
  AND s.confirmed_at IS NOT NULL
  AND p.email_updates
  AND p.showing_notifications

UNION ALL

-- Assigned agent showing reminders.

SELECT
    'showing',
    s.id,
    a.user_id,
    'agent',
    s.user_id,
    s.confirmed_at,
    lead.minutes,
    'showing'
FROM public.showing_requests s
JOIN public.client_agent_assignments ca
    ON ca.user_id = s.user_id
JOIN public.agent_accounts a
    ON a.agent_slug = ca.agent_slug
CROSS JOIN (
    VALUES (1440), (60)
) AS lead(minutes)
WHERE s.status = 'confirmed'
  AND s.confirmed_at IS NOT NULL
  AND a.active
  AND a.removed_at IS NULL
  AND NOT a.must_change_password

UNION ALL

-- Agent tasks, including follow-up tasks.

SELECT
    'task',
    t.id,
    t.agent_id,
    'agent',
    t.client_id,
    t.due_at,
    1440,
    'task'
FROM public.agent_tasks t
JOIN public.agent_accounts a
    ON a.user_id = t.agent_id
WHERE t.status IN ('pending', 'in_progress')
  AND t.completed_at IS NULL
  AND t.due_at IS NOT NULL
  AND a.active
  AND a.removed_at IS NULL
  AND NOT a.must_change_password
  AND (
      t.client_id IS NULL
      OR EXISTS (
          SELECT 1
          FROM public.client_agent_assignments ca
          WHERE ca.user_id = t.client_id
            AND ca.agent_slug = a.agent_slug
      )
  )

UNION ALL

-- Transaction deadline reminders.
-- Only assigned, active agents receive these.

SELECT
    deadline.kind,
    t.id,
    a.user_id,
    'agent',
    c.client_user_id,
    (
        deadline.due_date::timestamp
        AT TIME ZONE 'America/Denver'
    ),
    1440,
    'general'
FROM public.crm_transactions t
JOIN public.crm_opportunities o
    ON o.id = t.opportunity_id
JOIN public.crm_contacts c
    ON c.id = o.contact_id
JOIN public.agent_accounts a
    ON a.user_id = c.assigned_agent_id
CROSS JOIN LATERAL (
    VALUES
        ('inspection'::text, t.inspection_deadline),
        ('financing'::text, t.financing_deadline),
        ('closing'::text, t.expected_close_date)
) AS deadline(kind, due_date)
WHERE t.status = 'under_contract'
  AND o.status <> 'lost'
  AND c.status = 'active'
  AND c.archived_at IS NULL
  AND deadline.due_date IS NOT NULL
  AND a.active
  AND a.removed_at IS NULL
  AND NOT a.must_change_password
  AND (
      c.client_user_id IS NULL
      OR EXISTS (
          SELECT 1
          FROM public.client_agent_assignments ca
          WHERE ca.user_id = c.client_user_id
            AND ca.agent_slug = a.agent_slug
      )
  );

REVOKE ALL
ON public.portal_notification_reminder_candidates
FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT
ON public.portal_notification_reminder_candidates
TO service_role;

-- Generate reminders using the existing portal
-- notification insertion triggers.

CREATE FUNCTION public.portal_notification_generate_reminders(
    p_limit integer DEFAULT 50
)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_candidate record;
    v_notification uuid;
    v_title text;
    v_count integer := 0;
    v_now timestamptz := now();
BEGIN
    -- Generation is disabled while outbound email is disabled.

    IF NOT public.portal_notification_email_ready() THEN
        RETURN 0;
    END IF;

    FOR v_candidate IN
        SELECT c.*
        FROM public.portal_notification_reminder_candidates c
        WHERE c.due_at > v_now
          AND c.due_at <=
              v_now + make_interval(mins => c.lead_minutes)

          -- Avoid sending both showing reminders at once.
          AND (
              c.source_type <> 'showing'
              OR c.lead_minutes <> 1440
              OR c.due_at > v_now + interval '1 hour'
          )

          AND NOT EXISTS (
              SELECT 1
              FROM public.portal_notification_reminders r
              WHERE r.source_type = c.source_type
                AND r.source_id = c.source_id
                AND r.recipient_user_id = c.recipient_user_id
                AND r.recipient_role = c.recipient_role
                AND r.due_at = c.due_at
                AND r.lead_minutes = c.lead_minutes
          )

        ORDER BY c.due_at, c.source_id
        LIMIT greatest(
            1,
            least(coalesce(p_limit, 50), 100)
        )
    LOOP
        v_notification := NULL;

        INSERT INTO public.portal_notification_reminders (
            source_type,
            source_id,
            recipient_user_id,
            recipient_role,
            related_client_id,
            due_at,
            lead_minutes
        )
        VALUES (
            v_candidate.source_type,
            v_candidate.source_id,
            v_candidate.recipient_user_id,
            v_candidate.recipient_role,
            v_candidate.related_client_id,
            v_candidate.due_at,
            v_candidate.lead_minutes
        )
        ON CONFLICT DO NOTHING
        RETURNING notification_id
        INTO v_notification;

        IF v_notification IS NULL THEN
            CONTINUE;
        END IF;

        v_title := CASE v_candidate.source_type
            WHEN 'showing' THEN 'Upcoming property showing'
            WHEN 'task' THEN 'Upcoming task deadline'
            WHEN 'inspection' THEN 'Upcoming inspection deadline'
            WHEN 'financing' THEN 'Upcoming financing deadline'
            WHEN 'closing' THEN 'Upcoming expected closing'
        END;

        IF v_candidate.recipient_role = 'client' THEN
            INSERT INTO public.client_notifications (
                id,
                user_id,
                title,
                body,
                category,
                destination
            )
            VALUES (
                v_notification,
                v_candidate.recipient_user_id,
                v_title,
                'Sign in to your portal to review your upcoming showing.',
                'showing',
                '/portal/showings'
            );
        ELSE
            INSERT INTO public.agent_notifications (
                id,
                agent_id,
                client_id,
                title,
                body,
                category,
                destination
            )
            VALUES (
                v_notification,
                v_candidate.recipient_user_id,
                v_candidate.related_client_id,
                v_title,
                'Review the current schedule and details in your secure portal.',
                v_candidate.category,
                '/agent-portal/notifications'
            );
        END IF;

        -- Existing notification triggers create the email.
        -- Expire it before the underlying appointment/deadline.

        UPDATE public.portal_notification_deliveries
        SET expires_at = least(
                expires_at,
                v_candidate.due_at
            ),
            updated_at = now()
        WHERE notification_id = v_notification
          AND recipient_role = v_candidate.recipient_role
          AND channel = 'email'
          AND status = 'pending';

        v_count := v_count + 1;
    END LOOP;

    RETURN v_count;
END;
$$;

-- Check whether the source still exists and is eligible.
-- Rescheduling, cancellation, reassignment and opt-out
-- invalidate the previous reminder.

CREATE FUNCTION public.portal_notification_reminder_valid(
    p_delivery_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT coalesce((
        SELECT CASE
            WHEN r.id IS NULL THEN true
            ELSE
                r.due_at > now()
                AND EXISTS (
                    SELECT 1
                    FROM public.portal_notification_reminder_candidates c
                    WHERE c.source_type = r.source_type
                      AND c.source_id = r.source_id
                      AND c.recipient_user_id = r.recipient_user_id
                      AND c.recipient_role = r.recipient_role
                      AND c.related_client_id IS NOT DISTINCT FROM
                          r.related_client_id
                      AND c.due_at = r.due_at
                      AND c.lead_minutes = r.lead_minutes
                )
            END
        FROM public.portal_notification_deliveries d
        LEFT JOIN public.portal_notification_reminders r
            ON r.notification_id = d.notification_id
           AND r.recipient_role = d.recipient_role
        WHERE d.id = p_delivery_id
    ), false);
$$;

-- Cancel stale pending reminders without changing
-- historical delivery outcomes.

CREATE FUNCTION public.portal_notification_cancel_stale_reminders()
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_count integer;
BEGIN
    UPDATE public.portal_notification_deliveries d
    SET status = 'blocked',
        error_code = 'reminder_no_longer_valid',
        updated_at = now()
    WHERE d.channel = 'email'
      AND d.status = 'pending'
      AND EXISTS (
          SELECT 1
          FROM public.portal_notification_reminders r
          WHERE r.notification_id = d.notification_id
            AND r.recipient_role = d.recipient_role
      )
      AND NOT public.portal_notification_reminder_valid(d.id);

    GET DIAGNOSTICS v_count = ROW_COUNT;

    RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION
    public.portal_notification_generate_reminders(integer),
    public.portal_notification_reminder_valid(uuid),
    public.portal_notification_cancel_stale_reminders()
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    public.portal_notification_generate_reminders(integer),
    public.portal_notification_reminder_valid(uuid),
    public.portal_notification_cancel_stale_reminders()
TO service_role;

-- Preserve the current authorization implementation.
-- Insert reminder validation before the existing
-- suppression, recipient and rate-limit checks.

DO $$
DECLARE
    v_definition text;
    v_updated text;
    v_anchor text := 'BEGIN';
BEGIN
    SELECT pg_get_functiondef(
        'public.portal_notification_email_recipient(uuid,uuid)'::regprocedure
    )
    INTO v_definition;

    IF position(v_anchor IN v_definition) = 0 THEN
        RAISE EXCEPTION 'Unexpected recipient function structure';
    END IF;

    IF position(
        'portal_notification_reminder_valid' IN v_definition
    ) > 0 THEN
        RAISE EXCEPTION 'Reminder authorization already installed';
    END IF;

    v_updated := regexp_replace(
        v_definition,
        '\mBEGIN\M',
        E'BEGIN\n    IF NOT public.portal_notification_reminder_valid(p_delivery_id) THEN\n        RETURN NULL;\n    END IF;'
    );

    IF v_updated = v_definition THEN
        RAISE EXCEPTION 'Recipient authorization patch failed';
    END IF;

    EXECUTE v_updated;
END;
$$;

COMMIT;