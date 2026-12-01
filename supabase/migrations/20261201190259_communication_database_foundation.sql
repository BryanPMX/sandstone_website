BEGIN;

-- =========================================================
-- COMMUNICATION GLOBAL SETTINGS
-- =========================================================

CREATE TABLE public.communication_settings (
    id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    outbound_enabled boolean NOT NULL DEFAULT false,
    email_enabled boolean NOT NULL DEFAULT false,
    sms_enabled boolean NOT NULL DEFAULT false,
    marketing_enabled boolean NOT NULL DEFAULT false,
    development_mode boolean NOT NULL DEFAULT true,
    hourly_limit integer NOT NULL DEFAULT 100
        CHECK (hourly_limit BETWEEN 1 AND 10000),
    updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.communication_settings (id)
VALUES (1);

-- =========================================================
-- COMMUNICATION CHANNELS
-- =========================================================

CREATE TABLE public.communication_channels (
    channel text PRIMARY KEY CHECK (channel IN ('email', 'sms')),
    provider text NOT NULL,
    display_name text NOT NULL,
    enabled boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.communication_channels
    (channel, provider, display_name)
VALUES
    ('email', 'resend', 'Email'),
    ('sms', 'twilio', 'SMS');

-- =========================================================
-- COMMUNICATION TEMPLATES
-- =========================================================

CREATE TABLE public.communication_templates (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL CHECK (length(name) BETWEEN 1 AND 150),
    template_key text NOT NULL UNIQUE,
    channel text NOT NULL
        REFERENCES public.communication_channels(channel),
    purpose text NOT NULL DEFAULT 'transactional'
        CHECK (purpose IN ('transactional', 'marketing')),
    subject text,
    body text NOT NULL CHECK (length(body) BETWEEN 1 AND 100000),
    variables jsonb NOT NULL DEFAULT '[]'::jsonb
        CHECK (jsonb_typeof(variables) = 'array'),
    version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    active boolean NOT NULL DEFAULT false,
    created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- =========================================================
-- COMMUNICATION PREFERENCES
-- =========================================================

CREATE TABLE public.communication_preferences (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    contact_id uuid NOT NULL REFERENCES public.crm_contacts(id),
    channel text NOT NULL
        REFERENCES public.communication_channels(channel),
    transactional_allowed boolean NOT NULL DEFAULT false,
    marketing_allowed boolean NOT NULL DEFAULT false,
    updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (contact_id, channel)
);

-- =========================================================
-- CONSENT HISTORY
-- =========================================================

CREATE TABLE public.communication_consents (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    contact_id uuid NOT NULL REFERENCES public.crm_contacts(id),
    channel text NOT NULL
        REFERENCES public.communication_channels(channel),
    destination text NOT NULL,
    purpose text NOT NULL
        CHECK (purpose IN ('transactional', 'marketing')),
    action text NOT NULL
        CHECK (action IN ('granted', 'revoked')),
    source text NOT NULL,
    evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
    recorded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    recorded_at timestamptz NOT NULL DEFAULT now()
);

-- =========================================================
-- OPT-OUT HISTORY
-- =========================================================

CREATE TABLE public.communication_opt_outs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    contact_id uuid REFERENCES public.crm_contacts(id),
    channel text NOT NULL
        REFERENCES public.communication_channels(channel),
    destination text NOT NULL,
    scope text NOT NULL DEFAULT 'all'
        CHECK (scope IN ('all', 'marketing')),
    source text NOT NULL,
    reason text,
    active boolean NOT NULL DEFAULT true,
    opted_out_at timestamptz NOT NULL DEFAULT now(),
    restored_at timestamptz,
    restored_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

-- =========================================================
-- SUPPRESSION LIST
-- =========================================================

CREATE TABLE public.communication_suppressions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    channel text NOT NULL
        REFERENCES public.communication_channels(channel),
    destination text NOT NULL,
    scope text NOT NULL DEFAULT 'all'
        CHECK (scope IN ('all', 'marketing')),
    reason text NOT NULL CHECK (
        reason IN (
            'opt_out',
            'hard_bounce',
            'complaint',
            'invalid_destination',
            'manual',
            'provider_block'
        )
    ),
    source text NOT NULL,
    active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    lifted_at timestamptz,
    lifted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX communication_suppressions_active_unique
ON public.communication_suppressions (
    channel, destination, scope, reason
)
WHERE active = true;

-- =========================================================
-- COMMUNICATION RECORDS
-- =========================================================

CREATE TABLE public.communication_records (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    contact_id uuid REFERENCES public.crm_contacts(id),
    channel text NOT NULL
        REFERENCES public.communication_channels(channel),
    direction text NOT NULL
        CHECK (direction IN ('inbound', 'outbound')),
    purpose text NOT NULL DEFAULT 'transactional'
        CHECK (purpose IN ('transactional', 'marketing')),
    template_id uuid REFERENCES public.communication_templates(id),
    template_version integer,
    subject text,
    body text NOT NULL,
    sender_address text,
    recipient_address text NOT NULL,
    provider text NOT NULL,
    provider_message_id text,
    status text NOT NULL DEFAULT 'draft'
        CHECK (
            status IN (
                'draft',
                'queued',
                'processing',
                'submitted',
                'sent',
                'delivered',
                'received',
                'failed',
                'bounced',
                'complained',
                'suppressed',
                'cancelled',
                'uncertain'
            )
        ),
    idempotency_key text NOT NULL UNIQUE,
    error_code text,
    created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    sent_at timestamptz,
    delivered_at timestamptz
);

CREATE UNIQUE INDEX communication_provider_message_unique
ON public.communication_records (provider, provider_message_id)
WHERE provider_message_id IS NOT NULL;

-- =========================================================
-- DELIVERY QUEUE
-- =========================================================

CREATE TABLE public.communication_queue (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    communication_id uuid NOT NULL UNIQUE
        REFERENCES public.communication_records(id),
    status text NOT NULL DEFAULT 'pending'
        CHECK (
            status IN (
                'pending',
                'processing',
                'retry',
                'completed',
                'failed',
                'cancelled',
                'blocked',
                'uncertain'
            )
        ),
    priority integer NOT NULL DEFAULT 5
        CHECK (priority BETWEEN 1 AND 10),
    attempt_count integer NOT NULL DEFAULT 0
        CHECK (attempt_count >= 0),
    max_attempts integer NOT NULL DEFAULT 5
        CHECK (max_attempts BETWEEN 1 AND 10),
    scheduled_at timestamptz NOT NULL DEFAULT now(),
    next_attempt_at timestamptz NOT NULL DEFAULT now(),
    locked_at timestamptz,
    locked_by text,
    lock_token uuid,
    last_error text,
    completed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- =========================================================
-- DELIVERY ATTEMPTS
-- =========================================================

CREATE TABLE public.communication_delivery_attempts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    communication_id uuid NOT NULL
        REFERENCES public.communication_records(id),
    queue_id uuid NOT NULL
        REFERENCES public.communication_queue(id),
    attempt_number integer NOT NULL CHECK (attempt_number > 0),
    provider text NOT NULL,
    status text NOT NULL
        CHECK (
            status IN (
                'started',
                'accepted',
                'failed',
                'retry',
                'blocked',
                'uncertain'
            )
        ),
    provider_message_id text,
    provider_status integer,
    error_code text,
    error_message text,
    started_at timestamptz NOT NULL DEFAULT now(),
    completed_at timestamptz,
    UNIQUE (queue_id, attempt_number)
);

-- =========================================================
-- PROVIDER EVENT AND STATUS HISTORY
-- =========================================================

CREATE TABLE public.communication_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    communication_id uuid
        REFERENCES public.communication_records(id),
    provider text NOT NULL,
    provider_event_id text NOT NULL,
    provider_message_id text,
    event_type text NOT NULL,
    event_status text,
    payload jsonb NOT NULL DEFAULT '{}'::jsonb,
    occurred_at timestamptz,
    received_at timestamptz NOT NULL DEFAULT now(),
    processed_at timestamptz,
    UNIQUE (provider, provider_event_id)
);

-- =========================================================
-- COMMUNICATION AUDIT HISTORY
-- =========================================================

CREATE TABLE public.communication_audit_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    contact_id uuid REFERENCES public.crm_contacts(id),
    communication_id uuid
        REFERENCES public.communication_records(id),
    action text NOT NULL,
    entity_type text NOT NULL,
    entity_id text,
    details jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- =========================================================
-- PERFORMANCE INDEXES
-- =========================================================

CREATE INDEX communication_records_contact_idx
ON public.communication_records (contact_id, created_at DESC);

CREATE INDEX communication_records_status_idx
ON public.communication_records (status, created_at DESC);

CREATE INDEX communication_records_creator_idx
ON public.communication_records (created_by, created_at DESC);

CREATE INDEX communication_queue_pending_idx
ON public.communication_queue (
    priority DESC, next_attempt_at, created_at
)
WHERE status IN ('pending', 'retry');

CREATE INDEX communication_queue_processing_idx
ON public.communication_queue (locked_at)
WHERE status = 'processing';

CREATE INDEX communication_consents_lookup_idx
ON public.communication_consents (
    contact_id, channel, destination,
    purpose, recorded_at DESC
);

CREATE INDEX communication_opt_outs_lookup_idx
ON public.communication_opt_outs (channel, destination)
WHERE active = true;

CREATE INDEX communication_suppressions_lookup_idx
ON public.communication_suppressions (channel, destination)
WHERE active = true;

CREATE INDEX communication_events_message_idx
ON public.communication_events (
    provider, provider_message_id
);

CREATE INDEX communication_events_record_idx
ON public.communication_events (
    communication_id, received_at DESC
);

CREATE INDEX communication_attempts_record_idx
ON public.communication_delivery_attempts (
    communication_id
);

CREATE INDEX communication_audit_contact_idx
ON public.communication_audit_logs (
    contact_id, created_at DESC
);

-- =========================================================
-- UPDATED AT TRIGGERS
-- =========================================================

CREATE FUNCTION private.communication_touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION
private.communication_touch_updated_at()
FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
    target_table text;
BEGIN
    FOREACH target_table IN ARRAY ARRAY[
        'communication_settings',
        'communication_channels',
        'communication_templates',
        'communication_preferences',
        'communication_records',
        'communication_queue'
    ]
    LOOP
        EXECUTE format(
            'CREATE TRIGGER communication_touch_updated_at
             BEFORE UPDATE ON public.%I
             FOR EACH ROW EXECUTE FUNCTION
             private.communication_touch_updated_at()',
            target_table
        );
    END LOOP;
END;
$$;

-- =========================================================
-- ROLE-BASED CONTACT AUTHORIZATION
-- =========================================================

CREATE FUNCTION private.communication_can_access_contact(
    p_contact_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT auth.uid() IS NOT NULL AND (
        private.is_owner_administrator()
        OR (
            p_contact_id IS NOT NULL
            AND private.employee_session_valid()
            AND private.crm_agent_can_access_contact(p_contact_id)
            AND EXISTS (
                SELECT 1
                FROM public.crm_contacts c
                WHERE c.id = p_contact_id
                AND c.assigned_agent_id = auth.uid()
            )
        )
    );
$$;

REVOKE ALL ON FUNCTION
private.communication_can_access_contact(uuid)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
private.communication_can_access_contact(uuid)
TO authenticated;

-- =========================================================
-- DESTINATION NORMALIZATION
-- =========================================================

CREATE FUNCTION private.communication_normalize_destination(
    p_channel text,
    p_destination text
)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
    v_destination text;
BEGIN
    v_destination := btrim(coalesce(p_destination, ''));

    IF p_channel = 'email' THEN
        v_destination := lower(v_destination);

        IF length(v_destination) > 254
            OR v_destination !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
            OR v_destination ~ '[[:cntrl:]]'
        THEN
            RAISE EXCEPTION 'Invalid email destination';
        END IF;

    ELSIF p_channel = 'sms' THEN
        v_destination := regexp_replace(
            v_destination, '[[:space:]().-]', '', 'g'
        );

        IF v_destination ~ '^[0-9]{10}$' THEN
            v_destination := '+1' || v_destination;
        ELSIF v_destination ~ '^1[0-9]{10}$' THEN
            v_destination := '+' || v_destination;
        END IF;

        IF v_destination !~ '^\+[1-9][0-9]{7,14}$' THEN
            RAISE EXCEPTION 'Invalid SMS destination';
        END IF;
    ELSE
        RAISE EXCEPTION 'Unsupported communication channel';
    END IF;

    RETURN v_destination;
END;
$$;

REVOKE ALL ON FUNCTION
private.communication_normalize_destination(text, text)
FROM PUBLIC, anon, authenticated;

-- =========================================================
-- CONSENT AND SUPPRESSION GATE
-- =========================================================

CREATE FUNCTION private.communication_consent_allowed(
    p_contact_id uuid,
    p_channel text,
    p_destination text,
    p_purpose text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
DECLARE
    v_destination text;
    v_preference boolean;
    v_consent text;
BEGIN
    IF p_contact_id IS NULL
       OR p_channel IS NULL
       OR p_channel NOT IN ('email', 'sms')
       OR p_purpose IS NULL
       OR p_purpose NOT IN ('transactional', 'marketing')
    THEN
        RETURN false;
    END IF;

    v_destination :=
        private.communication_normalize_destination(
            p_channel, p_destination
        );

    IF NOT EXISTS (
        SELECT 1
        FROM public.crm_contacts
        WHERE id = p_contact_id
        AND archived_at IS NULL
    ) THEN
        RETURN false;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.communication_opt_outs o
        WHERE o.channel = p_channel
        AND o.destination = v_destination
        AND o.active
        AND (o.scope = 'all' OR o.scope = p_purpose)
    ) THEN
        RETURN false;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.communication_suppressions s
        WHERE s.channel = p_channel
        AND s.destination = v_destination
        AND s.active
        AND (s.scope = 'all' OR s.scope = p_purpose)
    ) THEN
        RETURN false;
    END IF;

    SELECT CASE
        WHEN p_purpose = 'marketing'
            THEN marketing_allowed
        ELSE transactional_allowed
    END
    INTO v_preference
    FROM public.communication_preferences
    WHERE contact_id = p_contact_id
    AND channel = p_channel;

    IF NOT coalesce(v_preference, false) THEN
        RETURN false;
    END IF;

    SELECT action
    INTO v_consent
    FROM public.communication_consents
    WHERE contact_id = p_contact_id
    AND channel = p_channel
    AND destination = v_destination
    AND purpose = p_purpose
    ORDER BY recorded_at DESC,
        CASE WHEN action = 'revoked' THEN 0 ELSE 1 END
    LIMIT 1;

    RETURN coalesce(v_consent = 'granted', false);
END;
$$;

REVOKE ALL ON FUNCTION
private.communication_consent_allowed(uuid, text, text, text)
FROM PUBLIC, anon, authenticated;

-- =========================================================
-- GLOBAL DELIVERY GATE
-- =========================================================

CREATE FUNCTION private.communication_delivery_allowed(
    p_contact_id uuid,
    p_channel text,
    p_destination text,
    p_purpose text
)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.communication_settings s
        JOIN public.communication_channels c
            ON c.channel = p_channel
        WHERE s.id = 1
        AND s.outbound_enabled
        AND NOT s.development_mode
        AND c.enabled
        AND (
            (p_channel = 'email' AND s.email_enabled)
            OR (p_channel = 'sms' AND s.sms_enabled)
        )
        AND (
            p_purpose = 'transactional'
            OR (
                p_purpose = 'marketing'
                AND s.marketing_enabled
            )
        )
    )
    AND private.communication_consent_allowed(
        p_contact_id,
        p_channel,
        p_destination,
        p_purpose
    );
$$;

REVOKE ALL ON FUNCTION
private.communication_delivery_allowed(uuid, text, text, text)
FROM PUBLIC, anon, authenticated;

-- =========================================================
-- SECURE DRAFT CREATION
-- =========================================================

CREATE FUNCTION private.communication_create_draft(
    p_contact_id uuid,
    p_channel text,
    p_purpose text,
    p_subject text,
    p_body text,
    p_request_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_contact public.crm_contacts%ROWTYPE;
    v_destination text;
    v_provider text;
    v_id uuid;
    v_key text;
BEGIN
    IF auth.uid() IS NULL
        OR p_contact_id IS NULL
        OR NOT private.communication_can_access_contact(p_contact_id)
    THEN
        RAISE EXCEPTION 'Communication access denied'
            USING ERRCODE = '42501';
    END IF;

    IF p_request_id IS NULL
        OR p_channel IS NULL
        OR p_channel NOT IN ('email', 'sms')
        OR p_purpose IS NULL
        OR p_purpose NOT IN ('transactional', 'marketing')
    THEN
        RAISE EXCEPTION 'Invalid communication request';
    END IF;

    IF p_purpose = 'marketing'
        AND NOT private.is_owner_administrator()
    THEN
        RAISE EXCEPTION 'Marketing communication requires owner access'
            USING ERRCODE = '42501';
    END IF;

    IF length(coalesce(btrim(p_body), '')) = 0
        OR length(p_body) > 100000
    THEN
        RAISE EXCEPTION 'Invalid communication body';
    END IF;

    IF p_channel = 'email' AND (
        length(coalesce(btrim(p_subject), '')) = 0
        OR length(p_subject) > 500
        OR p_subject ~ '[[:cntrl:]]'
    ) THEN
        RAISE EXCEPTION 'Invalid email subject';
    END IF;

    IF p_channel = 'sms' AND length(p_body) > 1600 THEN
        RAISE EXCEPTION 'SMS body is too long';
    END IF;

    SELECT *
    INTO v_contact
    FROM public.crm_contacts
    WHERE id = p_contact_id
    AND archived_at IS NULL
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Contact is unavailable';
    END IF;

    IF NOT private.communication_can_access_contact(p_contact_id)
    THEN
        RAISE EXCEPTION 'Communication access denied'
            USING ERRCODE = '42501';
    END IF;

    v_destination :=
        private.communication_normalize_destination(
            p_channel,
            CASE
                WHEN p_channel = 'email' THEN v_contact.email
                ELSE v_contact.phone
            END
        );

    SELECT provider
    INTO v_provider
    FROM public.communication_channels
    WHERE channel = p_channel;

    v_key := 'draft:' || auth.uid()::text
        || ':' || p_request_id::text;

    INSERT INTO public.communication_records (
        contact_id,
        channel,
        direction,
        purpose,
        subject,
        body,
        recipient_address,
        provider,
        status,
        idempotency_key,
        created_by
    )
    VALUES (
        p_contact_id,
        p_channel,
        'outbound',
        p_purpose,
        CASE WHEN p_channel = 'email' THEN p_subject ELSE NULL END,
        p_body,
        v_destination,
        v_provider,
        'draft',
        v_key,
        auth.uid()
    )
    ON CONFLICT (idempotency_key) DO NOTHING
    RETURNING id INTO v_id;

    IF v_id IS NULL THEN
        SELECT id
        INTO v_id
        FROM public.communication_records
        WHERE idempotency_key = v_key
        AND contact_id = p_contact_id
        AND channel = p_channel
        AND purpose = p_purpose
        AND body = p_body
        AND subject IS NOT DISTINCT FROM
            CASE WHEN p_channel = 'email'
                THEN p_subject ELSE NULL END
        AND recipient_address = v_destination;

        IF v_id IS NULL THEN
            RAISE EXCEPTION 'Request identifier already used';
        END IF;

        RETURN v_id;
    END IF;

    INSERT INTO public.communication_audit_logs (
        actor_id,
        contact_id,
        communication_id,
        action,
        entity_type,
        entity_id
    )
    VALUES (
        auth.uid(),
        p_contact_id,
        v_id,
        'draft_created',
        'communication',
        v_id::text
    );

    RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION
private.communication_create_draft(uuid, text, text, text, text, uuid)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
private.communication_create_draft(uuid, text, text, text, text, uuid)
TO authenticated;

CREATE FUNCTION public.communication_create_draft(
    p_contact_id uuid,
    p_channel text,
    p_purpose text,
    p_subject text,
    p_body text,
    p_request_id uuid
)
RETURNS uuid
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT private.communication_create_draft(
        p_contact_id,
        p_channel,
        p_purpose,
        p_subject,
        p_body,
        p_request_id
    );
$$;

REVOKE ALL ON FUNCTION
public.communication_create_draft(uuid, text, text, text, text, uuid)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.communication_create_draft(uuid, text, text, text, text, uuid)
TO authenticated;

-- =========================================================
-- ROW LEVEL SECURITY AND EXPLICIT PRIVILEGES
-- =========================================================

DO $$
DECLARE
    target_table text;
BEGIN
    FOREACH target_table IN ARRAY ARRAY[
        'communication_settings',
        'communication_channels',
        'communication_templates',
        'communication_preferences',
        'communication_consents',
        'communication_opt_outs',
        'communication_suppressions',
        'communication_records',
        'communication_queue',
        'communication_delivery_attempts',
        'communication_events',
        'communication_audit_logs'
    ]
    LOOP
        EXECUTE format(
            'ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',
            target_table
        );

        EXECUTE format(
            'REVOKE ALL ON TABLE public.%I
             FROM PUBLIC, anon, authenticated, service_role',
            target_table
        );

        EXECUTE format(
            'GRANT SELECT ON TABLE public.%I TO authenticated',
            target_table
        );

        EXECUTE format(
            'CREATE POLICY communication_owner_read
             ON public.%I
             FOR SELECT TO authenticated
             USING (
                 (SELECT private.is_owner_administrator())
             )',
            target_table
        );
    END LOOP;
END;
$$;

-- Assigned agents can read contact communication records.

CREATE POLICY communication_agent_read
ON public.communication_records
FOR SELECT TO authenticated
USING (
    contact_id IS NOT NULL
    AND private.communication_can_access_contact(contact_id)
);

CREATE POLICY communication_agent_preferences_read
ON public.communication_preferences
FOR SELECT TO authenticated
USING (
    private.communication_can_access_contact(contact_id)
);

CREATE POLICY communication_agent_templates_read
ON public.communication_templates
FOR SELECT TO authenticated
USING (
    active
    AND purpose = 'transactional'
    AND (SELECT public.agent_session_authorized())
);

CREATE POLICY communication_agent_channels_read
ON public.communication_channels
FOR SELECT TO authenticated
USING (
    (SELECT public.agent_session_authorized())
);

-- Raw provider events and consent evidence remain internal.
-- Queue internals and suppression records remain owner-only.
-- No authenticated direct writes are granted.

REVOKE SELECT ON public.communication_events
FROM authenticated;

REVOKE SELECT ON public.communication_consents
FROM authenticated;

GRANT SELECT (
    id,
    contact_id,
    channel,
    destination,
    purpose,
    action,
    source,
    recorded_by,
    recorded_at
)
ON public.communication_consents
TO authenticated;

COMMIT;