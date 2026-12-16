-- Keep the existing agent task reminder generator authoritative.
-- Preserve existing reminder validation and database permissions.
-- Do not change production delivery controls.

DO $migration$
DECLARE
    v_definition text;
    v_updated text;
    v_anchor text :=
        'WHERE c.due_at > v_now';
BEGIN
    SELECT pg_get_functiondef(
        'public.portal_notification_generate_reminders(integer)'::regprocedure
    )
    INTO v_definition;

    IF strpos(v_definition, v_anchor) = 0 THEN
        RAISE EXCEPTION
            'Expected reminder generator anchor not found';
    END IF;

    IF (
        length(v_definition) -
        length(replace(v_definition, v_anchor, ''))
    ) / length(v_anchor) <> 1 THEN
        RAISE EXCEPTION
            'Ambiguous reminder generator anchor';
    END IF;

    v_updated := replace(
        v_definition,
        v_anchor,
        'WHERE c.source_type <> ''task''
           AND c.due_at > v_now'
    );

    EXECUTE v_updated;
END;
$migration$;

-- Existing queued task reminders from the new generator
-- must not be delivered after the legacy generator becomes
-- the authoritative task reminder source.

UPDATE public.portal_notification_deliveries d
SET status = 'blocked',
    error_code = 'duplicate_task_reminder_prevention',
    updated_at = now()
WHERE d.channel = 'email'
  AND d.status = 'pending'
  AND EXISTS (
      SELECT 1
      FROM public.portal_notification_reminders r
      WHERE r.notification_id = d.notification_id
        AND r.recipient_role = d.recipient_role
        AND r.source_type = 'task'
  );

-- Respect agent task notification preferences at delivery time,
-- including preference changes after a notification was queued.

DO $migration$
DECLARE
    v_definition text;
    v_updated text;
    v_anchor text :=
        'AND n.id = d.notification_id';
BEGIN
    SELECT pg_get_functiondef(
        'public.portal_notification_email_recipient_base(uuid,uuid)'::regprocedure
    )
    INTO v_definition;

    IF (
        length(v_definition) -
        length(replace(v_definition, v_anchor, ''))
    ) / length(v_anchor) <> 1 THEN
        RAISE EXCEPTION
            'Unexpected agent recipient authorization definition';
    END IF;

    v_updated := replace(
        v_definition,
        v_anchor,
        v_anchor || '
                    AND (
                        n.category <> ''task''
                        OR coalesce((
                            SELECT p.task_notifications
                            FROM public.agent_preferences p
                            WHERE p.agent_id = a.user_id
                        ), true)
                    )'
    );

    EXECUTE v_updated;
END;
$migration$;

REVOKE ALL ON FUNCTION
    public.portal_notification_generate_reminders(integer)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.portal_notification_generate_reminders(integer)
TO service_role;

REVOKE ALL ON FUNCTION
    public.portal_notification_email_recipient_base(uuid,uuid)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.portal_notification_email_recipient_base(uuid,uuid)
TO service_role;