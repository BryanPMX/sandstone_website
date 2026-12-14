BEGIN;

CREATE TABLE private.website_lead_submissions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    request_key text NOT NULL UNIQUE
        CHECK (length(request_key) BETWEEN 1 AND 128),

    form_type text NOT NULL
        CHECK (form_type IN (
            'contact',
            'sell',
            'rent',
            'join',
            'giveaway',
            'pcs',
            'listing_inquiry'
        )),

    payload jsonb NOT NULL
        CHECK (
            jsonb_typeof(payload) = 'object'
            AND octet_length(payload::text) <= 50000
        ),

    transactional_sms_consent boolean NOT NULL DEFAULT false,
    marketing_sms_consent boolean NOT NULL DEFAULT false,

    contact_id uuid REFERENCES public.crm_contacts(id),
    lead_id uuid REFERENCES public.crm_leads(id),

    created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE private.website_lead_submissions
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE private.website_lead_submissions
FROM PUBLIC, anon, authenticated, service_role;

CREATE INDEX website_lead_submissions_created_idx
ON private.website_lead_submissions (created_at DESC);

CREATE INDEX website_lead_submissions_contact_idx
ON private.website_lead_submissions (contact_id);

CREATE INDEX website_lead_submissions_lead_idx
ON private.website_lead_submissions (lead_id);

CREATE FUNCTION private.submit_website_lead(
    p_request_key text,
    p_form_type text,
    p_payload jsonb,
    p_transactional_sms boolean,
    p_marketing_sms boolean
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_submission_id uuid;
    v_contact_id uuid;
    v_lead_id uuid;
    v_title text;
    v_interest text;
    v_contact_type text;
    v_notes text;
    v_existing private.website_lead_submissions%ROWTYPE;
BEGIN
    IF current_setting('role', true)
        IS DISTINCT FROM 'service_role'
    THEN
        RAISE EXCEPTION 'Website intake access denied'
            USING ERRCODE = '42501';
    END IF;

    IF p_request_key IS NULL
        OR length(p_request_key) NOT BETWEEN 1 AND 128
        OR p_form_type IS NULL
        OR p_form_type NOT IN (
            'contact', 'sell', 'rent', 'join',
            'giveaway', 'pcs', 'listing_inquiry'
        )
        OR p_payload IS NULL
        OR jsonb_typeof(p_payload) <> 'object'
        OR octet_length(p_payload::text) > 50000
        OR p_transactional_sms IS NULL
        OR p_marketing_sms IS NULL
    THEN
        RAISE EXCEPTION 'Invalid website submission';
    END IF;

    IF length(btrim(coalesce(
        p_payload->>'firstName', ''
    ))) NOT BETWEEN 1 AND 100
    OR length(btrim(coalesce(
        p_payload->>'lastName', ''
    ))) NOT BETWEEN 1 AND 140
    OR length(coalesce(
        p_payload->>'email', ''
    )) NOT BETWEEN 3 AND 254
    OR coalesce(p_payload->>'email', '')
        !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    OR length(coalesce(
        p_payload->>'phone', ''
    )) > 30
    THEN
        RAISE EXCEPTION 'Invalid contact information';
    END IF;

    PERFORM pg_advisory_xact_lock(
        hashtextextended(
            'website-lead:' || p_request_key, 0
        )
    );

    SELECT *
    INTO v_existing
    FROM private.website_lead_submissions
    WHERE request_key = p_request_key;

    IF FOUND THEN
        IF v_existing.payload IS DISTINCT FROM p_payload
            OR v_existing.form_type IS DISTINCT FROM p_form_type
            OR v_existing.transactional_sms_consent
                IS DISTINCT FROM p_transactional_sms
            OR v_existing.marketing_sms_consent
                IS DISTINCT FROM p_marketing_sms
        THEN
            RAISE EXCEPTION 'Request identifier already used';
        END IF;

        RETURN v_existing.id;
    END IF;

    v_title := CASE p_form_type
        WHEN 'sell' THEN 'Seller Inquiry'
        WHEN 'rent' THEN 'Rental Inquiry'
        WHEN 'join' THEN 'Agent Recruitment'
        WHEN 'giveaway' THEN 'Giveaway Entry'
        WHEN 'pcs' THEN 'Military Relocation Inquiry'
        WHEN 'listing_inquiry' THEN 'Property Inquiry'
        ELSE 'General Website Inquiry'
    END;

    v_interest := CASE p_form_type
        WHEN 'sell' THEN 'selling'
        WHEN 'listing_inquiry' THEN 'buying'
        ELSE 'unknown'
    END;

    v_contact_type := CASE p_form_type
        WHEN 'sell' THEN 'seller'
        WHEN 'listing_inquiry' THEN 'buyer'
        ELSE 'prospect'
    END;

    v_notes := left(
        concat_ws(
            E'\n',
            'Website form: ' || p_form_type,
            CASE WHEN nullif(
                p_payload->>'address', ''
            ) IS NOT NULL
                THEN 'Address: ' || (p_payload->>'address')
            END,
            CASE WHEN nullif(
                p_payload->>'listingTitle', ''
            ) IS NOT NULL
                THEN 'Listing: ' || (p_payload->>'listingTitle')
            END,
            CASE WHEN nullif(
                p_payload->>'mappingReference', ''
            ) IS NOT NULL
                THEN 'Reference: ' || (p_payload->>'mappingReference')
            END,
            nullif(p_payload->>'message', '')
        ),
        20000
    );

    INSERT INTO private.website_lead_submissions (
        request_key,
        form_type,
        payload,
        transactional_sms_consent,
        marketing_sms_consent
    )
    VALUES (
        p_request_key,
        p_form_type,
        p_payload,
        p_transactional_sms,
        p_marketing_sms
    )
    RETURNING id INTO v_submission_id;

    INSERT INTO public.crm_contacts (
        first_name,
        last_name,
        email,
        phone,
        contact_type,
        status,
        source
    )
    VALUES (
        btrim(p_payload->>'firstName'),
        left(btrim(p_payload->>'lastName'), 100),
        lower(btrim(p_payload->>'email')),
        nullif(btrim(p_payload->>'phone'), ''),
        v_contact_type,
        'active',
        'website'
    )
    RETURNING id INTO v_contact_id;

    INSERT INTO public.crm_leads (
        contact_id,
        title,
        source,
        interest,
        status,
        priority,
        notes
    )
    VALUES (
        v_contact_id,
        v_title,
        'website:' || p_form_type,
        v_interest,
        'new',
        'normal',
        v_notes
    )
    RETURNING id INTO v_lead_id;

    INSERT INTO public.crm_activities (
        contact_id,
        lead_id,
        activity_type,
        title,
        description
    )
    VALUES (
        v_contact_id,
        v_lead_id,
        'system',
        'Website form received',
        v_notes
    );

    UPDATE private.website_lead_submissions
    SET contact_id = v_contact_id,
        lead_id = v_lead_id
    WHERE id = v_submission_id;

    RETURN v_submission_id;
END;
$$;

REVOKE ALL ON FUNCTION
private.submit_website_lead(text, text, jsonb, boolean, boolean)
FROM PUBLIC, anon, authenticated, service_role;

GRANT USAGE ON SCHEMA private TO service_role;

GRANT EXECUTE ON FUNCTION
private.submit_website_lead(text, text, jsonb, boolean, boolean)
TO service_role;

CREATE FUNCTION public.submit_website_lead(
    p_request_key text,
    p_form_type text,
    p_payload jsonb,
    p_transactional_sms boolean,
    p_marketing_sms boolean
)
RETURNS uuid
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT private.submit_website_lead(
        p_request_key,
        p_form_type,
        p_payload,
        p_transactional_sms,
        p_marketing_sms
    );
$$;

REVOKE ALL ON FUNCTION
public.submit_website_lead(text, text, jsonb, boolean, boolean)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
public.submit_website_lead(text, text, jsonb, boolean, boolean)
TO service_role;


-- Native website intake isolation

CREATE OR REPLACE FUNCTION private.automation_capture_contact_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_event_type text;
    v_changed_fields text[] := ARRAY[]::text[];
    v_payload jsonb;
BEGIN
    IF TG_OP = 'INSERT'
       AND NEW.source = 'website'
       AND current_setting('role', true) = 'service_role'
    THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        v_event_type := 'contact_created';
    ELSE
        IF OLD.status IS DISTINCT FROM NEW.status THEN
            v_changed_fields := array_append(v_changed_fields, 'status');
        END IF;

        IF OLD.contact_type IS DISTINCT FROM NEW.contact_type THEN
            v_changed_fields := array_append(v_changed_fields, 'contact_type');
        END IF;

        IF OLD.assigned_agent_id IS DISTINCT FROM NEW.assigned_agent_id THEN
            v_changed_fields := array_append(v_changed_fields, 'assigned_agent_id');
        END IF;

        IF OLD.source IS DISTINCT FROM NEW.source THEN
            v_changed_fields := array_append(v_changed_fields, 'source');
        END IF;

        IF OLD.email IS DISTINCT FROM NEW.email THEN
            v_changed_fields := array_append(v_changed_fields, 'email');
        END IF;

        IF OLD.phone IS DISTINCT FROM NEW.phone THEN
            v_changed_fields := array_append(v_changed_fields, 'phone');
        END IF;

        IF OLD.first_name IS DISTINCT FROM NEW.first_name
           OR OLD.last_name IS DISTINCT FROM NEW.last_name THEN
            v_changed_fields := array_append(v_changed_fields, 'name');
        END IF;

        IF OLD.company IS DISTINCT FROM NEW.company THEN
            v_changed_fields := array_append(v_changed_fields, 'company');
        END IF;

        IF OLD.archived_at IS DISTINCT FROM NEW.archived_at THEN
            v_changed_fields := array_append(v_changed_fields, 'archived_at');
        END IF;

        IF OLD.client_user_id IS DISTINCT FROM NEW.client_user_id THEN
            v_changed_fields := array_append(v_changed_fields, 'client_user_id');
        END IF;

        IF cardinality(v_changed_fields) = 0 THEN
            RETURN NEW;
        END IF;

        v_event_type := 'contact_updated';
    END IF;

    v_payload := jsonb_build_object(
        'schema_version', 1,
        'status', NEW.status,
        'contact_type', NEW.contact_type,
        'assigned_agent_id', NEW.assigned_agent_id,
        'archived', NEW.archived_at IS NOT NULL,
        'changed_fields', to_jsonb(v_changed_fields)
    );

    IF TG_OP = 'UPDATE' THEN
        v_payload := v_payload || jsonb_build_object(
            'previous_status', OLD.status,
            'previous_contact_type', OLD.contact_type
        );
    END IF;

    INSERT INTO public.automation_events (
        event_key,
        event_type,
        contact_id,
        source_entity_type,
        source_entity_id,
        payload,
        status,
        occurred_at
    )
    VALUES (
        'crm:' || v_event_type || ':' || gen_random_uuid()::text,
        v_event_type,
        NEW.id,
        'contact',
        NEW.id,
        v_payload,
        'pending',
        clock_timestamp()
    );

    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.automation_capture_lead_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_event_type text;
    v_payload jsonb;
BEGIN
    IF TG_OP = 'INSERT'
       AND NEW.source LIKE 'website:%'
       AND current_setting('role', true) = 'service_role'
    THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        v_event_type := 'lead_created';
    ELSE
        IF OLD.status IS NOT DISTINCT FROM NEW.status THEN
            RETURN NEW;
        END IF;

        v_event_type := 'lead_status_changed';
    END IF;

    v_payload := jsonb_build_object(
        'schema_version', 1,
        'status', NEW.status,
        'priority', NEW.priority
    );

    IF TG_OP = 'UPDATE' THEN
        v_payload := v_payload || jsonb_build_object(
            'previous_status', OLD.status
        );
    END IF;

    INSERT INTO public.automation_events (
        event_key,
        event_type,
        contact_id,
        source_entity_type,
        source_entity_id,
        payload,
        status,
        occurred_at
    )
    VALUES (
        'crm:' || v_event_type || ':' || gen_random_uuid()::text,
        v_event_type,
        NEW.contact_id,
        'lead',
        NEW.id,
        v_payload,
        'pending',
        clock_timestamp()
    );

    RETURN NEW;
END;
$function$;

COMMIT;
