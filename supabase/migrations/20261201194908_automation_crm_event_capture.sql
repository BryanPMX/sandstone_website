BEGIN;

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


CREATE OR REPLACE FUNCTION private.automation_capture_transaction_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
    IF OLD.status IS NOT DISTINCT FROM NEW.status THEN
        RETURN NEW;
    END IF;

    -- Transaction events deliberately exclude financial data.
    -- Contact resolution will be handled by the enrollment engine.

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
        'crm:transaction_status_changed:' || gen_random_uuid()::text,
        'transaction_status_changed',
        NULL,
        'transaction',
        NEW.id,
        jsonb_build_object(
            'schema_version', 1,
            'opportunity_id', NEW.opportunity_id,
            'transaction_type', NEW.transaction_type,
            'status', NEW.status,
            'previous_status', OLD.status
        ),
        'pending',
        clock_timestamp()
    );

    RETURN NEW;
END;
$function$;


REVOKE ALL ON FUNCTION
    private.automation_capture_contact_event()
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    private.automation_capture_lead_event()
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    private.automation_capture_transaction_event()
FROM PUBLIC, anon, authenticated, service_role;


CREATE TRIGGER automation_crm_contact_event
AFTER INSERT OR UPDATE
ON public.crm_contacts
FOR EACH ROW
EXECUTE FUNCTION private.automation_capture_contact_event();

CREATE TRIGGER automation_crm_lead_event
AFTER INSERT OR UPDATE
ON public.crm_leads
FOR EACH ROW
EXECUTE FUNCTION private.automation_capture_lead_event();

CREATE TRIGGER automation_crm_transaction_event
AFTER UPDATE
ON public.crm_transactions
FOR EACH ROW
EXECUTE FUNCTION private.automation_capture_transaction_event();


CREATE INDEX automation_events_pending_chronological_idx
ON public.automation_events (
    occurred_at,
    id
)
WHERE status = 'pending';


CREATE INDEX automation_events_source_entity_idx
ON public.automation_events (
    source_entity_type,
    source_entity_id,
    occurred_at DESC
);


-- Maintain the development safety baseline.

UPDATE public.automation_settings
SET execution_enabled = false,
    marketing_enabled = false,
    development_mode = true
WHERE id = 1;

COMMIT;