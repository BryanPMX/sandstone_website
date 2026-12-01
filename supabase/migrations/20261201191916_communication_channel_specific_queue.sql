BEGIN;

CREATE FUNCTION private.communication_claim_channel(
    p_worker text,
    p_channel text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_settings public.communication_settings%ROWTYPE;
    v_record public.communication_records%ROWTYPE;
    v_queue public.communication_queue%ROWTYPE;
    v_candidate record;
    v_token uuid;
    v_provider text;
    v_attempts bigint;
BEGIN
    IF p_worker IS NULL
       OR length(p_worker) NOT BETWEEN 1 AND 200
       OR p_channel IS NULL
       OR p_channel NOT IN ('email', 'sms')
    THEN
        RAISE EXCEPTION 'Invalid worker claim';
    END IF;

    v_provider := CASE p_channel
        WHEN 'email' THEN 'resend'
        WHEN 'sms' THEN 'twilio'
    END;

    -- Preserve the shared hourly delivery limit.
    PERFORM pg_advisory_xact_lock(826105, 1);

    SELECT *
    INTO v_settings
    FROM public.communication_settings
    WHERE id = 1;

    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    IF v_settings.outbound_enabled IS NOT TRUE
       OR v_settings.development_mode IS NOT FALSE
       OR (
           p_channel = 'email'
           AND v_settings.email_enabled IS NOT TRUE
       )
       OR (
           p_channel = 'sms'
           AND v_settings.sms_enabled IS NOT TRUE
       )
    THEN
        RETURN NULL;
    END IF;

    SELECT count(*)
    INTO v_attempts
    FROM public.communication_delivery_attempts
    WHERE started_at >= now() - interval '1 hour';

    IF v_attempts >= v_settings.hourly_limit THEN
        RETURN NULL;
    END IF;

    FOR v_candidate IN
        SELECT
            q.id AS queue_id,
            r.id AS communication_id,
            r.contact_id,
            r.recipient_address
        FROM public.communication_queue q
        JOIN public.communication_records r
          ON r.id = q.communication_id
        JOIN public.communication_channels c
          ON c.channel = r.channel
        WHERE q.status IN ('pending', 'retry')
        AND q.scheduled_at <= now()
        AND q.next_attempt_at <= now()
        AND q.attempt_count < q.max_attempts
        AND r.status = 'queued'
        AND r.direction = 'outbound'
        AND r.channel = p_channel
        AND r.provider = v_provider
        AND c.provider = v_provider
        AND c.enabled IS TRUE

        -- Marketing stays unavailable until
        -- unsubscribe enforcement is complete.
        AND r.purpose = 'transactional'

        ORDER BY
            q.priority DESC,
            q.next_attempt_at,
            q.created_at
        LIMIT 25
    LOOP
        PERFORM 1
        FROM public.crm_contacts
        WHERE id = v_candidate.contact_id
        FOR SHARE;

        PERFORM pg_advisory_xact_lock(
            hashtextextended(
                p_channel || ':' ||
                v_candidate.recipient_address,
                0
            )
        );

        SELECT *
        INTO v_record
        FROM public.communication_records
        WHERE id = v_candidate.communication_id
        FOR UPDATE;

        IF NOT FOUND THEN
            CONTINUE;
        END IF;

        SELECT *
        INTO v_queue
        FROM public.communication_queue
        WHERE id = v_candidate.queue_id
        FOR UPDATE;

        IF NOT FOUND THEN
            CONTINUE;
        END IF;

        IF v_queue.status NOT IN ('pending', 'retry')
           OR v_record.status <> 'queued'
           OR v_queue.attempt_count >= v_queue.max_attempts
           OR v_queue.next_attempt_at > now()
           OR v_queue.scheduled_at > now()
           OR v_record.channel <> p_channel
           OR v_record.provider <> v_provider
           OR v_record.purpose <> 'transactional'
           OR v_record.contact_id
               IS DISTINCT FROM v_candidate.contact_id
           OR v_record.recipient_address
               IS DISTINCT FROM v_candidate.recipient_address
        THEN
            CONTINUE;
        END IF;

        IF private.communication_destination_matches(
            v_record.contact_id,
            v_record.channel,
            v_record.recipient_address
        ) IS NOT TRUE
        OR private.communication_consent_allowed(
            v_record.contact_id,
            v_record.channel,
            v_record.recipient_address,
            v_record.purpose
        ) IS NOT TRUE
        THEN
            UPDATE public.communication_queue
            SET
                status = 'blocked',
                last_error = 'destination_or_consent_denied',
                completed_at = now()
            WHERE id = v_queue.id;

            UPDATE public.communication_records
            SET
                status = 'suppressed',
                error_code = 'destination_or_consent_denied'
            WHERE id = v_record.id;

            PERFORM private.communication_audit(
                'delivery_blocked',
                'communication',
                v_record.id::text,
                v_record.contact_id,
                v_record.id,
                jsonb_build_object(
                    'reason',
                    'destination_or_consent_denied'
                )
            );

            CONTINUE;
        END IF;

        IF private.communication_delivery_allowed(
            v_record.contact_id,
            v_record.channel,
            v_record.recipient_address,
            v_record.purpose
        ) IS NOT TRUE
        THEN
            RETURN NULL;
        END IF;

        v_token := gen_random_uuid();

        UPDATE public.communication_queue
        SET
            status = 'processing',
            attempt_count = attempt_count + 1,
            locked_at = now(),
            locked_by = p_worker,
            lock_token = v_token,
            last_error = NULL
        WHERE id = v_queue.id
        RETURNING * INTO v_queue;

        UPDATE public.communication_records
        SET
            status = 'processing',
            error_code = NULL
        WHERE id = v_record.id;

        INSERT INTO public.communication_delivery_attempts (
            communication_id,
            queue_id,
            attempt_number,
            provider,
            status
        )
        VALUES (
            v_record.id,
            v_queue.id,
            v_queue.attempt_count,
            v_provider,
            'started'
        );

        RETURN jsonb_build_object(
            'queue_id', v_queue.id,
            'communication_id', v_record.id,
            'lock_token', v_token,
            'attempt_number', v_queue.attempt_count,
            'channel', v_record.channel,
            'provider', v_provider,
            'purpose', v_record.purpose,
            'recipient', v_record.recipient_address,
            'subject', v_record.subject,
            'body', v_record.body,
            'idempotency_key', v_record.idempotency_key
        );
    END LOOP;

    RETURN NULL;
END;
$$;

CREATE FUNCTION public.communication_worker_claim_channel(
    p_worker text,
    p_channel text
)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT private.communication_claim_channel(
        p_worker,
        p_channel
    );
$$;

REVOKE ALL ON FUNCTION
    private.communication_claim_channel(text, text)
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.communication_worker_claim_channel(text, text)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    private.communication_claim_channel(text, text)
TO service_role;

GRANT EXECUTE ON FUNCTION
    public.communication_worker_claim_channel(text, text)
TO service_role;

-- Retire the unrestricted legacy claim endpoint.

REVOKE ALL ON FUNCTION
    public.communication_worker_claim(text)
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    private.communication_claim_next(text)
FROM PUBLIC, anon, authenticated, service_role;

CREATE INDEX communication_records_channel_queue_idx
ON public.communication_records (
    channel,
    provider,
    purpose,
    status
)
WHERE direction = 'outbound'
AND status = 'queued';

COMMIT;