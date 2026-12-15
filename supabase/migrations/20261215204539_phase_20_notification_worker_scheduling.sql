BEGIN;

-- Independent scheduler control.
-- Installing this migration cannot enable scheduling or delivery.

CREATE TABLE public.portal_notification_scheduler_controls (
    id integer PRIMARY KEY CHECK (id = 1),
    scheduling_enabled boolean NOT NULL DEFAULT false,
    updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.portal_notification_scheduler_controls (id)
VALUES (1);

ALTER TABLE public.portal_notification_scheduler_controls
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.portal_notification_scheduler_controls
FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT
ON public.portal_notification_scheduler_controls
TO service_role;

-- Singleton worker lease shared by scheduled and manual requests.

CREATE TABLE public.portal_notification_worker_lease (
    id integer PRIMARY KEY CHECK (id = 1),
    lease_token uuid,
    acquired_at timestamptz,
    expires_at timestamptz,
    CHECK (
        (
            lease_token IS NULL
            AND acquired_at IS NULL
            AND expires_at IS NULL
        )
        OR
        (
            lease_token IS NOT NULL
            AND acquired_at IS NOT NULL
            AND expires_at IS NOT NULL
            AND expires_at > acquired_at
        )
    )
);

INSERT INTO public.portal_notification_worker_lease (id)
VALUES (1);

ALTER TABLE public.portal_notification_worker_lease
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.portal_notification_worker_lease
FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT, UPDATE
ON public.portal_notification_worker_lease
TO service_role;

-- Store aggregate execution information only.
-- No email addresses, phone numbers, message bodies or credentials.

CREATE TABLE public.portal_notification_worker_runs (
    id uuid PRIMARY KEY,
    trigger_source text NOT NULL
        CHECK (trigger_source IN ('cron', 'manual')),
    status text NOT NULL DEFAULT 'running'
        CHECK (
            status IN (
                'running',
                'completed',
                'disabled',
                'failed',
                'interrupted'
            )
        ),
    started_at timestamptz NOT NULL DEFAULT now(),
    finished_at timestamptz,
    processed integer NOT NULL DEFAULT 0
        CHECK (processed >= 0),
    accepted integer NOT NULL DEFAULT 0
        CHECK (accepted >= 0),
    blocked integer NOT NULL DEFAULT 0
        CHECK (blocked >= 0),
    failed integer NOT NULL DEFAULT 0
        CHECK (failed >= 0),
    retried integer NOT NULL DEFAULT 0
        CHECK (retried >= 0),
    uncertain integer NOT NULL DEFAULT 0
        CHECK (uncertain >= 0),
    error_code text
        CHECK (
            error_code IS NULL
            OR length(error_code) <= 100
        ),
    CHECK (
        (status = 'running' AND finished_at IS NULL)
        OR
        (status <> 'running' AND finished_at IS NOT NULL)
    )
);

CREATE INDEX portal_notification_worker_runs_started_idx
ON public.portal_notification_worker_runs (
    started_at DESC
);

ALTER TABLE public.portal_notification_worker_runs
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.portal_notification_worker_runs
FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT, INSERT, UPDATE
ON public.portal_notification_worker_runs
TO service_role;

-- Atomically acquire a three-minute lease.
-- The endpoint's execution budget is sixty seconds.

CREATE FUNCTION public.portal_notification_acquire_worker(
    p_trigger_source text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_token uuid := gen_random_uuid();
    v_previous_token uuid;
    v_previous_expiry timestamptz;
    v_now timestamptz := clock_timestamp();
BEGIN
    IF p_trigger_source IS NULL
       OR p_trigger_source NOT IN ('cron', 'manual') THEN
        RAISE EXCEPTION 'Invalid notification trigger source';
    END IF;

    IF p_trigger_source = 'cron'
       AND NOT EXISTS (
           SELECT 1
           FROM public.portal_notification_scheduler_controls c
           WHERE c.id = 1
             AND c.scheduling_enabled
       ) THEN
        RETURN NULL;
    END IF;

    SELECT l.lease_token, l.expires_at
    INTO v_previous_token, v_previous_expiry
    FROM public.portal_notification_worker_lease l
    WHERE l.id = 1
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Notification lease unavailable';
    END IF;

    v_now := clock_timestamp();

    IF v_previous_token IS NOT NULL
       AND v_previous_expiry > v_now THEN
        RETURN NULL;
    END IF;

    -- Recover an execution whose previous lease expired.

    IF v_previous_token IS NOT NULL THEN
        UPDATE public.portal_notification_worker_runs
        SET status = 'interrupted',
            finished_at = v_now,
            error_code = 'worker_lease_expired'
        WHERE id = v_previous_token
          AND status = 'running';
    END IF;

    UPDATE public.portal_notification_worker_lease
    SET lease_token = v_token,
        acquired_at = v_now,
        expires_at = v_now + interval '3 minutes'
    WHERE id = 1;

    INSERT INTO public.portal_notification_worker_runs (
        id,
        trigger_source,
        status,
        started_at
    )
    VALUES (
        v_token,
        p_trigger_source,
        'running',
        v_now
    );

    RETURN v_token;
END;
$$;

-- Finish a run only when the caller still owns the lease.
-- An old worker cannot release a newer worker's lock.

CREATE FUNCTION public.portal_notification_finish_worker(
    p_token uuid,
    p_status text,
    p_processed integer,
    p_accepted integer,
    p_blocked integer,
    p_failed integer,
    p_retried integer,
    p_uncertain integer,
    p_error_code text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_current_token uuid;
    v_updated integer;
BEGIN
    IF p_token IS NULL
       OR p_status IS NULL
       OR p_status NOT IN (
           'completed',
           'disabled',
           'failed'
       ) THEN
        RETURN false;
    END IF;

    IF p_processed IS NULL
       OR p_accepted IS NULL
       OR p_blocked IS NULL
       OR p_failed IS NULL
       OR p_retried IS NULL
       OR p_uncertain IS NULL
       OR least(
           p_processed,
           p_accepted,
           p_blocked,
           p_failed,
           p_retried,
           p_uncertain
       ) < 0
       OR greatest(
           p_processed,
           p_accepted,
           p_blocked,
           p_failed,
           p_retried,
           p_uncertain
       ) > 1000 THEN
        RETURN false;
    END IF;

    SELECT l.lease_token
    INTO v_current_token
    FROM public.portal_notification_worker_lease l
    WHERE l.id = 1
    FOR UPDATE;

    IF v_current_token IS DISTINCT FROM p_token THEN
        RETURN false;
    END IF;

    UPDATE public.portal_notification_worker_runs
    SET status = p_status,
        finished_at = clock_timestamp(),
        processed = p_processed,
        accepted = p_accepted,
        blocked = p_blocked,
        failed = p_failed,
        retried = p_retried,
        uncertain = p_uncertain,
        error_code = left(p_error_code, 100)
    WHERE id = p_token
      AND status = 'running';

    GET DIAGNOSTICS v_updated = ROW_COUNT;

    IF v_updated <> 1 THEN
        RETURN false;
    END IF;

    UPDATE public.portal_notification_worker_lease
    SET lease_token = NULL,
        acquired_at = NULL,
        expires_at = NULL
    WHERE id = 1
      AND lease_token = p_token;

    RETURN true;
END;
$$;

-- Recovery does not send or retry messages.
-- Interrupted sends are marked uncertain.

CREATE FUNCTION public.portal_notification_recover_deliveries()
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_interrupted integer;
    v_expired integer;
BEGIN
    UPDATE public.portal_notification_deliveries
    SET status = 'uncertain',
        error_code = 'worker_interrupted',
        lock_token = NULL,
        locked_at = NULL,
        updated_at = now()
    WHERE status = 'processing'
      AND channel = 'email'
      AND locked_at < now() - interval '5 minutes';

    GET DIAGNOSTICS v_interrupted = ROW_COUNT;

    UPDATE public.portal_notification_deliveries
    SET status = 'expired',
        error_code = 'notification_expired',
        updated_at = now()
    WHERE status = 'pending'
      AND channel = 'email'
      AND expires_at <= now();

    GET DIAGNOSTICS v_expired = ROW_COUNT;

    RETURN v_interrupted + v_expired;
END;
$$;

REVOKE ALL ON FUNCTION
    public.portal_notification_acquire_worker(text)
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.portal_notification_finish_worker(
        uuid, text,
        integer, integer, integer,
        integer, integer, integer,
        text
    )
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.portal_notification_recover_deliveries()
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    public.portal_notification_acquire_worker(text)
TO service_role;

GRANT EXECUTE ON FUNCTION
    public.portal_notification_finish_worker(
        uuid, text,
        integer, integer, integer,
        integer, integer, integer,
        text
    )
TO service_role;

GRANT EXECUTE ON FUNCTION
    public.portal_notification_recover_deliveries()
TO service_role;

COMMIT;