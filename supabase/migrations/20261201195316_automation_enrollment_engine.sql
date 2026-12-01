BEGIN;

CREATE OR REPLACE FUNCTION private.automation_execution_allowed()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $function$
    SELECT coalesce(
        (
            SELECT execution_enabled
               AND NOT development_mode
            FROM public.automation_settings
            WHERE id = 1
        ),
        false
    );
$function$;


CREATE OR REPLACE FUNCTION private.automation_enroll_contact(
    p_workflow_id uuid,
    p_contact_id uuid,
    p_event_id uuid,
    p_request_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
    v_workflow public.automation_workflows%ROWTYPE;
    v_version public.automation_workflow_versions%ROWTYPE;
    v_event public.automation_events%ROWTYPE;
    v_context jsonb;
    v_start_id uuid;
    v_enrollment_id uuid;
    v_key text;
    v_event_type text;
BEGIN
    IF p_workflow_id IS NULL
       OR p_contact_id IS NULL
       OR p_request_id IS NULL
    THEN
        RAISE EXCEPTION 'Enrollment identifiers required';
    END IF;

    IF NOT private.automation_execution_allowed() THEN
        RAISE EXCEPTION 'Automation execution is disabled'
            USING ERRCODE = '55000';
    END IF;

    SELECT *
    INTO v_workflow
    FROM public.automation_workflows
    WHERE id = p_workflow_id
    FOR UPDATE;

    IF NOT FOUND OR v_workflow.status <> 'active' THEN
        RAISE EXCEPTION 'Workflow is not active';
    END IF;

    SELECT *
    INTO v_version
    FROM public.automation_workflow_versions
    WHERE workflow_id = p_workflow_id
      AND status = 'published'
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Published version required';
    END IF;

    PERFORM private.automation_validate_graph(
        v_version.id
    );

    PERFORM private.automation_validate_configuration(
        v_version.id
    );

    PERFORM 1
    FROM public.crm_contacts
    WHERE id = p_contact_id
      AND archived_at IS NULL
      AND status <> 'archived'
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Active contact required';
    END IF;

    IF p_event_id IS NOT NULL THEN
        SELECT *
        INTO v_event
        FROM public.automation_events
        WHERE id = p_event_id
          AND contact_id = p_contact_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Invalid enrollment event';
        END IF;

        v_event_type := v_event.event_type;

        v_key :=
            'event:' ||
            p_workflow_id::text || ':' ||
            p_contact_id::text || ':' ||
            p_event_id::text;
    ELSE
        v_event_type := 'manual';

        v_key :=
            'manual:' ||
            p_workflow_id::text || ':' ||
            p_contact_id::text || ':' ||
            p_request_id::text;
    END IF;

    SELECT id
    INTO v_enrollment_id
    FROM public.automation_enrollments
    WHERE idempotency_key = v_key;

    IF FOUND THEN
        RETURN v_enrollment_id;
    END IF;

    v_context :=
        private.automation_build_condition_context(
            p_contact_id,
            p_event_id
        );

    IF v_context IS NULL THEN
        RAISE EXCEPTION 'Enrollment context unavailable';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.automation_triggers t
        WHERE t.version_id = v_version.id
          AND t.enabled
          AND private.automation_trigger_matches(
              t.trigger_type,
              t.configuration,
              v_event_type,
              v_context
          )
    ) THEN
        RETURN NULL;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.automation_enrollments
        WHERE workflow_id = p_workflow_id
          AND contact_id = p_contact_id
          AND status IN (
              'pending',
              'running',
              'waiting',
              'paused'
          )
    ) THEN
        RETURN NULL;
    END IF;

    IF NOT v_workflow.allow_reenrollment
       AND EXISTS (
           SELECT 1
           FROM public.automation_enrollments
           WHERE workflow_id = p_workflow_id
             AND contact_id = p_contact_id
       )
    THEN
        RETURN NULL;
    END IF;

    SELECT id
    INTO v_start_id
    FROM public.automation_steps
    WHERE version_id = v_version.id
      AND step_type = 'start';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Workflow start step missing';
    END IF;

    INSERT INTO public.automation_enrollments (
        workflow_id,
        version_id,
        contact_id,
        trigger_event_id,
        status,
        idempotency_key,
        enrolled_by
    )
    VALUES (
        p_workflow_id,
        v_version.id,
        p_contact_id,
        p_event_id,
        'pending',
        v_key,
        auth.uid()
    )
    RETURNING id INTO v_enrollment_id;

    INSERT INTO public.automation_jobs (
        enrollment_id,
        version_id,
        step_id,
        status,
        idempotency_key,
        scheduled_at,
        next_attempt_at
    )
    VALUES (
        v_enrollment_id,
        v_version.id,
        v_start_id,
        'pending',
        'step:' ||
            v_enrollment_id::text || ':' ||
            v_start_id::text,
        now(),
        now()
    );

    PERFORM private.automation_audit(
        p_workflow_id,
        v_enrollment_id,
        'contact_enrolled',
        'enrollment',
        v_enrollment_id::text,
        jsonb_build_object(
            'version_id', v_version.id,
            'trigger_type', v_event_type,
            'contact_id', p_contact_id
        )
    );

    RETURN v_enrollment_id;
END;
$function$;


REVOKE ALL ON FUNCTION
    private.automation_execution_allowed(),
    private.automation_enroll_contact(
        uuid, uuid, uuid, uuid
    )
FROM PUBLIC, anon, authenticated, service_role;


CREATE OR REPLACE FUNCTION private.automation_cancel_enrollment(
    p_enrollment_id uuid,
    p_reason text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_workflow_id uuid;
    v_enrollment public.automation_enrollments%ROWTYPE;
BEGIN
    PERFORM private.automation_require_owner();

    IF p_reason IS NULL
       OR char_length(btrim(p_reason))
          NOT BETWEEN 3 AND 500
    THEN
        RAISE EXCEPTION 'Cancellation reason required';
    END IF;

    SELECT workflow_id
    INTO v_workflow_id
    FROM public.automation_enrollments
    WHERE id = p_enrollment_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Enrollment unavailable';
    END IF;

    PERFORM 1
    FROM public.automation_workflows
    WHERE id = v_workflow_id
    FOR UPDATE;

    SELECT *
    INTO v_enrollment
    FROM public.automation_enrollments
    WHERE id = p_enrollment_id
    FOR UPDATE;

    IF v_enrollment.status NOT IN (
        'pending',
        'running',
        'waiting',
        'paused'
    ) THEN
        RAISE EXCEPTION 'Enrollment cannot be cancelled';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.automation_jobs
        WHERE enrollment_id = p_enrollment_id
          AND status IN ('processing', 'uncertain')
    ) THEN
        RAISE EXCEPTION
            'Resolve processing or uncertain jobs first';
    END IF;

    UPDATE public.automation_jobs
    SET status = 'cancelled',
        completed_at = now(),
        locked_at = NULL,
        locked_by = NULL,
        lock_token = NULL
    WHERE enrollment_id = p_enrollment_id
      AND status IN ('pending', 'retry', 'blocked');

    UPDATE public.automation_enrollments
    SET status = 'cancelled',
        cancelled_at = now()
    WHERE id = p_enrollment_id;

    PERFORM private.automation_audit(
        v_workflow_id,
        p_enrollment_id,
        'enrollment_cancelled',
        'enrollment',
        p_enrollment_id::text,
        jsonb_build_object(
            'reason', btrim(p_reason)
        )
    );
END;
$function$;


CREATE OR REPLACE FUNCTION public.automation_cancel_enrollment(
    p_enrollment_id uuid,
    p_reason text
)
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.automation_cancel_enrollment(
        p_enrollment_id,
        p_reason
    );
$function$;


REVOKE ALL ON FUNCTION
    private.automation_cancel_enrollment(uuid, text),
    public.automation_cancel_enrollment(uuid, text)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    private.automation_cancel_enrollment(uuid, text),
    public.automation_cancel_enrollment(uuid, text)
TO authenticated;


UPDATE public.automation_settings
SET execution_enabled = false,
    marketing_enabled = false,
    development_mode = true
WHERE id = 1;

COMMIT;