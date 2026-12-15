BEGIN;

CREATE TABLE public.portal_notification_deliveries (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    notification_id uuid NOT NULL,

    recipient_user_id uuid NOT NULL
        REFERENCES auth.users(id) ON DELETE CASCADE,

    recipient_role text NOT NULL
        CHECK (recipient_role IN ('client', 'agent')),

    related_client_id uuid
        REFERENCES auth.users(id) ON DELETE SET NULL,

    channel text NOT NULL
        CHECK (channel IN ('email', 'sms')),

    category text NOT NULL,

    status text NOT NULL DEFAULT 'pending'
        CHECK (
            status IN (
                'pending',
                'processing',
                'accepted',
                'sent',
                'delivered',
                'delayed',
                'failed',
                'blocked',
                'uncertain',
                'bounced',
                'complained',
                'suppressed',
                'expired'
            )
        ),

    attempt_count integer NOT NULL DEFAULT 0
        CHECK (attempt_count BETWEEN 0 AND 5),

    provider_message_id text,

    error_code text,

    lock_token uuid,

    locked_at timestamptz,

    next_attempt_at timestamptz NOT NULL DEFAULT now(),

    expires_at timestamptz NOT NULL
        DEFAULT (now() + interval '24 hours'),

    created_at timestamptz NOT NULL DEFAULT now(),

    updated_at timestamptz NOT NULL DEFAULT now(),

    UNIQUE (
        recipient_role,
        notification_id,
        channel
    )
);

CREATE INDEX portal_notification_pending_idx
ON public.portal_notification_deliveries (
    channel,
    next_attempt_at,
    created_at
)
WHERE status = 'pending';

CREATE UNIQUE INDEX portal_notification_provider_idx
ON public.portal_notification_deliveries (
    channel,
    provider_message_id
)
WHERE provider_message_id IS NOT NULL;

CREATE INDEX portal_notification_recipient_idx
ON public.portal_notification_deliveries (
    recipient_user_id,
    created_at DESC
);

ALTER TABLE public.portal_notification_deliveries
ENABLE ROW LEVEL SECURITY;

REVOKE ALL
ON public.portal_notification_deliveries
FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT, INSERT, UPDATE
ON public.portal_notification_deliveries
TO service_role;

CREATE TABLE public.portal_notification_provider_events (
    provider text NOT NULL
        CHECK (provider IN ('resend', 'twilio')),

    event_id text NOT NULL,

    provider_message_id text NOT NULL,

    event_type text NOT NULL,

    occurred_at timestamptz NOT NULL,

    received_at timestamptz NOT NULL DEFAULT now(),

    PRIMARY KEY (provider, event_id)
);

CREATE INDEX portal_notification_event_message_idx
ON public.portal_notification_provider_events (
    provider,
    provider_message_id,
    occurred_at
);

ALTER TABLE public.portal_notification_provider_events
ENABLE ROW LEVEL SECURITY;

REVOKE ALL
ON public.portal_notification_provider_events
FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT, INSERT
ON public.portal_notification_provider_events
TO service_role;

CREATE FUNCTION private.enqueue_portal_notification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_enabled boolean;
BEGIN
    IF TG_TABLE_SCHEMA <> 'public' THEN
        RAISE EXCEPTION 'Unsupported notification schema';
    END IF;

    -- CLIENT NOTIFICATIONS:
    -- Respect the client's email and category preferences.

    IF TG_TABLE_NAME = 'client_notifications' THEN

        SELECT
            p.email_updates
            AND CASE NEW.category
                WHEN 'message'
                    THEN p.message_notifications
                WHEN 'showing'
                    THEN p.showing_notifications
                WHEN 'document'
                    THEN p.document_notifications
                WHEN 'journey'
                    THEN p.journey_notifications
                ELSE true
            END
        INTO v_enabled
        FROM public.client_preferences p
        WHERE p.user_id = NEW.user_id;

        IF v_enabled IS DISTINCT FROM true THEN
            RETURN NEW;
        END IF;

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

    -- AGENT NOTIFICATIONS:
    -- Automatically queue both email and SMS.
    -- No agent channel preference is required.
    -- Actual delivery requires worker authorization.

    ELSIF TG_TABLE_NAME = 'agent_notifications' THEN

        INSERT INTO public.portal_notification_deliveries (
            notification_id,
            recipient_user_id,
            recipient_role,
            related_client_id,
            channel,
            category
        )
        SELECT
            NEW.id,
            NEW.agent_id,
            'agent',
            NEW.client_id,
            channels.channel,
            NEW.category
        FROM (
            VALUES ('email'), ('sms')
        ) AS channels(channel)
        ON CONFLICT (
            recipient_role,
            notification_id,
            channel
        )
        DO NOTHING;

    ELSE
        RAISE EXCEPTION 'Unsupported notification source';
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL
ON FUNCTION private.enqueue_portal_notification()
FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER enqueue_client_portal_notification
AFTER INSERT ON public.client_notifications
FOR EACH ROW
EXECUTE FUNCTION private.enqueue_portal_notification();

CREATE TRIGGER enqueue_agent_portal_notification
AFTER INSERT ON public.agent_notifications
FOR EACH ROW
EXECUTE FUNCTION private.enqueue_portal_notification();

COMMIT;