BEGIN;

CREATE TABLE private.automation_communication_receipts (
    job_id uuid PRIMARY KEY
        REFERENCES public.automation_jobs(id),
    communication_id uuid NOT NULL UNIQUE
        REFERENCES public.communication_records(id),
    template_id uuid NOT NULL
        REFERENCES public.communication_templates(id),
    template_version integer NOT NULL
        CHECK (template_version > 0),
    created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE private.automation_communication_receipts
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON private.automation_communication_receipts
FROM PUBLIC, anon, authenticated, service_role;


CREATE OR REPLACE FUNCTION
private.automation_communication_valid(
    p_configuration jsonb
)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $function$
DECLARE
    v_version numeric;
BEGIN
    IF jsonb_typeof(p_configuration)
       IS DISTINCT FROM 'object'
    THEN
        RETURN false;
    END IF;

    IF (
        p_configuration -
        ARRAY['template_id','template_version']
    ) <> '{}'::jsonb THEN
        RETURN false;
    END IF;

    IF jsonb_typeof(p_configuration->'template_id')
       IS DISTINCT FROM 'string'
       OR (p_configuration->>'template_id') !~* (
           '^[0-9a-f]{8}-[0-9a-f]{4}-' ||
           '[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       )
    THEN
        RETURN false;
    END IF;

    IF jsonb_typeof(p_configuration->'template_version')
       IS DISTINCT FROM 'number'
    THEN
        RETURN false;
    END IF;

    v_version :=
        (p_configuration->>'template_version')::numeric;

    RETURN v_version = trunc(v_version)
       AND v_version BETWEEN 1 AND 2147483647;
END;
$function$;


CREATE OR REPLACE FUNCTION
private.automation_communication_template_allowed(
    p_configuration jsonb,
    p_channel text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $function$
BEGIN
    IF private.automation_communication_valid(
        p_configuration
    ) IS NOT TRUE THEN
        RETURN false;
    END IF;

    IF p_channel IS NULL
       OR p_channel NOT IN ('email','sms')
    THEN
        RETURN false;
    END IF;

    RETURN EXISTS (
        SELECT 1
        FROM public.communication_templates t
        WHERE t.id =
            (p_configuration->>'template_id')::uuid
          AND t.version =
            (p_configuration->>'template_version')::integer
          AND t.channel = p_channel
          AND t.active
          AND t.purpose = 'transactional'
          AND t.variables = '[]'::jsonb
          AND length(btrim(t.body)) > 0
          AND position('{{' IN t.body) = 0
          AND position('{{' IN coalesce(t.subject,'')) = 0
          AND (
              p_channel = 'sms'
              OR length(btrim(coalesce(t.subject,''))) > 0
          )
    );
END;
$function$;


CREATE OR REPLACE FUNCTION
private.automation_prepare_communication(
    p_job_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
    v_job public.automation_jobs%ROWTYPE;
    v_enrollment public.automation_enrollments%ROWTYPE;
    v_workflow public.automation_workflows%ROWTYPE;
    v_step public.automation_steps%ROWTYPE;
    v_contact public.crm_contacts%ROWTYPE;
    v_template public.communication_templates%ROWTYPE;
    v_channel text;
    v_destination text;
    v_provider text;
    v_communication_id uuid;
BEGIN
    IF private.automation_execution_allowed()
       IS NOT TRUE
    THEN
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
    INTO STRICT v_enrollment
    FROM public.automation_enrollments
    WHERE id = v_job.enrollment_id
    FOR UPDATE;

    SELECT *
    INTO STRICT v_job
    FROM public.automation_jobs
    WHERE id = p_job_id
    FOR UPDATE;

    IF v_job.status <> 'processing'
       OR v_job.locked_by IS DISTINCT FROM 'database-worker'
       OR v_workflow.status <> 'active'
       OR v_enrollment.status <> 'running'
       OR v_job.version_id <> v_enrollment.version_id
    THEN
        RAISE EXCEPTION 'Communication action unavailable';
    END IF;

    -- Marketing delivery is deliberately unavailable
    -- until unsubscribe and campaign safeguards exist.

    IF v_workflow.category = 'marketing' THEN
        RAISE EXCEPTION 'Marketing delivery unavailable';
    END IF;

    SELECT *
    INTO STRICT v_step
    FROM public.automation_steps
    WHERE id = v_job.step_id
      AND version_id = v_job.version_id;

    CASE v_step.step_type
        WHEN 'send_email' THEN
            v_channel := 'email';
            v_provider := 'resend';

        WHEN 'send_sms' THEN
            v_channel := 'sms';
            v_provider := 'twilio';

        ELSE
            RAISE EXCEPTION 'Unsupported communication action';
    END CASE;

    SELECT communication_id
    INTO v_communication_id
    FROM private.automation_communication_receipts
    WHERE job_id = p_job_id;

    IF FOUND THEN
        RETURN v_communication_id;
    END IF;

    SELECT *
    INTO STRICT v_contact
    FROM public.crm_contacts
    WHERE id = v_enrollment.contact_id
      AND archived_at IS NULL
      AND status <> 'archived'
    FOR UPDATE;

    IF private.automation_communication_template_allowed(
        v_step.configuration,
        v_channel
    ) IS NOT TRUE THEN
        RAISE EXCEPTION 'Communication template unavailable';
    END IF;

    SELECT *
    INTO STRICT v_template
    FROM public.communication_templates
    WHERE id =
        (v_step.configuration->>'template_id')::uuid
      AND version =
        (v_step.configuration->>'template_version')::integer
      AND channel = v_channel
      AND active
      AND purpose = 'transactional'
    FOR SHARE;

    v_destination :=
        private.communication_normalize_destination(
            v_channel,
            CASE
                WHEN v_channel = 'email'
                THEN v_contact.email
                ELSE v_contact.phone
            END
        );

    IF v_destination IS NULL THEN
        RAISE EXCEPTION 'Recipient destination unavailable';
    END IF;

    IF private.communication_destination_matches(
        v_contact.id,
        v_channel,
        v_destination
    ) IS NOT TRUE THEN
        RAISE EXCEPTION 'Recipient destination mismatch';
    END IF;

    IF private.communication_consent_allowed(
        v_contact.id,
        v_channel,
        v_destination,
        'transactional'
    ) IS NOT TRUE THEN
        RAISE EXCEPTION 'Recipient consent unavailable';
    END IF;

    -- Create a draft only. This batch cannot submit
    -- messages to the delivery queue.

    INSERT INTO public.communication_records (
        contact_id,
        channel,
        direction,
        purpose,
        template_id,
        template_version,
        subject,
        body,
        recipient_address,
        provider,
        status,
        idempotency_key,
        created_by
    )
    VALUES (
        v_contact.id,
        v_channel,
        'outbound',
        'transactional',
        v_template.id,
        v_template.version,
        v_template.subject,
        v_template.body,
        v_destination,
        v_provider,
        'draft',
        'automation:' || p_job_id::text,
        NULL
    )
    RETURNING id INTO v_communication_id;

    INSERT INTO private.automation_communication_receipts (
        job_id,
        communication_id,
        template_id,
        template_version
    )
    VALUES (
        p_job_id,
        v_communication_id,
        v_template.id,
        v_template.version
    );

    PERFORM private.automation_audit(
        v_workflow.id,
        v_enrollment.id,
        'communication_prepared',
        'communication',
        v_communication_id::text,
        jsonb_build_object(
            'job_id', p_job_id,
            'channel', v_channel,
            'template_version', v_template.version
        )
    );

    RETURN v_communication_id;
END;
$function$;


REVOKE ALL ON FUNCTION
    private.automation_communication_valid(jsonb),
    private.automation_communication_template_allowed(jsonb,text),
    private.automation_prepare_communication(uuid)
FROM PUBLIC, anon, authenticated, service_role;

COMMIT;