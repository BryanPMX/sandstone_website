BEGIN;

-- =========================================================
-- PROVIDER EVENT RECONCILIATION
-- =========================================================

CREATE FUNCTION private.communication_reconcile_email_events(
    p_provider_message_id text
)
RETURNS integer
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_record public.communication_records%ROWTYPE;
    v_event public.communication_events%ROWTYPE;
    v_status text;
    v_reason text;
    v_count integer := 0;
BEGIN
    SELECT *
    INTO v_record
    FROM public.communication_records
    WHERE provider = 'resend'
    AND provider_message_id = p_provider_message_id
    AND channel = 'email'
    AND direction = 'outbound'
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN 0;
    END IF;

    FOR v_event IN
        SELECT *
        FROM public.communication_events
        WHERE provider = 'resend'
        AND provider_message_id = p_provider_message_id
        AND processed_at IS NULL
        ORDER BY occurred_at, received_at, id
        FOR UPDATE
    LOOP
        v_status := v_record.status;
        v_reason := NULL;

        CASE v_event.event_type
            WHEN 'email.sent' THEN
                IF v_record.status IN (
                    'submitted', 'uncertain'
                ) THEN
                    v_status := 'sent';
                END IF;

            WHEN 'email.delivered' THEN
                IF v_record.status IN (
                    'submitted', 'sent', 'uncertain'
                ) THEN
                    v_status := 'delivered';
                END IF;

            WHEN 'email.bounced' THEN
                IF v_record.status <> 'complained' THEN
                    v_status := 'bounced';
                END IF;

                IF v_event.payload ->> 'bounce_type'
                    = 'Permanent'
                THEN
                    v_reason := 'hard_bounce';
                END IF;

            WHEN 'email.complained' THEN
                v_status := 'complained';
                v_reason := 'complaint';

            WHEN 'email.failed' THEN
                IF v_record.status IN (
                    'submitted', 'sent', 'uncertain'
                ) THEN
                    v_status := 'failed';
                END IF;

            ELSE
                NULL;
        END CASE;

        UPDATE public.communication_records
        SET
            status = v_status,
            sent_at = CASE
                WHEN v_event.event_type = 'email.sent'
                    THEN least(
                        coalesce(
                            sent_at,
                            v_event.occurred_at
                        ),
                        v_event.occurred_at
                    )
                ELSE sent_at
            END,
            delivered_at = CASE
                WHEN v_event.event_type = 'email.delivered'
                    THEN least(
                        coalesce(
                            delivered_at,
                            v_event.occurred_at
                        ),
                        v_event.occurred_at
                    )
                ELSE delivered_at
            END
        WHERE id = v_record.id
        RETURNING * INTO v_record;

        IF v_reason IS NOT NULL THEN
            INSERT INTO public.communication_suppressions (
                channel,
                destination,
                scope,
                reason,
                source
            )
            VALUES (
                'email',
                v_record.recipient_address,
                'all',
                v_reason,
                'resend_webhook'
            )
            ON CONFLICT DO NOTHING;

            PERFORM private.communication_audit(
                'provider_suppression',
                'communication',
                v_record.id::text,
                v_record.contact_id,
                v_record.id,
                jsonb_build_object(
                    'provider', 'resend',
                    'reason', v_reason
                )
            );
        END IF;

        UPDATE public.communication_events
        SET
            communication_id = v_record.id,
            processed_at = now()
        WHERE id = v_event.id;

        v_count := v_count + 1;
    END LOOP;

    RETURN v_count;
END;
$$;

-- =========================================================
-- AUTHENTICATED PROVIDER EVENT INGESTION
-- =========================================================

CREATE FUNCTION private.communication_ingest_email_event(
    p_event_id text,
    p_message_id text,
    p_event_type text,
    p_occurred_at timestamptz,
    p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_id uuid;
    v_inserted boolean;
    v_processed integer;
BEGIN
    IF length(coalesce(p_event_id, '')) NOT BETWEEN 1 AND 255
       OR length(coalesce(p_message_id, '')) NOT BETWEEN 1 AND 255
       OR p_occurred_at IS NULL
       OR p_event_type IS NULL
       OR p_event_type NOT IN (
           'email.sent',
           'email.delivered',
           'email.delivery_delayed',
           'email.bounced',
           'email.complained',
           'email.failed',
           'email.opened',
           'email.clicked',
           'email.suppressed'
       )
       OR p_payload IS NULL
       OR jsonb_typeof(p_payload) <> 'object'
       OR length(p_payload::text) > 10000
    THEN
        RAISE EXCEPTION 'Invalid provider event';
    END IF;

    INSERT INTO public.communication_events (
        provider,
        provider_event_id,
        provider_message_id,
        event_type,
        payload,
        occurred_at
    )
    VALUES (
        'resend',
        p_event_id,
        p_message_id,
        p_event_type,
        p_payload,
        p_occurred_at
    )
    ON CONFLICT (provider, provider_event_id)
    DO NOTHING
    RETURNING id INTO v_id;

    v_inserted := FOUND;

    v_processed :=
        private.communication_reconcile_email_events(
            p_message_id
        );

    RETURN jsonb_build_object(
        'inserted', v_inserted,
        'processed', v_processed
    );
END;
$$;

CREATE FUNCTION public.communication_ingest_email_event(
    p_event_id text,
    p_message_id text,
    p_event_type text,
    p_occurred_at timestamptz,
    p_payload jsonb
)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT private.communication_ingest_email_event(
        p_event_id,
        p_message_id,
        p_event_type,
        p_occurred_at,
        p_payload
    );
$$;

-- =========================================================
-- RECONCILE EVENTS THAT ARRIVED BEFORE WORKER COMPLETION
-- =========================================================

CREATE FUNCTION private.communication_reconcile_on_submission()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NEW.provider = 'resend'
       AND NEW.channel = 'email'
       AND NEW.provider_message_id IS NOT NULL
       AND OLD.provider_message_id
           IS DISTINCT FROM NEW.provider_message_id
    THEN
        PERFORM private.communication_reconcile_email_events(
            NEW.provider_message_id
        );
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER communication_reconcile_email_submission
AFTER UPDATE OF provider_message_id
ON public.communication_records
FOR EACH ROW
EXECUTE FUNCTION private.communication_reconcile_on_submission();

-- =========================================================
-- REPROCESS UNMATCHED EVENTS
-- =========================================================

CREATE FUNCTION private.communication_reconcile_pending_email()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_item record;
    v_count integer := 0;
BEGIN
    FOR v_item IN
        SELECT DISTINCT e.provider_message_id
        FROM public.communication_events e
        JOIN public.communication_records r
          ON r.provider = e.provider
         AND r.provider_message_id = e.provider_message_id
        WHERE e.provider = 'resend'
        AND e.processed_at IS NULL
        AND r.channel = 'email'
        AND r.direction = 'outbound'
        LIMIT 100
    LOOP
        v_count := v_count +
            private.communication_reconcile_email_events(
                v_item.provider_message_id
            );
    END LOOP;

    RETURN v_count;
END;
$$;

CREATE FUNCTION public.communication_reconcile_pending_email()
RETURNS integer
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT private.communication_reconcile_pending_email();
$$;

-- =========================================================
-- PERMISSIONS
-- =========================================================

REVOKE ALL ON FUNCTION
    private.communication_reconcile_email_events(text)
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    private.communication_reconcile_on_submission()
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    private.communication_ingest_email_event(
        text, text, text, timestamptz, jsonb
    )
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.communication_ingest_email_event(
        text, text, text, timestamptz, jsonb
    )
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    private.communication_ingest_email_event(
        text, text, text, timestamptz, jsonb
    )
TO service_role;

GRANT EXECUTE ON FUNCTION
    public.communication_ingest_email_event(
        text, text, text, timestamptz, jsonb
    )
TO service_role;

REVOKE ALL ON FUNCTION
    private.communication_reconcile_pending_email()
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.communication_reconcile_pending_email()
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    private.communication_reconcile_pending_email()
TO service_role;

GRANT EXECUTE ON FUNCTION
    public.communication_reconcile_pending_email()
TO service_role;

CREATE INDEX communication_events_pending_provider_idx
ON public.communication_events (
    provider,
    provider_message_id,
    occurred_at
)
WHERE processed_at IS NULL;

COMMIT;