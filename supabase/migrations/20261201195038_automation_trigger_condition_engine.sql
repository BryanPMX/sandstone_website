BEGIN;

CREATE OR REPLACE FUNCTION private.automation_conditions_valid(
    p_configuration jsonb
)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $function$
DECLARE
    v_condition jsonb;
    v_field text;
    v_operator text;
BEGIN
    IF p_configuration IS NULL
       OR jsonb_typeof(p_configuration) <> 'object'
    THEN
        RETURN false;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM jsonb_object_keys(p_configuration) AS k(key)
        WHERE k.key NOT IN ('match', 'conditions')
    ) THEN
        RETURN false;
    END IF;

    IF coalesce(p_configuration->>'match', '')
       NOT IN ('all', 'any')
    THEN
        RETURN false;
    END IF;

    IF jsonb_typeof(p_configuration->'conditions')
       IS DISTINCT FROM 'array'
    THEN
        RETURN false;
    END IF;

    IF jsonb_array_length(p_configuration->'conditions')
       NOT BETWEEN 1 AND 20
    THEN
        RETURN false;
    END IF;

    FOR v_condition IN
        SELECT value
        FROM jsonb_array_elements(
            p_configuration->'conditions'
        )
    LOOP
        IF jsonb_typeof(v_condition) <> 'object' THEN
            RETURN false;
        END IF;

        IF EXISTS (
            SELECT 1
            FROM jsonb_object_keys(v_condition) AS k(key)
            WHERE k.key NOT IN ('field', 'operator', 'value')
        ) THEN
            RETURN false;
        END IF;

        v_field := coalesce(v_condition->>'field', '');
        v_operator := coalesce(v_condition->>'operator', '');

        IF v_field IN (
            'contact.status',
            'contact.contact_type',
            'contact.source',
            'event.status',
            'event.previous_status'
        ) THEN
            IF v_operator NOT IN ('equals', 'not_equals')
               OR jsonb_typeof(v_condition->'value')
                  IS DISTINCT FROM 'string'
               OR char_length(v_condition->>'value')
                  NOT BETWEEN 1 AND 150
            THEN
                RETURN false;
            END IF;

        ELSIF v_field IN (
            'contact.assigned_agent',
            'contact.email',
            'contact.phone'
        ) THEN
            IF v_operator NOT IN ('exists', 'missing')
               OR v_condition ? 'value'
            THEN
                RETURN false;
            END IF;

        ELSIF v_field = 'event.changed_fields' THEN
            IF v_operator <> 'contains'
               OR jsonb_typeof(v_condition->'value')
                  IS DISTINCT FROM 'string'
               OR coalesce(v_condition->>'value', '') NOT IN (
                   'status',
                   'contact_type',
                   'assigned_agent_id',
                   'source',
                   'email',
                   'phone',
                   'name',
                   'company',
                   'archived_at',
                   'client_user_id'
               )
            THEN
                RETURN false;
            END IF;

        ELSE
            RETURN false;
        END IF;
    END LOOP;

    RETURN true;
END;
$function$;


CREATE OR REPLACE FUNCTION private.automation_evaluate_conditions(
    p_configuration jsonb,
    p_context jsonb
)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $function$
DECLARE
    v_condition jsonb;
    v_field text;
    v_operator text;
    v_actual jsonb;
    v_expected jsonb;
    v_result boolean;
    v_match text;
BEGIN
    IF NOT private.automation_conditions_valid(
        p_configuration
    ) THEN
        RETURN false;
    END IF;

    IF jsonb_typeof(p_context)
       IS DISTINCT FROM 'object'
    THEN
        RETURN false;
    END IF;

    v_match := p_configuration->>'match';

    FOR v_condition IN
        SELECT value
        FROM jsonb_array_elements(
            p_configuration->'conditions'
        )
    LOOP
        v_field := v_condition->>'field';
        v_operator := v_condition->>'operator';

        v_actual := p_context->v_field;
        v_expected := v_condition->'value';

        v_result := false;

        IF v_operator = 'equals' THEN
            v_result := coalesce(
                jsonb_typeof(v_actual) = 'string'
                AND v_actual = v_expected,
                false
            );

        ELSIF v_operator = 'not_equals' THEN
            v_result := coalesce(
                jsonb_typeof(v_actual) = 'string'
                AND v_actual <> v_expected,
                false
            );

        ELSIF v_operator = 'exists' THEN
            v_result := coalesce(
                v_actual = 'true'::jsonb,
                false
            );

        ELSIF v_operator = 'missing' THEN
            v_result := coalesce(
                v_actual = 'false'::jsonb,
                false
            );

        ELSIF v_operator = 'contains' THEN
            v_result := coalesce(
                jsonb_typeof(v_actual) = 'array'
                AND v_actual ? (v_condition->>'value'),
                false
            );
        END IF;

        IF v_match = 'all' AND NOT v_result THEN
            RETURN false;
        END IF;

        IF v_match = 'any' AND v_result THEN
            RETURN true;
        END IF;
    END LOOP;

    RETURN v_match = 'all';
END;
$function$;


CREATE OR REPLACE FUNCTION private.automation_build_condition_context(
    p_contact_id uuid,
    p_event_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $function$
DECLARE
    v_context jsonb;
    v_payload jsonb;
BEGIN
    SELECT jsonb_build_object(
        'contact.status', c.status,
        'contact.contact_type', c.contact_type,
        'contact.source', c.source,
        'contact.assigned_agent',
            c.assigned_agent_id IS NOT NULL,
        'contact.email',
            nullif(btrim(c.email), '') IS NOT NULL,
        'contact.phone',
            nullif(btrim(c.phone), '') IS NOT NULL
    )
    INTO v_context
    FROM public.crm_contacts c
    WHERE c.id = p_contact_id
      AND c.archived_at IS NULL
      AND c.status <> 'archived';

    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    IF p_event_id IS NOT NULL THEN
        SELECT e.payload
        INTO v_payload
        FROM public.automation_events e
        WHERE e.id = p_event_id
          AND e.contact_id = p_contact_id;

        IF NOT FOUND THEN
            RETURN NULL;
        END IF;

        v_context := v_context || jsonb_build_object(
            'event.status', v_payload->'status',
            'event.previous_status',
                v_payload->'previous_status',
            'event.changed_fields',
                v_payload->'changed_fields'
        );
    END IF;

    RETURN v_context;
END;
$function$;


CREATE OR REPLACE FUNCTION private.automation_trigger_matches(
    p_trigger_type text,
    p_configuration jsonb,
    p_event_type text,
    p_context jsonb
)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $function$
BEGIN
    IF p_trigger_type IS NULL
       OR p_event_type IS NULL
       OR p_trigger_type <> p_event_type
       OR p_context IS NULL
       OR jsonb_typeof(p_context) <> 'object'
    THEN
        RETURN false;
    END IF;

    IF p_trigger_type NOT IN (
        'manual',
        'contact_created',
        'contact_updated',
        'lead_created',
        'lead_status_changed',
        'transaction_status_changed'
    ) THEN
        RETURN false;
    END IF;

    IF p_configuration = '{}'::jsonb THEN
        RETURN true;
    END IF;

    RETURN private.automation_evaluate_conditions(
        p_configuration,
        p_context
    );
END;
$function$;


CREATE OR REPLACE FUNCTION private.automation_validate_configuration(
    p_version_id uuid
)
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
    v_step record;
    v_trigger record;
BEGIN
    FOR v_step IN
        SELECT step_type, configuration
        FROM public.automation_steps
        WHERE version_id = p_version_id
    LOOP
        IF v_step.step_type IN ('start', 'end') THEN
            IF v_step.configuration <> '{}'::jsonb THEN
                RAISE EXCEPTION
                    'Start and end steps require empty configuration';
            END IF;

        ELSIF v_step.step_type = 'condition' THEN
            IF NOT private.automation_conditions_valid(
                v_step.configuration
            ) THEN
                RAISE EXCEPTION
                    'Invalid condition configuration';
            END IF;

        ELSE
            RAISE EXCEPTION
                'Action step execution is not yet supported';
        END IF;
    END LOOP;

    FOR v_trigger IN
        SELECT trigger_type, configuration
        FROM public.automation_triggers
        WHERE version_id = p_version_id
    LOOP
        IF v_trigger.trigger_type NOT IN (
            'manual',
            'contact_created',
            'contact_updated',
            'lead_created',
            'lead_status_changed',
            'transaction_status_changed'
        ) THEN
            RAISE EXCEPTION
                'Trigger type is not yet supported';
        END IF;

        IF v_trigger.configuration <> '{}'::jsonb
           AND NOT private.automation_conditions_valid(
               v_trigger.configuration
           )
        THEN
            RAISE EXCEPTION
                'Invalid trigger conditions';
        END IF;
    END LOOP;
END;
$function$;


REVOKE ALL ON FUNCTION
    private.automation_conditions_valid(jsonb),
    private.automation_evaluate_conditions(jsonb, jsonb),
    private.automation_build_condition_context(uuid, uuid),
    private.automation_trigger_matches(text, jsonb, text, jsonb),
    private.automation_validate_configuration(uuid)
FROM PUBLIC, anon, authenticated, service_role;


UPDATE public.automation_settings
SET execution_enabled = false,
    marketing_enabled = false,
    development_mode = true
WHERE id = 1;

COMMIT;