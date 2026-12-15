BEGIN;

-- Separate safety controls for portal notifications.
-- Disabled by default, including after production deployment.

CREATE TABLE public.portal_notification_controls (
    id integer PRIMARY KEY CHECK (id = 1),
    email_enabled boolean NOT NULL DEFAULT false,
    sms_enabled boolean NOT NULL DEFAULT false,
    emergency_shutdown boolean NOT NULL DEFAULT true,
    email_hourly_limit integer NOT NULL DEFAULT 60
        CHECK (email_hourly_limit BETWEEN 1 AND 1000),
    sms_hourly_limit integer NOT NULL DEFAULT 30
        CHECK (sms_hourly_limit BETWEEN 1 AND 1000),
    updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.portal_notification_controls (id)
VALUES (1);

ALTER TABLE public.portal_notification_controls
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.portal_notification_controls
FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON public.portal_notification_controls
TO service_role;

-- Preserve the destination actually authorized for delivery.
-- Never substitute a user's new email when processing old bounces.

ALTER TABLE public.portal_notification_deliveries
ADD COLUMN recipient_destination text;

ALTER TABLE public.portal_notification_deliveries
ADD CONSTRAINT portal_notification_destination_length
CHECK (
    recipient_destination IS NULL
    OR length(recipient_destination) BETWEEN 1 AND 320
);

-- Dedicated attempt ledger supports atomic rolling rate limits.

CREATE TABLE public.portal_notification_attempts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    delivery_id uuid NOT NULL
        REFERENCES public.portal_notification_deliveries(id)
        ON DELETE CASCADE,
    channel text NOT NULL
        CHECK (channel IN ('email', 'sms')),
    attempt_number integer NOT NULL
        CHECK (attempt_number BETWEEN 1 AND 5),
    authorized_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (delivery_id, attempt_number)
);

CREATE INDEX portal_notification_attempts_rate_idx
ON public.portal_notification_attempts (
    channel,
    authorized_at DESC
);

ALTER TABLE public.portal_notification_attempts
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.portal_notification_attempts
FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT, INSERT ON public.portal_notification_attempts
TO service_role;

-- Dedicated suppression records.
-- All bounces are conservatively blocked until reviewed.

CREATE TABLE public.portal_notification_suppressions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    channel text NOT NULL
        CHECK (channel IN ('email', 'sms')),
    destination text NOT NULL
        CHECK (length(destination) BETWEEN 1 AND 320),
    reason text NOT NULL
        CHECK (reason IN (
            'bounce',
            'complaint',
            'provider_suppression',
            'invalid_destination',
            'manual'
        )),
    source_delivery_id uuid
        REFERENCES public.portal_notification_deliveries(id)
        ON DELETE SET NULL,
    active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    released_at timestamptz,
    CHECK (
        (active AND released_at IS NULL)
        OR
        (NOT active AND released_at IS NOT NULL)
    )
);

CREATE UNIQUE INDEX portal_notification_suppression_active_idx
ON public.portal_notification_suppressions (
    channel,
    destination,
    reason
)
WHERE active;

ALTER TABLE public.portal_notification_suppressions
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.portal_notification_suppressions
FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT, INSERT ON public.portal_notification_suppressions
TO service_role;

-- Record a suppression when a provider reports a terminal
-- deliverability or abuse event.

CREATE FUNCTION private.portal_notification_capture_suppression()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_reason text;
BEGIN
    IF NEW.channel <> 'email'
       OR NEW.recipient_destination IS NULL THEN
        RETURN NEW;
    END IF;

    v_reason := CASE NEW.status
        WHEN 'bounced' THEN 'bounce'
        WHEN 'complained' THEN 'complaint'
        WHEN 'suppressed' THEN 'provider_suppression'
        ELSE NULL
    END;

    IF v_reason IS NULL THEN
        RETURN NEW;
    END IF;

    INSERT INTO public.portal_notification_suppressions (
        channel,
        destination,
        reason,
        source_delivery_id
    )
    VALUES (
        'email',
        lower(btrim(NEW.recipient_destination)),
        v_reason,
        NEW.id
    )
    ON CONFLICT (
        channel,
        destination,
        reason
    ) WHERE active
    DO NOTHING;

    RETURN NEW;
END;
$$;

CREATE TRIGGER capture_portal_notification_suppression
AFTER UPDATE OF status
ON public.portal_notification_deliveries
FOR EACH ROW
WHEN (
    OLD.status IS DISTINCT FROM NEW.status
)
EXECUTE FUNCTION private.portal_notification_capture_suppression();

-- Check whether the email worker may process notifications.

CREATE FUNCTION public.portal_notification_email_ready()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT coalesce(
        (
            SELECT c.email_enabled
               AND NOT c.emergency_shutdown
            FROM public.portal_notification_controls c
            WHERE c.id = 1
        ),
        false
    );
$$;

-- Preserve the original recipient authorization logic.
-- Wrap it with destination pinning, suppression checks,
-- rate limiting and emergency shutdown.

ALTER FUNCTION public.portal_notification_email_recipient(uuid, uuid)
RENAME TO portal_notification_email_recipient_base;

CREATE FUNCTION public.portal_notification_email_recipient(
    p_delivery_id uuid,
    p_lock_token uuid
)
RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_destination text;
    v_previous_destination text;
    v_attempt integer;
    v_hourly_limit integer;
    v_recent_attempts integer;
    v_enabled boolean;
BEGIN
    -- Serialize authorization across concurrent email workers.
    PERFORM pg_advisory_xact_lock(20706001);

    SELECT
        c.email_enabled AND NOT c.emergency_shutdown,
        c.email_hourly_limit
    INTO v_enabled, v_hourly_limit
    FROM public.portal_notification_controls c
    WHERE c.id = 1;

    IF NOT coalesce(v_enabled, false) THEN
        RETURN NULL;
    END IF;

    SELECT d.recipient_destination, d.attempt_count
    INTO v_previous_destination, v_attempt
    FROM public.portal_notification_deliveries d
    WHERE d.id = p_delivery_id
      AND d.channel = 'email'
      AND d.status = 'processing'
      AND d.lock_token = p_lock_token
      AND d.expires_at > now()
      AND d.locked_at > now() - interval '5 minutes'
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    -- Original eligibility checks:
    -- confirmed account, role, assignment, preferences,
    -- account restrictions and existing CRM suppressions.

    v_destination :=
        public.portal_notification_email_recipient_base(
            p_delivery_id,
            p_lock_token
        );

    IF v_destination IS NULL THEN
        RETURN NULL;
    END IF;

    v_destination := lower(btrim(v_destination));

    IF length(v_destination) > 254
       OR v_destination !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
       OR v_destination ~ '[[:cntrl:]]' THEN
        RETURN NULL;
    END IF;

    -- Never reuse a delivery's idempotency key for a
    -- different recipient address.

    IF v_previous_destination IS NOT NULL
       AND v_previous_destination <> v_destination THEN
        RETURN NULL;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.portal_notification_suppressions s
        WHERE s.channel = 'email'
          AND s.destination = v_destination
          AND s.active
    ) THEN
        RETURN NULL;
    END IF;

    -- A repeated authorization for the same attempt
    -- must never grant a second send.

    IF EXISTS (
        SELECT 1
        FROM public.portal_notification_attempts a
        WHERE a.delivery_id = p_delivery_id
          AND a.attempt_number = v_attempt
    ) THEN
        RETURN NULL;
    END IF;

    SELECT count(*)
    INTO v_recent_attempts
    FROM public.portal_notification_attempts a
    WHERE a.channel = 'email'
      AND a.authorized_at > now() - interval '1 hour';

    IF v_recent_attempts >= v_hourly_limit THEN
        RETURN NULL;
    END IF;

    UPDATE public.portal_notification_deliveries
    SET recipient_destination = v_destination,
        updated_at = now()
    WHERE id = p_delivery_id;

    INSERT INTO public.portal_notification_attempts (
        delivery_id,
        channel,
        attempt_number
    )
    VALUES (
        p_delivery_id,
        'email',
        v_attempt
    );

    RETURN v_destination;
END;
$$;

-- Preserve the original claim logic and prevent claims
-- while notifications are disabled or the limit is reached.

ALTER FUNCTION public.portal_notification_claim_email()
RENAME TO portal_notification_claim_email_base;

CREATE FUNCTION public.portal_notification_claim_email()
RETURNS TABLE (
    delivery_id uuid,
    claim_token uuid,
    recipient_role text,
    category text,
    attempt_number integer
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_limit integer;
    v_recent integer;
    v_processing integer;
BEGIN
    PERFORM pg_advisory_xact_lock(20706001);

    IF NOT public.portal_notification_email_ready() THEN
        RETURN;
    END IF;

    SELECT c.email_hourly_limit
    INTO v_limit
    FROM public.portal_notification_controls c
    WHERE c.id = 1;

    SELECT count(*)
    INTO v_recent
    FROM public.portal_notification_attempts a
    WHERE a.channel = 'email'
      AND a.authorized_at > now() - interval '1 hour';

    SELECT count(*)
    INTO v_processing
    FROM public.portal_notification_deliveries d
    WHERE d.channel = 'email'
      AND d.status = 'processing'
      AND d.locked_at > now() - interval '5 minutes'
      AND NOT EXISTS (
          SELECT 1
          FROM public.portal_notification_attempts a
          WHERE a.delivery_id = d.id
            AND a.attempt_number = d.attempt_count
      );

    IF v_recent + v_processing >= v_limit THEN
        RETURN;
    END IF;

    RETURN QUERY
    SELECT
        c.delivery_id,
        c.claim_token,
        c.recipient_role,
        c.category,
        c.attempt_number
    FROM public.portal_notification_claim_email_base() c;
END;
$$;

REVOKE ALL ON FUNCTION
    private.portal_notification_capture_suppression()
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.portal_notification_email_ready()
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.portal_notification_email_recipient(uuid, uuid)
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.portal_notification_claim_email()
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.portal_notification_email_recipient_base(uuid, uuid)
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.portal_notification_claim_email_base()
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    public.portal_notification_email_ready()
TO service_role;

GRANT EXECUTE ON FUNCTION
    public.portal_notification_email_recipient(uuid, uuid)
TO service_role;

GRANT EXECUTE ON FUNCTION
    public.portal_notification_claim_email()
TO service_role;

-- Invoker wrappers require execution rights on their
-- underlying functions. These remain service-role-only.

GRANT EXECUTE ON FUNCTION
    public.portal_notification_email_recipient_base(uuid, uuid)
TO service_role;

GRANT EXECUTE ON FUNCTION
    public.portal_notification_claim_email_base()
TO service_role;

COMMIT;