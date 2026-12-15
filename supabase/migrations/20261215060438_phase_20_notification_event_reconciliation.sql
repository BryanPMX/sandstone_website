BEGIN;

CREATE FUNCTION private.portal_notification_reconcile_email(
    p_message_id text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_delivery_id uuid;
    v_status text;
    v_event_type text;
    v_new_status text;
BEGIN
    IF p_message_id IS NULL THEN
        RETURN false;
    END IF;

    SELECT d.id, d.status
    INTO v_delivery_id, v_status
    FROM public.portal_notification_deliveries d
    WHERE d.channel = 'email'
      AND d.provider_message_id = p_message_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    IF v_status NOT IN (
        'accepted',
        'sent',
        'delayed',
        'delivered',
        'failed',
        'bounced',
        'complained',
        'suppressed'
    ) THEN
        RETURN false;
    END IF;

    SELECT e.event_type
    INTO v_event_type
    FROM public.portal_notification_provider_events e
    WHERE e.provider = 'resend'
      AND e.provider_message_id = p_message_id
      AND e.event_type IN (
          'email.sent',
          'email.delivered',
          'email.delivery_delayed',
          'email.failed',
          'email.bounced',
          'email.complained',
          'email.suppressed'
      )
    ORDER BY
        CASE e.event_type
            WHEN 'email.complained' THEN 7
            WHEN 'email.bounced' THEN 6
            WHEN 'email.suppressed' THEN 5
            WHEN 'email.delivered' THEN 4
            WHEN 'email.failed' THEN 3
            WHEN 'email.delivery_delayed' THEN 2
            WHEN 'email.sent' THEN 1
            ELSE 0
        END DESC,
        e.occurred_at DESC,
        e.event_id DESC
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    v_new_status := CASE v_event_type
        WHEN 'email.sent' THEN 'sent'
        WHEN 'email.delivered' THEN 'delivered'
        WHEN 'email.delivery_delayed' THEN 'delayed'
        WHEN 'email.failed' THEN 'failed'
        WHEN 'email.bounced' THEN 'bounced'
        WHEN 'email.complained' THEN 'complained'
        WHEN 'email.suppressed' THEN 'suppressed'
    END;

    IF v_status = 'complained'
       AND v_new_status <> 'complained' THEN
        RETURN true;
    END IF;

    IF v_status = 'bounced'
       AND v_new_status NOT IN (
           'bounced', 'complained'
       ) THEN
        RETURN true;
    END IF;

    IF v_status = 'suppressed'
       AND v_new_status NOT IN (
           'suppressed', 'bounced', 'complained'
       ) THEN
        RETURN true;
    END IF;

    IF v_status = 'delivered'
       AND v_new_status IN (
           'sent', 'delayed', 'failed'
       ) THEN
        RETURN true;
    END IF;

    IF v_status = 'failed'
       AND v_new_status IN ('sent', 'delayed') THEN
        RETURN true;
    END IF;

    UPDATE public.portal_notification_deliveries
    SET status = v_new_status,
        error_code = CASE
            WHEN v_new_status IN (
                'failed',
                'bounced',
                'complained',
                'suppressed'
            )
            THEN replace(v_event_type, '.', '_')
            ELSE NULL
        END,
        updated_at = now()
    WHERE id = v_delivery_id
      AND status IS DISTINCT FROM v_new_status;

    RETURN true;
END;
$$;

CREATE FUNCTION private.portal_notification_reconcile_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
    IF NEW.provider = 'resend'
       AND NEW.event_type IN (
           'email.sent',
           'email.delivered',
           'email.delivery_delayed',
           'email.failed',
           'email.bounced',
           'email.complained',
           'email.suppressed'
       ) THEN

        PERFORM private.portal_notification_reconcile_email(
            NEW.provider_message_id
        );
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER reconcile_portal_notification_provider_event
AFTER INSERT
ON public.portal_notification_provider_events
FOR EACH ROW
EXECUTE FUNCTION private.portal_notification_reconcile_event();

CREATE FUNCTION private.portal_notification_reconcile_on_accept()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
    IF NEW.channel = 'email'
       AND NEW.status = 'accepted'
       AND NEW.provider_message_id IS NOT NULL THEN

        PERFORM private.portal_notification_reconcile_email(
            NEW.provider_message_id
        );
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER reconcile_portal_notification_on_accept
AFTER UPDATE OF provider_message_id
ON public.portal_notification_deliveries
FOR EACH ROW
WHEN (
    OLD.provider_message_id IS DISTINCT FROM NEW.provider_message_id
)
EXECUTE FUNCTION private.portal_notification_reconcile_on_accept();

-- Recover events that arrived concurrently with acceptance.
CREATE FUNCTION public.portal_notification_reconcile_pending_email(
    p_limit integer DEFAULT 100
)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_message_id text;
    v_count integer := 0;
BEGIN
    FOR v_message_id IN
        SELECT d.provider_message_id
        FROM public.portal_notification_deliveries d
        JOIN LATERAL (
            SELECT CASE e.event_type
                WHEN 'email.sent' THEN 'sent'
                WHEN 'email.delivered' THEN 'delivered'
                WHEN 'email.delivery_delayed' THEN 'delayed'
                WHEN 'email.failed' THEN 'failed'
                WHEN 'email.bounced' THEN 'bounced'
                WHEN 'email.complained' THEN 'complained'
                WHEN 'email.suppressed' THEN 'suppressed'
            END AS target_status
            FROM public.portal_notification_provider_events e
            WHERE e.provider = 'resend'
              AND e.provider_message_id = d.provider_message_id
              AND e.event_type IN (
                  'email.sent',
                  'email.delivered',
                  'email.delivery_delayed',
                  'email.failed',
                  'email.bounced',
                  'email.complained',
                  'email.suppressed'
              )
            ORDER BY
                CASE e.event_type
                    WHEN 'email.complained' THEN 7
                    WHEN 'email.bounced' THEN 6
                    WHEN 'email.suppressed' THEN 5
                    WHEN 'email.delivered' THEN 4
                    WHEN 'email.failed' THEN 3
                    WHEN 'email.delivery_delayed' THEN 2
                    WHEN 'email.sent' THEN 1
                    ELSE 0
                END DESC,
                e.occurred_at DESC,
                e.event_id DESC
            LIMIT 1
        ) latest ON true
        WHERE d.channel = 'email'
          AND d.provider_message_id IS NOT NULL
          AND d.status IN (
              'accepted',
              'sent',
              'delayed',
              'delivered',
              'failed',
              'bounced',
              'suppressed'
          )
          AND (
              CASE latest.target_status
                  WHEN 'complained' THEN 7
                  WHEN 'bounced' THEN 6
                  WHEN 'suppressed' THEN 5
                  WHEN 'delivered' THEN 4
                  WHEN 'failed' THEN 3
                  WHEN 'delayed' THEN 2
                  WHEN 'sent' THEN 1
                  ELSE 0
              END
          ) > (
              CASE d.status
                  WHEN 'complained' THEN 7
                  WHEN 'bounced' THEN 6
                  WHEN 'suppressed' THEN 5
                  WHEN 'delivered' THEN 4
                  WHEN 'failed' THEN 3
                  WHEN 'delayed' THEN 2
                  WHEN 'sent' THEN 1
                  ELSE 0
              END
          )
        ORDER BY d.created_at, d.id
        LIMIT greatest(1, least(coalesce(p_limit, 100), 500))
        FOR UPDATE OF d SKIP LOCKED
    LOOP
        IF private.portal_notification_reconcile_email(
            v_message_id
        ) THEN
            v_count := v_count + 1;
        END IF;
    END LOOP;

    RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION
    private.portal_notification_reconcile_email(text)
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    private.portal_notification_reconcile_event()
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    private.portal_notification_reconcile_on_accept()
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.portal_notification_reconcile_pending_email(integer)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    private.portal_notification_reconcile_email(text)
TO service_role;

GRANT EXECUTE ON FUNCTION
    public.portal_notification_reconcile_pending_email(integer)
TO service_role;

COMMIT;