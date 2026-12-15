BEGIN;

-- SMS is intentionally deferred.
-- Do not modify existing CRM communication settings.

UPDATE public.portal_notification_controls
SET sms_enabled = false,
    updated_at = now()
WHERE id = 1;

-- Retain existing pending SMS records for audit purposes.
-- Do not delete historical deliveries.
-- Do not modify accepted, delivered or uncertain messages.

UPDATE public.portal_notification_deliveries
SET status = 'blocked',
    error_code = 'sms_integration_deferred',
    lock_token = NULL,
    locked_at = NULL,
    updated_at = now()
WHERE channel = 'sms'
  AND status = 'pending';

-- Prevent future portal SMS deliveries from being queued.
-- This trigger will be replaced in a future SMS migration.

CREATE OR REPLACE FUNCTION private.enqueue_portal_notification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_email_allowed boolean;
BEGIN
    IF TG_TABLE_SCHEMA <> 'public' THEN
        RAISE EXCEPTION 'Unexpected notification source';
    END IF;

    IF TG_TABLE_NAME = 'client_notifications' THEN

        SELECT
            p.email_updates
            AND CASE NEW.category
                WHEN 'message' THEN
                    p.message_notifications
                WHEN 'showing' THEN
                    p.showing_notifications
                WHEN 'document' THEN
                    p.document_notifications
                WHEN 'journey' THEN
                    p.journey_notifications
                ELSE true
            END
        INTO v_email_allowed
        FROM public.client_preferences p
        WHERE p.user_id = NEW.user_id;

        IF coalesce(v_email_allowed, false) THEN

            INSERT INTO public.portal_notification_deliveries (
                notification_id,
                recipient_user_id,
                recipient_role,
                related_client_id,
                channel,
                category
            )
            VALUES (
                NEW.id,
                NEW.user_id,
                'client',
                NEW.user_id,
                'email',
                NEW.category
            )
            ON CONFLICT (
                recipient_role,
                notification_id,
                channel
            )
            DO NOTHING;

        END IF;

    ELSIF TG_TABLE_NAME = 'agent_notifications' THEN

        -- Agents receive automatic email notifications.
        -- No agent email preference is required.

        INSERT INTO public.portal_notification_deliveries (
            notification_id,
            recipient_user_id,
            recipient_role,
            related_client_id,
            channel,
            category
        )
        VALUES (
            NEW.id,
            NEW.agent_id,
            'agent',
            NEW.client_id,
            'email',
            NEW.category
        )
        ON CONFLICT (
            recipient_role,
            notification_id,
            channel
        )
        DO NOTHING;

    ELSE

        RAISE EXCEPTION 'Unexpected notification source';

    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION
    private.enqueue_portal_notification()
FROM PUBLIC, anon, authenticated, service_role;

-- Defense in depth:
-- Prevent other code from inserting portal SMS deliveries
-- while the SMS integration is deferred.

CREATE FUNCTION private.portal_notification_defer_sms()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
    IF NEW.channel = 'sms' THEN
        RAISE EXCEPTION 'Portal SMS integration is deferred';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER defer_portal_notification_sms
BEFORE INSERT
ON public.portal_notification_deliveries
FOR EACH ROW
EXECUTE FUNCTION private.portal_notification_defer_sms();

REVOKE ALL ON FUNCTION
    private.portal_notification_defer_sms()
FROM PUBLIC, anon, authenticated, service_role;

-- Ensure that disabling email updates or a category
-- cancels affected pending email deliveries.
-- Existing in-app notifications remain unchanged.
-- Re-enabling preferences does not release old deliveries.

CREATE FUNCTION private.portal_notification_preferences_changed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    UPDATE public.portal_notification_deliveries d
    SET status = 'blocked',
        error_code = 'client_preference_disabled',
        lock_token = NULL,
        locked_at = NULL,
        updated_at = now()
    WHERE d.recipient_user_id = NEW.user_id
      AND d.recipient_role = 'client'
      AND d.channel = 'email'
      AND d.status = 'pending'
      AND (
          NOT NEW.email_updates
          OR NOT CASE d.category
              WHEN 'message' THEN
                  NEW.message_notifications
              WHEN 'showing' THEN
                  NEW.showing_notifications
              WHEN 'document' THEN
                  NEW.document_notifications
              WHEN 'journey' THEN
                  NEW.journey_notifications
              ELSE true
          END
      );

    RETURN NEW;
END;
$$;

CREATE TRIGGER cancel_disabled_portal_email_preferences
AFTER INSERT OR UPDATE OF
    email_updates,
    message_notifications,
    showing_notifications,
    document_notifications,
    journey_notifications
ON public.client_preferences
FOR EACH ROW
EXECUTE FUNCTION private.portal_notification_preferences_changed();

REVOKE ALL ON FUNCTION
    private.portal_notification_preferences_changed()
FROM PUBLIC, anon, authenticated, service_role;

-- Cancel existing pending client emails whose current
-- preferences do not permit delivery.

UPDATE public.portal_notification_deliveries d
SET status = 'blocked',
    error_code = 'client_preference_disabled',
    lock_token = NULL,
    locked_at = NULL,
    updated_at = now()
WHERE d.recipient_role = 'client'
  AND d.channel = 'email'
  AND d.status = 'pending'
  AND NOT EXISTS (
      SELECT 1
      FROM public.client_preferences p
      WHERE p.user_id = d.recipient_user_id
        AND p.email_updates
        AND CASE d.category
            WHEN 'message' THEN
                p.message_notifications
            WHEN 'showing' THEN
                p.showing_notifications
            WHEN 'document' THEN
                p.document_notifications
            WHEN 'journey' THEN
                p.journey_notifications
            ELSE true
        END
  );

COMMIT;