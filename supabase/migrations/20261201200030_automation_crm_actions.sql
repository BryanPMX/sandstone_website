BEGIN;

CREATE TABLE private.automation_crm_action_receipts (
    job_id uuid PRIMARY KEY
        REFERENCES public.automation_jobs(id),
    action_type text NOT NULL
        CHECK (action_type IN ('create_task', 'update_contact')),
    entity_id uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE private.automation_crm_action_receipts
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON private.automation_crm_action_receipts
FROM PUBLIC, anon, authenticated, service_role;


CREATE OR REPLACE FUNCTION private.automation_task_valid(
    p_configuration jsonb
)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $function$
DECLARE
    v_due numeric;
BEGIN
    IF jsonb_typeof(p_configuration)
       IS DISTINCT FROM 'object'
    THEN
        RETURN false;
    END IF;

    IF (
        p_configuration -
        ARRAY['title','description','priority','due_in_hours']
    ) <> '{}'::jsonb
    THEN
        RETURN false;
    END IF;

    IF jsonb_typeof(p_configuration->'title')
       IS DISTINCT FROM 'string'
       OR length(btrim(p_configuration->>'title'))
          NOT BETWEEN 1 AND 200
    THEN
        RETURN false;
    END IF;

    IF p_configuration ? 'description' AND (
        jsonb_typeof(p_configuration->'description')
            IS DISTINCT FROM 'string'
        OR length(p_configuration->>'description') > 5000
    ) THEN
        RETURN false;
    END IF;

    IF p_configuration ? 'priority' AND (
        jsonb_typeof(p_configuration->'priority')
            IS DISTINCT FROM 'string'
        OR p_configuration->>'priority'
            NOT IN ('low','normal','high','urgent')
    ) THEN
        RETURN false;
    END IF;

    IF p_configuration ? 'due_in_hours' THEN
        IF jsonb_typeof(p_configuration->'due_in_hours')
           IS DISTINCT FROM 'number'
        THEN
            RETURN false;
        END IF;

        v_due :=
            (p_configuration->>'due_in_hours')::numeric;

        IF v_due <> trunc(v_due)
           OR v_due NOT BETWEEN 1 AND 8760
        THEN
            RETURN false;
        END IF;
    END IF;

    RETURN true;
END;
$function$;


CREATE OR REPLACE FUNCTION private.automation_contact_update_valid(
    p_configuration jsonb
)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $function$
BEGIN
    IF jsonb_typeof(p_configuration)
       IS DISTINCT FROM 'object'
    THEN
        RETURN false;
    END IF;

    IF p_configuration = '{}'::jsonb
       OR (
           p_configuration -
           ARRAY['status','contact_type']
       ) <> '{}'::jsonb
    THEN
        RETURN false;
    END IF;

    IF p_configuration ? 'status' AND (
        jsonb_typeof(p_configuration->'status')
            IS DISTINCT FROM 'string'
        OR p_configuration->>'status'
            NOT IN ('active','inactive')
    ) THEN
        RETURN false;
    END IF;

    IF p_configuration ? 'contact_type' AND (
        jsonb_typeof(p_configuration->'contact_type')
            IS DISTINCT FROM 'string'
        OR p_configuration->>'contact_type' NOT IN (
            'prospect',
            'buyer',
            'seller',
            'buyer_seller',
            'past_client',
            'other'
        )
    ) THEN
        RETURN false;
    END IF;

    RETURN true;
END;
$function$;


CREATE OR REPLACE FUNCTION private.automation_apply_crm_action(
    p_job_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
    v_job public.automation_jobs%ROWTYPE;
    v_step public.automation_steps%ROWTYPE;
    v_enrollment public.automation_enrollments%ROWTYPE;
    v_contact public.crm_contacts%ROWTYPE;
    v_workflow public.automation_workflows%ROWTYPE;
    v_configuration jsonb;
    v_agent_slug text;
    v_entity_id uuid;
    v_client_id uuid;
    v_previous_context text;
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM public.automation_settings
        WHERE id = 1
          AND execution_enabled
          AND NOT development_mode
    ) THEN
        RAISE EXCEPTION 'Automation execution disabled';
    END IF;

    SELECT *
    INTO STRICT v_job
    FROM public.automation_jobs
    WHERE id = p_job_id;

    SELECT *
    INTO STRICT v_enrollment
    FROM public.automation_enrollments
    WHERE id = v_job.enrollment_id;

    SELECT *
    INTO STRICT v_workflow
    FROM public.automation_workflows
    WHERE id = v_enrollment.workflow_id
    FOR UPDATE;

    SELECT *
    INTO STRICT v_job
    FROM public.automation_jobs
    WHERE id = p_job_id
    FOR UPDATE;

    SELECT *
    INTO STRICT v_enrollment
    FROM public.automation_enrollments
    WHERE id = v_job.enrollment_id
    FOR UPDATE;

    IF v_job.status <> 'processing'
       OR v_workflow.status <> 'active'
       OR v_enrollment.status <> 'running'
       OR v_job.version_id <> v_enrollment.version_id
    THEN
        RAISE EXCEPTION 'Action execution unavailable';
    END IF;

    SELECT *
    INTO STRICT v_step
    FROM public.automation_steps
    WHERE id = v_job.step_id
      AND version_id = v_job.version_id;

    IF v_step.step_type NOT IN (
        'create_task','update_contact'
    ) THEN
        RAISE EXCEPTION 'Unsupported CRM action';
    END IF;

    SELECT entity_id
    INTO v_entity_id
    FROM private.automation_crm_action_receipts
    WHERE job_id = p_job_id;

    IF FOUND THEN
        RETURN v_entity_id;
    END IF;

    SELECT *
    INTO STRICT v_contact
    FROM public.crm_contacts
    WHERE id = v_enrollment.contact_id
      AND archived_at IS NULL
    FOR UPDATE;

    v_configuration := v_step.configuration;

    CASE v_step.step_type

        WHEN 'create_task' THEN

            IF private.automation_task_valid(
                v_configuration
            ) IS NOT TRUE THEN
                RAISE EXCEPTION 'Invalid task configuration';
            END IF;

            IF v_contact.assigned_agent_id IS NULL THEN
                RAISE EXCEPTION 'Contact has no assigned agent';
            END IF;

            SELECT agent_slug
            INTO STRICT v_agent_slug
            FROM public.agent_accounts
            WHERE user_id = v_contact.assigned_agent_id
              AND active
              AND removed_at IS NULL
            FOR SHARE;

            v_client_id := v_contact.client_user_id;

            IF v_client_id IS NOT NULL THEN
                PERFORM 1
                FROM public.client_agent_assignments
                WHERE agent_slug = v_agent_slug
                  AND user_id = v_client_id
                FOR SHARE;

                IF NOT FOUND THEN
                    RAISE EXCEPTION 'Client assignment unavailable';
                END IF;
            END IF;

            INSERT INTO public.agent_tasks (
                agent_id,
                client_id,
                title,
                description,
                priority,
                status,
                due_at
            )
            VALUES (
                v_contact.assigned_agent_id,
                v_client_id,
                btrim(v_configuration->>'title'),
                v_configuration->>'description',
                coalesce(
                    v_configuration->>'priority',
                    'normal'
                ),
                'pending',
                CASE
                    WHEN v_configuration ? 'due_in_hours'
                    THEN clock_timestamp() + make_interval(
                        hours => (
                            v_configuration->>'due_in_hours'
                        )::integer
                    )
                    ELSE NULL
                END
            )
            RETURNING id INTO v_entity_id;

        WHEN 'update_contact' THEN

            IF private.automation_contact_update_valid(
                v_configuration
            ) IS NOT TRUE THEN
                RAISE EXCEPTION 'Invalid contact update';
            END IF;

            v_previous_context := current_setting(
                'sandstone.automation_job_id',
                true
            );

            PERFORM set_config(
                'sandstone.automation_job_id',
                p_job_id::text,
                true
            );

            UPDATE public.crm_contacts
            SET status = coalesce(
                    v_configuration->>'status',
                    status
                ),
                contact_type = coalesce(
                    v_configuration->>'contact_type',
                    contact_type
                )
            WHERE id = v_contact.id;

            PERFORM set_config(
                'sandstone.automation_job_id',
                coalesce(v_previous_context, ''),
                true
            );

            v_entity_id := v_contact.id;

    END CASE;

    INSERT INTO private.automation_crm_action_receipts (
        job_id,
        action_type,
        entity_id
    )
    VALUES (
        p_job_id,
        v_step.step_type,
        v_entity_id
    );

    PERFORM private.automation_audit(
        v_workflow.id,
        v_enrollment.id,
        'crm_action_completed',
        v_step.step_type,
        v_entity_id::text,
        jsonb_build_object('job_id', p_job_id)
    );

    RETURN v_entity_id;
END;
$function$;


REVOKE ALL ON FUNCTION
    private.automation_task_valid(jsonb),
    private.automation_contact_update_valid(jsonb),
    private.automation_apply_crm_action(uuid)
FROM PUBLIC, anon, authenticated, service_role;

COMMIT;