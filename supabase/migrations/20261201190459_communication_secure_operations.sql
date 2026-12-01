BEGIN;

-- =========================================================
-- CENTRAL AUDIT HELPER
-- =========================================================

CREATE FUNCTION private.communication_audit(
    p_action text,
    p_entity_type text,
    p_entity_id text,
    p_contact_id uuid,
    p_communication_id uuid,
    p_details jsonb DEFAULT '{}'::jsonb
)
RETURNS void
LANGUAGE sql
SET search_path = ''
AS $$
    INSERT INTO public.communication_audit_logs (
        actor_id,
        contact_id,
        communication_id,
        action,
        entity_type,
        entity_id,
        details
    )
    VALUES (
        auth.uid(),
        p_contact_id,
        p_communication_id,
        p_action,
        p_entity_type,
        p_entity_id,
        coalesce(p_details, '{}'::jsonb)
    );
$$;

-- =========================================================
-- OWNER AUTHORIZATION
-- =========================================================

CREATE FUNCTION private.communication_require_owner()
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF auth.uid() IS NULL
       OR NOT coalesce(private.is_owner_administrator(), false)
    THEN
        RAISE EXCEPTION 'Owner authorization required'
            USING ERRCODE = '42501';
    END IF;
END;
$$;

-- =========================================================
-- DESTINATION MATCHING
-- =========================================================

CREATE FUNCTION private.communication_destination_matches(
    p_contact_id uuid,
    p_channel text,
    p_destination text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
DECLARE
    v_destination text;
BEGIN
    SELECT CASE
        WHEN p_channel = 'email' THEN email
        WHEN p_channel = 'sms' THEN phone
        ELSE NULL
    END
    INTO v_destination
    FROM public.crm_contacts
    WHERE id = p_contact_id
    AND archived_at IS NULL;

    IF NOT FOUND OR v_destination IS NULL THEN
        RETURN false;
    END IF;

    RETURN private.communication_normalize_destination(
        p_channel, v_destination
    ) = p_destination;

EXCEPTION
    WHEN raise_exception THEN
        RETURN false;
END;
$$;

-- =========================================================
-- CONSENT MANAGEMENT
-- =========================================================

CREATE FUNCTION private.communication_record_consent(
    p_contact_id uuid,
    p_channel text,
    p_purpose text,
    p_action text,
    p_source text,
    p_evidence jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_contact public.crm_contacts%ROWTYPE;
    v_destination text;
    v_id uuid;
    v_allowed boolean;
BEGIN
    PERFORM private.communication_require_owner();

    IF p_channel IS NULL
       OR p_channel NOT IN ('email', 'sms')
       OR p_purpose IS NULL
       OR p_purpose NOT IN ('transactional', 'marketing')
       OR p_action IS NULL
       OR p_action NOT IN ('granted', 'revoked')
       OR length(coalesce(btrim(p_source), '')) = 0
       OR length(p_source) > 200
    THEN
        RAISE EXCEPTION 'Invalid consent request';
    END IF;

    IF p_action = 'granted' AND (
        p_evidence IS NULL
        OR jsonb_typeof(p_evidence) <> 'object'
        OR p_evidence = '{}'::jsonb
    ) THEN
        RAISE EXCEPTION 'Consent evidence is required';
    END IF;

    IF length(coalesce(p_evidence::text, '')) > 20000 THEN
        RAISE EXCEPTION 'Consent evidence is too large';
    END IF;

    SELECT *
    INTO v_contact
    FROM public.crm_contacts
    WHERE id = p_contact_id
    AND archived_at IS NULL
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Contact unavailable';
    END IF;

    v_destination :=
        private.communication_normalize_destination(
            p_channel,
            CASE WHEN p_channel = 'email'
                THEN v_contact.email
                ELSE v_contact.phone
            END
        );

    PERFORM pg_advisory_xact_lock(
        hashtextextended(
            p_channel || ':' || v_destination, 0
        )
    );

    v_allowed := p_action = 'granted';

    INSERT INTO public.communication_consents (
        contact_id,
        channel,
        destination,
        purpose,
        action,
        source,
        evidence,
        recorded_by,
        recorded_at
    )
    VALUES (
        p_contact_id,
        p_channel,
        v_destination,
        p_purpose,
        p_action,
        p_source,
        coalesce(p_evidence, '{}'::jsonb),
        auth.uid(),
        clock_timestamp()
    )
    RETURNING id INTO v_id;

    INSERT INTO public.communication_preferences (
        contact_id,
        channel,
        transactional_allowed,
        marketing_allowed,
        updated_by
    )
    VALUES (
        p_contact_id,
        p_channel,
        p_purpose = 'transactional' AND v_allowed,
        p_purpose = 'marketing' AND v_allowed,
        auth.uid()
    )
    ON CONFLICT (contact_id, channel)
    DO UPDATE SET
        transactional_allowed = CASE
            WHEN p_purpose = 'transactional'
                THEN v_allowed
            ELSE communication_preferences.transactional_allowed
        END,
        marketing_allowed = CASE
            WHEN p_purpose = 'marketing'
                THEN v_allowed
            ELSE communication_preferences.marketing_allowed
        END,
        updated_by = auth.uid();

    PERFORM private.communication_audit(
        'consent_' || p_action,
        'consent',
        v_id::text,
        p_contact_id,
        NULL,
        jsonb_build_object(
            'channel', p_channel,
            'purpose', p_purpose,
            'source', p_source
        )
    );

    RETURN v_id;
END;
$$;

CREATE FUNCTION public.communication_record_consent(
    p_contact_id uuid,
    p_channel text,
    p_purpose text,
    p_action text,
    p_source text,
    p_evidence jsonb
)
RETURNS uuid
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT private.communication_record_consent(
        p_contact_id, p_channel, p_purpose,
        p_action, p_source, p_evidence
    );
$$;

-- =========================================================
-- INTERNAL OPT-OUT AND SUPPRESSION
-- =========================================================

CREATE FUNCTION private.communication_apply_opt_out(
    p_contact_id uuid,
    p_channel text,
    p_destination text,
    p_scope text,
    p_source text,
    p_reason text
)
RETURNS uuid
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_destination text;
    v_id uuid;
BEGIN
    IF p_scope IS NULL
       OR p_scope NOT IN ('all', 'marketing')
       OR length(coalesce(btrim(p_source), '')) = 0
    THEN
        RAISE EXCEPTION 'Invalid opt-out request';
    END IF;

    v_destination :=
        private.communication_normalize_destination(
            p_channel, p_destination
        );

    PERFORM pg_advisory_xact_lock(
        hashtextextended(
            p_channel || ':' || v_destination, 0
        )
    );

    SELECT id INTO v_id
    FROM public.communication_opt_outs
    WHERE channel = p_channel
    AND destination = v_destination
    AND scope = p_scope
    AND active
    LIMIT 1;

    IF v_id IS NOT NULL THEN
        RETURN v_id;
    END IF;

    INSERT INTO public.communication_opt_outs (
        contact_id,
        channel,
        destination,
        scope,
        source,
        reason
    )
    VALUES (
        p_contact_id,
        p_channel,
        v_destination,
        p_scope,
        p_source,
        p_reason
    )
    RETURNING id INTO v_id;

    INSERT INTO public.communication_suppressions (
        channel,
        destination,
        scope,
        reason,
        source
    )
    VALUES (
        p_channel,
        v_destination,
        p_scope,
        'opt_out',
        p_source
    )
    ON CONFLICT DO NOTHING;

    UPDATE public.communication_preferences pref
    SET
        transactional_allowed = CASE
            WHEN p_scope = 'all' THEN false
            ELSE pref.transactional_allowed
        END,
        marketing_allowed = false,
        updated_by = auth.uid()
    WHERE pref.channel = p_channel
    AND (
        pref.contact_id = p_contact_id
        OR EXISTS (
            SELECT 1
            FROM public.crm_contacts c
            WHERE c.id = pref.contact_id
            AND private.communication_destination_matches(
                c.id, p_channel, v_destination
            )
        )
    );

    WITH blocked AS (
        UPDATE public.communication_queue q
        SET
            status = 'blocked',
            last_error = 'Recipient opted out',
            completed_at = now()
        FROM public.communication_records r
        WHERE r.id = q.communication_id
        AND r.channel = p_channel
        AND r.recipient_address = v_destination
        AND r.direction = 'outbound'
        AND (
            p_scope = 'all'
            OR r.purpose = 'marketing'
        )
        AND q.status IN ('pending', 'retry')
        RETURNING q.communication_id
    )
    UPDATE public.communication_records
    SET status = 'suppressed',
        error_code = 'recipient_opt_out'
    WHERE id IN (
        SELECT communication_id FROM blocked
    );

    PERFORM private.communication_audit(
        'recipient_opt_out',
        'opt_out',
        v_id::text,
        p_contact_id,
        NULL,
        jsonb_build_object(
            'channel', p_channel,
            'scope', p_scope,
            'source', p_source
        )
    );

    RETURN v_id;
END;
$$;

-- =========================================================
-- STAFF OPT-OUT RPC
-- =========================================================

CREATE FUNCTION private.communication_opt_out_contact(
    p_contact_id uuid,
    p_channel text,
    p_scope text,
    p_reason text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_contact public.crm_contacts%ROWTYPE;
BEGIN
    IF auth.uid() IS NULL
       OR NOT coalesce(
           private.communication_can_access_contact(
               p_contact_id
           ), false
       )
    THEN
        RAISE EXCEPTION 'Contact access denied'
            USING ERRCODE = '42501';
    END IF;

    SELECT *
    INTO v_contact
    FROM public.crm_contacts
    WHERE id = p_contact_id
    FOR SHARE;

    IF NOT FOUND OR NOT coalesce(
        private.communication_can_access_contact(
            p_contact_id
        ), false
    ) THEN
        RAISE EXCEPTION 'Contact unavailable';
    END IF;

    RETURN private.communication_apply_opt_out(
        p_contact_id,
        p_channel,
        CASE WHEN p_channel = 'email'
            THEN v_contact.email
            ELSE v_contact.phone
        END,
        p_scope,
        'staff_recorded',
        left(p_reason, 1000)
    );
END;
$$;

CREATE FUNCTION public.communication_opt_out_contact(
    p_contact_id uuid,
    p_channel text,
    p_scope text,
    p_reason text
)
RETURNS uuid
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT private.communication_opt_out_contact(
        p_contact_id, p_channel, p_scope, p_reason
    );
$$;

-- =========================================================
-- TEMPLATE MANAGEMENT
-- =========================================================

CREATE FUNCTION private.communication_save_template(
    p_id uuid,
    p_expected_version integer,
    p_name text,
    p_key text,
    p_channel text,
    p_purpose text,
    p_subject text,
    p_body text,
    p_variables jsonb,
    p_active boolean
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_id uuid;
BEGIN
    PERFORM private.communication_require_owner();

    IF p_name IS NULL
       OR length(btrim(p_name)) NOT BETWEEN 1 AND 150
       OR p_key IS NULL
       OR p_key !~ '^[a-z0-9_-]{1,100}$'
       OR p_channel IS NULL
       OR p_channel NOT IN ('email', 'sms')
       OR p_purpose IS NULL
       OR p_purpose NOT IN ('transactional', 'marketing')
       OR length(coalesce(btrim(p_body), '')) = 0
       OR length(p_body) > 100000
       OR p_variables IS NULL
       OR jsonb_typeof(p_variables) <> 'array'
       OR p_active IS NULL
    THEN
        RAISE EXCEPTION 'Invalid template';
    END IF;

    IF jsonb_array_length(p_variables) > 50 THEN
        RAISE EXCEPTION 'Too many template variables';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM jsonb_array_elements(p_variables) v
        WHERE jsonb_typeof(v) <> 'string'
        OR (v #>> '{}') !~ '^[a-zA-Z][a-zA-Z0-9_]{0,63}$'
    ) THEN
        RAISE EXCEPTION 'Invalid template variable';
    END IF;

    IF p_channel = 'email' AND (
        length(coalesce(btrim(p_subject), '')) = 0
        OR length(p_subject) > 500
        OR p_subject ~ '[[:cntrl:]]'
    ) THEN
        RAISE EXCEPTION 'Invalid email subject';
    END IF;

    IF p_channel = 'sms' AND length(p_body) > 1600 THEN
        RAISE EXCEPTION 'SMS template is too long';
    END IF;

    IF p_id IS NULL THEN
        INSERT INTO public.communication_templates (
            name,
            template_key,
            channel,
            purpose,
            subject,
            body,
            variables,
            active,
            created_by,
            updated_by
        )
        VALUES (
            btrim(p_name),
            p_key,
            p_channel,
            p_purpose,
            CASE WHEN p_channel = 'email'
                THEN p_subject ELSE NULL END,
            p_body,
            p_variables,
            p_active,
            auth.uid(),
            auth.uid()
        )
        RETURNING id INTO v_id;
    ELSE
        UPDATE public.communication_templates
        SET
            name = btrim(p_name),
            template_key = p_key,
            channel = p_channel,
            purpose = p_purpose,
            subject = CASE WHEN p_channel = 'email'
                THEN p_subject ELSE NULL END,
            body = p_body,
            variables = p_variables,
            active = p_active,
            version = version + 1,
            updated_by = auth.uid()
        WHERE id = p_id
        AND version = p_expected_version
        RETURNING id INTO v_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Template changed or unavailable'
                USING ERRCODE = '40001';
        END IF;
    END IF;

    PERFORM private.communication_audit(
        'template_saved',
        'template',
        v_id::text,
        NULL,
        NULL,
        jsonb_build_object(
            'channel', p_channel,
            'purpose', p_purpose,
            'active', p_active
        )
    );

    RETURN v_id;
END;
$$;

CREATE FUNCTION public.communication_save_template(
    p_id uuid,
    p_expected_version integer,
    p_name text,
    p_key text,
    p_channel text,
    p_purpose text,
    p_subject text,
    p_body text,
    p_variables jsonb,
    p_active boolean
)
RETURNS uuid
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT private.communication_save_template(
        p_id, p_expected_version, p_name, p_key,
        p_channel, p_purpose, p_subject,
        p_body, p_variables, p_active
    );
$$;

-- =========================================================
-- QUEUE A DRAFT
-- =========================================================

CREATE FUNCTION private.communication_enqueue(
    p_communication_id uuid,
    p_scheduled_at timestamptz
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_record public.communication_records%ROWTYPE;
    v_queue_id uuid;
    v_schedule timestamptz;
BEGIN
    SELECT *
    INTO v_record
    FROM public.communication_records
    WHERE id = p_communication_id;

    IF NOT FOUND
       OR auth.uid() IS NULL
       OR NOT coalesce(
           private.communication_can_access_contact(
               v_record.contact_id
           ), false
       )
    THEN
        RAISE EXCEPTION 'Communication access denied'
            USING ERRCODE = '42501';
    END IF;

    PERFORM 1
    FROM public.crm_contacts
    WHERE id = v_record.contact_id
    FOR SHARE;

    PERFORM pg_advisory_xact_lock(
        hashtextextended(
            v_record.channel || ':' ||
            v_record.recipient_address, 0
        )
    );

    SELECT *
    INTO v_record
    FROM public.communication_records
    WHERE id = p_communication_id
    FOR UPDATE;

    IF NOT coalesce(
        private.communication_can_access_contact(
            v_record.contact_id
        ), false
    ) THEN
        RAISE EXCEPTION 'Communication access denied'
            USING ERRCODE = '42501';
    END IF;

    IF NOT coalesce(private.is_owner_administrator(), false)
       AND v_record.created_by IS DISTINCT FROM auth.uid()
    THEN
        RAISE EXCEPTION 'Draft belongs to another employee'
            USING ERRCODE = '42501';
    END IF;

    IF v_record.purpose = 'marketing' THEN
        PERFORM private.communication_require_owner();
    END IF;

    SELECT id INTO v_queue_id
    FROM public.communication_queue
    WHERE communication_id = p_communication_id;

    IF FOUND THEN
        RETURN v_queue_id;
    END IF;

    IF v_record.status <> 'draft'
       OR v_record.direction <> 'outbound'
    THEN
        RAISE EXCEPTION 'Only outbound drafts can be queued';
    END IF;

    IF NOT private.communication_destination_matches(
        v_record.contact_id,
        v_record.channel,
        v_record.recipient_address
    ) THEN
        RAISE EXCEPTION 'Contact destination has changed';
    END IF;

    IF NOT coalesce(
        private.communication_consent_allowed(
            v_record.contact_id,
            v_record.channel,
            v_record.recipient_address,
            v_record.purpose
        ), false
    ) THEN
        RAISE EXCEPTION 'Recipient consent is unavailable';
    END IF;

    v_schedule := greatest(
        coalesce(p_scheduled_at, now()), now()
    );

    IF v_schedule > now() + interval '365 days' THEN
        RAISE EXCEPTION 'Scheduled date is too far in the future';
    END IF;

    INSERT INTO public.communication_queue (
        communication_id,
        scheduled_at,
        next_attempt_at
    )
    VALUES (
        p_communication_id,
        v_schedule,
        v_schedule
    )
    RETURNING id INTO v_queue_id;

    UPDATE public.communication_records
    SET status = 'queued'
    WHERE id = p_communication_id;

    PERFORM private.communication_audit(
        'communication_queued',
        'queue',
        v_queue_id::text,
        v_record.contact_id,
        p_communication_id,
        jsonb_build_object(
            'scheduled_at', v_schedule
        )
    );

    RETURN v_queue_id;
END;
$$;

CREATE FUNCTION public.communication_enqueue(
    p_communication_id uuid,
    p_scheduled_at timestamptz
)
RETURNS uuid
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT private.communication_enqueue(
        p_communication_id, p_scheduled_at
    );
$$;

-- =========================================================
-- CANCEL DRAFT OR PENDING DELIVERY
-- =========================================================

CREATE FUNCTION private.communication_cancel(
    p_communication_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_record public.communication_records%ROWTYPE;
BEGIN
    SELECT *
    INTO v_record
    FROM public.communication_records
    WHERE id = p_communication_id;

    IF NOT FOUND OR auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Communication unavailable';
    END IF;

    PERFORM 1
    FROM public.crm_contacts
    WHERE id = v_record.contact_id
    FOR SHARE;

    PERFORM pg_advisory_xact_lock(
        hashtextextended(
            v_record.channel || ':' ||
            v_record.recipient_address, 0
        )
    );

    SELECT *
    INTO v_record
    FROM public.communication_records
    WHERE id = p_communication_id
    FOR UPDATE;

    IF NOT coalesce(
        private.communication_can_access_contact(
            v_record.contact_id
        ), false
    ) THEN
        RAISE EXCEPTION 'Communication access denied'
            USING ERRCODE = '42501';
    END IF;

    IF NOT coalesce(private.is_owner_administrator(), false)
       AND v_record.created_by IS DISTINCT FROM auth.uid()
    THEN
        RAISE EXCEPTION 'Cancellation access denied'
            USING ERRCODE = '42501';
    END IF;

    IF v_record.status = 'cancelled' THEN
        RETURN;
    END IF;

    IF v_record.status NOT IN ('draft', 'queued') THEN
        RAISE EXCEPTION 'Communication cannot be cancelled';
    END IF;

    IF v_record.status = 'queued' THEN
        UPDATE public.communication_queue
        SET status = 'cancelled',
            completed_at = now()
        WHERE communication_id = p_communication_id
        AND status IN ('pending', 'retry');

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Delivery is already processing';
        END IF;
    END IF;

    UPDATE public.communication_records
    SET status = 'cancelled'
    WHERE id = p_communication_id;

    PERFORM private.communication_audit(
        'communication_cancelled',
        'communication',
        p_communication_id::text,
        v_record.contact_id,
        p_communication_id,
        '{}'::jsonb
    );
END;
$$;

CREATE FUNCTION public.communication_cancel(
    p_communication_id uuid
)
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT private.communication_cancel(
        p_communication_id
    );
$$;

-- =========================================================
-- WORKER QUEUE CLAIMING
-- =========================================================

CREATE FUNCTION private.communication_claim_next(
    p_worker text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_settings public.communication_settings%ROWTYPE;
    v_queue public.communication_queue%ROWTYPE;
    v_record public.communication_records%ROWTYPE;
    v_token uuid;
    v_attempt integer;
BEGIN
    IF length(coalesce(btrim(p_worker), '')) = 0
       OR length(p_worker) > 100
    THEN
        RAISE EXCEPTION 'Invalid worker identifier';
    END IF;

    -- Serialize claims for the global hourly limit.
    PERFORM pg_advisory_xact_lock(826105, 1);

    SELECT *
    INTO v_settings
    FROM public.communication_settings
    WHERE id = 1;

    IF NOT FOUND
       OR NOT v_settings.outbound_enabled
       OR v_settings.development_mode
    THEN
        RETURN NULL;
    END IF;

    IF (
        SELECT count(*)
        FROM public.communication_delivery_attempts
        WHERE started_at >= now() - interval '1 hour'
    ) >= v_settings.hourly_limit THEN
        RETURN NULL;
    END IF;

    SELECT q.*
    INTO v_queue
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
    AND c.enabled
    AND c.provider = r.provider
    AND (
        (r.channel = 'email' AND v_settings.email_enabled)
        OR
        (r.channel = 'sms' AND v_settings.sms_enabled)
    )
    AND (
        r.purpose = 'transactional'
        OR v_settings.marketing_enabled
    )
    ORDER BY
        q.priority DESC,
        q.next_attempt_at,
        q.created_at
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    SELECT *
    INTO v_record
    FROM public.communication_records
    WHERE id = v_queue.communication_id;

    PERFORM 1
    FROM public.crm_contacts
    WHERE id = v_record.contact_id
    FOR SHARE;

    PERFORM pg_advisory_xact_lock(
        hashtextextended(
            v_record.channel || ':' ||
            v_record.recipient_address, 0
        )
    );

    SELECT *
    INTO v_record
    FROM public.communication_records
    WHERE id = v_queue.communication_id
    FOR UPDATE;

    SELECT *
    INTO v_queue
    FROM public.communication_queue
    WHERE id = v_queue.id
    FOR UPDATE;

    IF v_queue.status NOT IN ('pending', 'retry')
       OR v_record.status <> 'queued'
       OR v_queue.next_attempt_at > now()
       OR v_queue.attempt_count >= v_queue.max_attempts
    THEN
        RETURN NULL;
    END IF;

    IF NOT private.communication_destination_matches(
        v_record.contact_id,
        v_record.channel,
        v_record.recipient_address
    ) OR NOT coalesce(
        private.communication_consent_allowed(
            v_record.contact_id,
            v_record.channel,
            v_record.recipient_address,
            v_record.purpose
        ), false
    ) THEN
        UPDATE public.communication_queue
        SET status = 'blocked',
            last_error = 'Consent or destination unavailable',
            completed_at = now()
        WHERE id = v_queue.id;

        UPDATE public.communication_records
        SET status = 'suppressed',
            error_code = 'consent_or_destination'
        WHERE id = v_record.id;

        PERFORM private.communication_audit(
            'delivery_blocked',
            'queue',
            v_queue.id::text,
            v_record.contact_id,
            v_record.id,
            '{}'::jsonb
        );

        RETURN NULL;
    END IF;

    IF NOT coalesce(
        private.communication_delivery_allowed(
            v_record.contact_id,
            v_record.channel,
            v_record.recipient_address,
            v_record.purpose
        ), false
    ) THEN
        RETURN NULL;
    END IF;

    v_token := gen_random_uuid();
    v_attempt := v_queue.attempt_count + 1;

    UPDATE public.communication_queue
    SET
        status = 'processing',
        attempt_count = v_attempt,
        locked_at = now(),
        locked_by = p_worker,
        lock_token = v_token
    WHERE id = v_queue.id;

    UPDATE public.communication_records
    SET status = 'processing'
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
        v_attempt,
        v_record.provider,
        'started'
    );

    RETURN jsonb_build_object(
        'queue_id', v_queue.id,
        'communication_id', v_record.id,
        'lock_token', v_token,
        'attempt_number', v_attempt,
        'channel', v_record.channel,
        'provider', v_record.provider,
        'purpose', v_record.purpose,
        'recipient', v_record.recipient_address,
        'subject', v_record.subject,
        'body', v_record.body,
        'idempotency_key', v_record.idempotency_key
    );
END;
$$;

-- =========================================================
-- IMMEDIATE PRE-SEND AUTHORIZATION
-- =========================================================

CREATE FUNCTION private.communication_preflight(
    p_queue_id uuid,
    p_lock_token uuid
)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.communication_queue q
        JOIN public.communication_records r
            ON r.id = q.communication_id
        JOIN public.communication_channels c
            ON c.channel = r.channel
        WHERE q.id = p_queue_id
        AND q.lock_token = p_lock_token
        AND q.status = 'processing'
        AND q.locked_at > now() - interval '5 minutes'
        AND r.status = 'processing'
        AND c.provider = r.provider
        AND private.communication_destination_matches(
            r.contact_id,
            r.channel,
            r.recipient_address
        )
        AND private.communication_delivery_allowed(
            r.contact_id,
            r.channel,
            r.recipient_address,
            r.purpose
        )
    );
$$;

-- =========================================================
-- DELIVERY ATTEMPT COMPLETION
-- =========================================================

CREATE FUNCTION private.communication_finish_attempt(
    p_queue_id uuid,
    p_lock_token uuid,
    p_result text,
    p_provider_message_id text,
    p_error_code text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_queue public.communication_queue%ROWTYPE;
    v_record public.communication_records%ROWTYPE;
    v_queue_status text;
    v_record_status text;
    v_attempt_status text;
    v_next_attempt timestamptz;
BEGIN
    IF p_result IS NULL OR p_result NOT IN (
        'accepted',
        'retry',
        'failed',
        'uncertain',
        'blocked'
    ) THEN
        RAISE EXCEPTION 'Invalid delivery result';
    END IF;

    SELECT r.*
    INTO v_record
    FROM public.communication_records r
    JOIN public.communication_queue q
        ON q.communication_id = r.id
    WHERE q.id = p_queue_id
    FOR UPDATE OF r;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Communication unavailable';
    END IF;

    SELECT *
    INTO v_queue
    FROM public.communication_queue
    WHERE id = p_queue_id
    FOR UPDATE;

    IF p_lock_token IS NULL
       OR v_queue.lock_token IS DISTINCT FROM p_lock_token
       OR v_queue.status <> 'processing'
       OR v_record.status <> 'processing'
    THEN
        RAISE EXCEPTION 'Invalid or expired delivery claim';
    END IF;

    IF p_result = 'accepted' THEN
        IF length(coalesce(
            btrim(p_provider_message_id), ''
        )) = 0 THEN
            RAISE EXCEPTION 'Provider message identifier required';
        END IF;

        v_queue_status := 'completed';
        v_record_status := 'submitted';
        v_attempt_status := 'accepted';

    ELSIF p_result = 'retry'
        AND v_queue.attempt_count < v_queue.max_attempts
    THEN
        v_queue_status := 'retry';
        v_record_status := 'queued';
        v_attempt_status := 'retry';

        v_next_attempt := now() + make_interval(
            secs => least(
                3600,
                60 * power(
                    2,
                    greatest(v_queue.attempt_count - 1, 0)
                )::integer
            )
        );

    ELSIF p_result = 'uncertain' THEN
        v_queue_status := 'uncertain';
        v_record_status := 'uncertain';
        v_attempt_status := 'uncertain';

    ELSIF p_result = 'blocked' THEN
        v_queue_status := 'blocked';
        v_record_status := 'suppressed';
        v_attempt_status := 'blocked';

    ELSE
        v_queue_status := 'failed';
        v_record_status := 'failed';
        v_attempt_status := 'failed';
    END IF;

    UPDATE public.communication_delivery_attempts
    SET
        status = v_attempt_status,
        provider_message_id = p_provider_message_id,
        error_code = left(p_error_code, 200),
        completed_at = now()
    WHERE queue_id = p_queue_id
    AND attempt_number = v_queue.attempt_count
    AND status = 'started';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Delivery attempt unavailable';
    END IF;

    UPDATE public.communication_queue
    SET
        status = v_queue_status,
        next_attempt_at = coalesce(
            v_next_attempt, next_attempt_at
        ),
        locked_at = NULL,
        locked_by = NULL,
        lock_token = NULL,
        last_error = left(p_error_code, 200),
        completed_at = CASE
            WHEN v_queue_status = 'retry' THEN NULL
            ELSE now()
        END
    WHERE id = p_queue_id;

    UPDATE public.communication_records
    SET
        status = v_record_status,
        provider_message_id = coalesce(
            p_provider_message_id,
            provider_message_id
        ),
        error_code = left(p_error_code, 200)
    WHERE id = v_record.id;

    PERFORM private.communication_audit(
        'delivery_' || v_attempt_status,
        'queue',
        p_queue_id::text,
        v_record.contact_id,
        v_record.id,
        jsonb_build_object(
            'attempt', v_queue.attempt_count
        )
    );
END;
$$;

-- =========================================================
-- EXPIRED CLAIM RECOVERY
-- Never automatically resend an ambiguous delivery.
-- =========================================================

CREATE FUNCTION private.communication_recover_expired()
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
        SELECT q.id, q.lock_token
        FROM public.communication_queue q
        WHERE q.status = 'processing'
        AND q.locked_at <= now() - interval '5 minutes'
        AND q.lock_token IS NOT NULL
        ORDER BY q.locked_at
        LIMIT 100
    LOOP
        BEGIN
            PERFORM private.communication_finish_attempt(
                v_item.id,
                v_item.lock_token,
                'uncertain',
                NULL,
                'worker_claim_expired'
            );

            v_count := v_count + 1;
        EXCEPTION
            WHEN raise_exception THEN
                -- Another worker may have completed the claim.
                NULL;
        END;
    END LOOP;

    RETURN v_count;
END;
$$;

-- =========================================================
-- SERVER-ONLY WORKER RPC WRAPPERS
-- =========================================================

CREATE FUNCTION public.communication_worker_claim(
    p_worker text
)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT private.communication_claim_next(p_worker);
$$;

CREATE FUNCTION public.communication_worker_preflight(
    p_queue_id uuid,
    p_lock_token uuid
)
RETURNS boolean
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT private.communication_preflight(
        p_queue_id, p_lock_token
    );
$$;

CREATE FUNCTION public.communication_worker_finish(
    p_queue_id uuid,
    p_lock_token uuid,
    p_result text,
    p_provider_message_id text,
    p_error_code text
)
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT private.communication_finish_attempt(
        p_queue_id,
        p_lock_token,
        p_result,
        p_provider_message_id,
        p_error_code
    );
$$;

CREATE FUNCTION public.communication_worker_recover()
RETURNS integer
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT private.communication_recover_expired();
$$;

-- =========================================================
-- FUNCTION PRIVILEGE LOCKDOWN
-- =========================================================

DO $$
DECLARE
    v_function record;
BEGIN
    FOR v_function IN
        SELECT
            n.nspname AS schema_name,
            p.proname AS function_name,
            pg_get_function_identity_arguments(
                p.oid
            ) AS arguments
        FROM pg_proc p
        JOIN pg_namespace n
            ON n.oid = p.pronamespace
        WHERE n.nspname IN ('private', 'public')
        AND p.proname IN (
            'communication_audit',
            'communication_require_owner',
            'communication_destination_matches',
            'communication_record_consent',
            'communication_apply_opt_out',
            'communication_opt_out_contact',
            'communication_save_template',
            'communication_enqueue',
            'communication_cancel',
            'communication_claim_next',
            'communication_preflight',
            'communication_finish_attempt',
            'communication_recover_expired',
            'communication_worker_claim',
            'communication_worker_preflight',
            'communication_worker_finish',
            'communication_worker_recover'
        )
    LOOP
        EXECUTE format(
            'REVOKE ALL ON FUNCTION %I.%I(%s)
             FROM PUBLIC, anon, authenticated, service_role',
            v_function.schema_name,
            v_function.function_name,
            v_function.arguments
        );

        IF v_function.function_name IN (
            'communication_record_consent',
            'communication_opt_out_contact',
            'communication_save_template',
            'communication_enqueue',
            'communication_cancel'
        ) THEN
            EXECUTE format(
                'GRANT EXECUTE ON FUNCTION %I.%I(%s)
                 TO authenticated',
                v_function.schema_name,
                v_function.function_name,
                v_function.arguments
            );

        ELSIF v_function.function_name IN (
            'communication_claim_next',
            'communication_preflight',
            'communication_finish_attempt',
            'communication_recover_expired',
            'communication_worker_claim',
            'communication_worker_preflight',
            'communication_worker_finish',
            'communication_worker_recover'
        ) THEN
            EXECUTE format(
                'GRANT EXECUTE ON FUNCTION %I.%I(%s)
                 TO service_role',
                v_function.schema_name,
                v_function.function_name,
                v_function.arguments
            );
        END IF;
    END LOOP;
END;
$$;

GRANT USAGE ON SCHEMA private TO service_role;

-- =========================================================
-- DELIVERY RATE LIMIT INDEX
-- =========================================================

CREATE INDEX communication_attempts_started_idx
ON public.communication_delivery_attempts (started_at DESC);

-- =========================================================
-- DEVELOPMENT SAFETY
-- =========================================================

UPDATE public.communication_settings
SET
    outbound_enabled = false,
    email_enabled = false,
    sms_enabled = false,
    marketing_enabled = false,
    development_mode = true
WHERE id = 1;

UPDATE public.communication_channels
SET enabled = false;

COMMIT;