BEGIN;

-- Safe contact phone normalization for matching.

CREATE FUNCTION private.communication_try_phone(
    p_phone text
)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
BEGIN
    IF p_phone IS NULL THEN
        RETURN NULL;
    END IF;

    RETURN private.communication_normalize_destination(
        'sms',
        p_phone
    );
EXCEPTION
    WHEN raise_exception THEN
        RETURN NULL;
END;
$$;

-- Incoming SMS ingestion and opt-out enforcement.

CREATE FUNCTION private.communication_ingest_sms(
    p_message_id text,
    p_sender text,
    p_recipient text,
    p_body text,
    p_opt_out_type text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_sender text;
    v_recipient text;
    v_contact_id uuid;
    v_record_id uuid;
    v_match_count bigint;
    v_is_stop boolean;
BEGIN
    IF p_message_id IS NULL
       OR p_message_id !~ '^SM[0-9a-fA-F]{32}$'
       OR p_body IS NULL
       OR length(p_body) > 10000
    THEN
        RAISE EXCEPTION 'Invalid inbound SMS';
    END IF;

    v_sender :=
        private.communication_normalize_destination(
            'sms',
            p_sender
        );

    v_recipient :=
        private.communication_normalize_destination(
            'sms',
            p_recipient
        );

    PERFORM pg_advisory_xact_lock(
        hashtextextended(
            'sms:' || v_sender,
            0
        )
    );

    SELECT id
    INTO v_record_id
    FROM public.communication_records
    WHERE provider = 'twilio'
    AND provider_message_id = p_message_id;

    IF FOUND THEN
        RETURN v_record_id;
    END IF;

    SELECT count(*)
    INTO v_match_count
    FROM public.crm_contacts
    WHERE archived_at IS NULL
    AND private.communication_try_phone(phone)
        = v_sender;

    IF v_match_count = 1 THEN
        SELECT id
        INTO v_contact_id
        FROM public.crm_contacts
        WHERE archived_at IS NULL
        AND private.communication_try_phone(phone)
            = v_sender;
    END IF;

    v_is_stop :=
        upper(btrim(coalesce(p_opt_out_type, '')))
            = 'STOP'
        OR upper(btrim(p_body)) IN (
            'STOP',
            'STOPALL',
            'UNSUBSCRIBE',
            'CANCEL',
            'END',
            'QUIT',
            'REVOKE',
            'OPTOUT'
        );

    INSERT INTO public.communication_records (
        contact_id,
        channel,
        direction,
        purpose,
        body,
        sender_address,
        recipient_address,
        provider,
        provider_message_id,
        status,
        idempotency_key
    )
    VALUES (
        v_contact_id,
        'sms',
        'inbound',
        'transactional',
        p_body,
        v_sender,
        v_recipient,
        'twilio',
        p_message_id,
        'received',
        'twilio-inbound:' || p_message_id
    )
    RETURNING id INTO v_record_id;

    IF v_is_stop THEN
        -- Destination-level suppression applies even
        -- when no unique CRM contact can be identified.
        PERFORM private.communication_apply_opt_out(
            NULL,
            'sms',
            v_sender,
            'all',
            'twilio_inbound',
            'recipient_stop_request'
        );
    END IF;

    PERFORM private.communication_audit(
        'inbound_sms_received',
        'communication',
        v_record_id::text,
        v_contact_id,
        v_record_id,
        jsonb_build_object(
            'matched_contact', v_contact_id IS NOT NULL,
            'opt_out', v_is_stop
        )
    );

    RETURN v_record_id;
END;
$$;

CREATE FUNCTION public.communication_ingest_sms(
    p_message_id text,
    p_sender text,
    p_recipient text,
    p_body text,
    p_opt_out_type text
)
RETURNS uuid
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT private.communication_ingest_sms(
        p_message_id,
        p_sender,
        p_recipient,
        p_body,
        p_opt_out_type
    );
$$;

-- Reconcile SMS delivery events.

CREATE FUNCTION private.communication_reconcile_sms_events(
    p_message_id text
)
RETURNS integer
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_record public.communication_records%ROWTYPE;
    v_event public.communication_events%ROWTYPE;
    v_status text;
    v_count integer := 0;
BEGIN
    SELECT *
    INTO v_record
    FROM public.communication_records
    WHERE provider = 'twilio'
    AND provider_message_id = p_message_id
    AND channel = 'sms'
    AND direction = 'outbound'
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN 0;
    END IF;

    FOR v_event IN
        SELECT *
        FROM public.communication_events
        WHERE provider = 'twilio'
        AND provider_message_id = p_message_id
        AND processed_at IS NULL
        ORDER BY received_at, id
        FOR UPDATE
    LOOP
        v_status := v_record.status;

        CASE v_event.event_type
            WHEN 'sms.sent' THEN
                IF v_record.status IN (
                    'submitted', 'uncertain'
                ) THEN
                    v_status := 'sent';
                END IF;

            WHEN 'sms.delivered' THEN
                IF v_record.status IN (
                    'submitted', 'sent',
                    'uncertain', 'failed'
                ) THEN
                    v_status := 'delivered';
                END IF;

            WHEN 'sms.failed' THEN
                IF v_record.status IN (
                    'submitted', 'sent', 'uncertain'
                ) THEN
                    v_status := 'failed';
                END IF;

            WHEN 'sms.undelivered' THEN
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
                WHEN v_event.event_type = 'sms.sent'
                THEN coalesce(
                    sent_at,
                    v_event.occurred_at
                )
                ELSE sent_at
            END,
            delivered_at = CASE
                WHEN v_event.event_type = 'sms.delivered'
                THEN coalesce(
                    delivered_at,
                    v_event.occurred_at
                )
                ELSE delivered_at
            END,
            error_code = CASE
                WHEN v_status = 'failed'
                THEN coalesce(
                    v_event.payload ->> 'error_code',
                    error_code
                )
                WHEN v_status = 'delivered'
                THEN NULL
                ELSE error_code
            END
        WHERE id = v_record.id
        RETURNING * INTO v_record;

        -- Twilio error 21610 indicates an opted-out
        -- destination. Preserve that protection locally.
        IF v_event.payload ->> 'error_code' = '21610' THEN
            INSERT INTO public.communication_suppressions (
                channel,
                destination,
                scope,
                reason,
                source
            )
            VALUES (
                'sms',
                v_record.recipient_address,
                'all',
                'opt_out',
                'twilio_status_callback'
            )
            ON CONFLICT DO NOTHING;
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

CREATE FUNCTION private.communication_ingest_sms_status(
    p_message_id text,
    p_status text,
    p_error_code text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_event_id text;
    v_processed integer;
BEGIN
    IF p_message_id IS NULL
       OR p_message_id !~ '^SM[0-9a-fA-F]{32}$'
       OR p_status IS NULL
       OR p_status NOT IN (
           'accepted',
           'queued',
           'sending',
           'sent',
           'delivered',
           'undelivered',
           'failed',
           'scheduled',
           'canceled'
       )
       OR (
           p_error_code IS NOT NULL
           AND p_error_code !~ '^[0-9]{1,10}$'
       )
    THEN
        RAISE EXCEPTION 'Invalid SMS status event';
    END IF;

    v_event_id :=
        p_message_id || ':' ||
        p_status || ':' ||
        coalesce(p_error_code, 'none');

    INSERT INTO public.communication_events (
        provider,
        provider_event_id,
        provider_message_id,
        event_type,
        payload,
        occurred_at
    )
    VALUES (
        'twilio',
        v_event_id,
        p_message_id,
        'sms.' || p_status,
        jsonb_strip_nulls(
            jsonb_build_object(
                'error_code',
                p_error_code
            )
        ),
        now()
    )
    ON CONFLICT (
        provider,
        provider_event_id
    )
    DO NOTHING;

    v_processed :=
        private.communication_reconcile_sms_events(
            p_message_id
        );

    RETURN jsonb_build_object(
        'processed',
        v_processed
    );
END;
$$;

CREATE FUNCTION public.communication_ingest_sms_status(
    p_message_id text,
    p_status text,
    p_error_code text
)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT private.communication_ingest_sms_status(
        p_message_id,
        p_status,
        p_error_code
    );
$$;

-- Handle callbacks received before provider submission
-- has been recorded by the worker.

CREATE FUNCTION private.communication_reconcile_sms_submission()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NEW.provider = 'twilio'
       AND NEW.channel = 'sms'
       AND NEW.provider_message_id IS NOT NULL
       AND OLD.provider_message_id
           IS DISTINCT FROM NEW.provider_message_id
    THEN
        PERFORM private.communication_reconcile_sms_events(
            NEW.provider_message_id
        );
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER communication_reconcile_sms_submission
AFTER UPDATE OF provider_message_id
ON public.communication_records
FOR EACH ROW
EXECUTE FUNCTION private.communication_reconcile_sms_submission();

CREATE FUNCTION private.communication_reconcile_pending_sms()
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
        WHERE e.provider = 'twilio'
        AND e.processed_at IS NULL
        AND r.direction = 'outbound'
        AND r.channel = 'sms'
        LIMIT 100
    LOOP
        v_count := v_count +
            private.communication_reconcile_sms_events(
                v_item.provider_message_id
            );
    END LOOP;

    RETURN v_count;
END;
$$;

CREATE FUNCTION public.communication_reconcile_pending_sms()
RETURNS integer
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT private.communication_reconcile_pending_sms();
$$;

-- Restrict all provider operations to service_role.

REVOKE ALL ON FUNCTION
    private.communication_try_phone(text),
    private.communication_reconcile_sms_events(text),
    private.communication_reconcile_sms_submission()
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    private.communication_ingest_sms(
        text, text, text, text, text
    ),
    public.communication_ingest_sms(
        text, text, text, text, text
    ),
    private.communication_ingest_sms_status(
        text, text, text
    ),
    public.communication_ingest_sms_status(
        text, text, text
    ),
    private.communication_reconcile_pending_sms(),
    public.communication_reconcile_pending_sms()
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    private.communication_ingest_sms(
        text, text, text, text, text
    ),
    public.communication_ingest_sms(
        text, text, text, text, text
    ),
    private.communication_ingest_sms_status(
        text, text, text
    ),
    public.communication_ingest_sms_status(
        text, text, text
    ),
    private.communication_reconcile_pending_sms(),
    public.communication_reconcile_pending_sms()
TO service_role;

COMMIT;