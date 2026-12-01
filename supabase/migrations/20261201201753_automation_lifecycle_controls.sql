BEGIN;

CREATE FUNCTION private.automation_activate_workflow(
    p_workflow_id uuid,
    p_expected_revision integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_workflow public.automation_workflows%ROWTYPE;
    v_version_id uuid;
BEGIN
    PERFORM private.automation_require_owner();

    PERFORM pg_advisory_xact_lock(826106,1);

    SELECT *
    INTO v_workflow
    FROM public.automation_workflows
    WHERE id = p_workflow_id
    FOR UPDATE;

    IF NOT FOUND
       OR v_workflow.status <> 'paused'
       OR v_workflow.revision IS DISTINCT FROM
           p_expected_revision
    THEN
        RAISE EXCEPTION
            'Workflow unavailable or revision changed';
    END IF;

    SELECT id
    INTO v_version_id
    FROM public.automation_workflow_versions
    WHERE workflow_id = p_workflow_id
      AND status = 'published';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Published version required';
    END IF;

    PERFORM private.automation_validate_graph(
        v_version_id
    );

    PERFORM private.automation_validate_configuration(
        v_version_id
    );

    IF EXISTS (
        SELECT 1
        FROM public.automation_jobs j
        JOIN public.automation_enrollments e
          ON e.id = j.enrollment_id
        WHERE e.workflow_id = p_workflow_id
          AND j.status IN ('processing','uncertain')
    ) THEN
        RAISE EXCEPTION
            'Unresolved execution requires review';
    END IF;

    UPDATE public.automation_workflows
    SET status = 'active',
        revision = revision + 1,
        updated_by = auth.uid()
    WHERE id = p_workflow_id;

    UPDATE public.automation_enrollments e
    SET status = CASE
        WHEN EXISTS (
            SELECT 1
            FROM public.automation_jobs j
            WHERE j.enrollment_id = e.id
              AND j.status IN ('pending','retry')
              AND j.next_attempt_at > now()
        ) THEN 'waiting'
        WHEN e.started_at IS NULL THEN 'pending'
        ELSE 'running'
    END
    WHERE e.workflow_id = p_workflow_id
      AND e.status = 'paused';

    PERFORM private.automation_audit(
        p_workflow_id,
        NULL,
        'workflow_activated',
        'workflow',
        p_workflow_id::text,
        jsonb_build_object(
            'version_id',v_version_id
        )
    );
END;
$function$;


CREATE FUNCTION private.automation_manual_enrollment(
    p_workflow_id uuid,
    p_contact_id uuid,
    p_request_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_workflow public.automation_workflows%ROWTYPE;
BEGIN
    PERFORM private.automation_require_owner();

    PERFORM pg_advisory_xact_lock(826106,1);

    IF private.automation_execution_allowed()
        IS NOT TRUE
    THEN
        RAISE EXCEPTION
            'Automation execution is disabled';
    END IF;

    SELECT *
    INTO v_workflow
    FROM public.automation_workflows
    WHERE id = p_workflow_id
    FOR UPDATE;

    IF NOT FOUND
       OR v_workflow.status <> 'active'
    THEN
        RAISE EXCEPTION 'Active workflow required';
    END IF;

    IF v_workflow.category = 'marketing'
       AND NOT EXISTS (
           SELECT 1
           FROM public.automation_settings
           WHERE id = 1
             AND marketing_enabled
       )
    THEN
        RAISE EXCEPTION
            'Marketing execution is disabled';
    END IF;

    RETURN private.automation_enroll_contact(
        p_workflow_id,
        p_contact_id,
        NULL,
        p_request_id
    );
END;
$function$;


CREATE FUNCTION private.automation_emergency_shutdown()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
    PERFORM private.automation_require_owner();

    PERFORM pg_advisory_xact_lock(826106,1);

    UPDATE public.automation_settings
    SET execution_enabled = false,
        marketing_enabled = false,
        communication_release_enabled = false,
        development_mode = true,
        updated_by = auth.uid()
    WHERE id = 1;

    PERFORM private.automation_audit(
        NULL,
        NULL,
        'automation_emergency_shutdown',
        'settings',
        '1',
        '{}'::jsonb
    );
END;
$function$;


CREATE FUNCTION private.automation_update_safe_settings(
    p_max_jobs_per_run integer,
    p_hourly_execution_limit integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
    PERFORM private.automation_require_owner();

    IF p_max_jobs_per_run IS NULL
       OR p_max_jobs_per_run NOT BETWEEN 1 AND 100
       OR p_hourly_execution_limit IS NULL
       OR p_hourly_execution_limit NOT BETWEEN 1 AND 10000
    THEN
        RAISE EXCEPTION 'Invalid execution limits';
    END IF;

    PERFORM pg_advisory_xact_lock(826106,1);

    UPDATE public.automation_settings
    SET max_jobs_per_run = p_max_jobs_per_run,
        hourly_execution_limit =
            p_hourly_execution_limit,
        updated_by = auth.uid()
    WHERE id = 1;

    PERFORM private.automation_audit(
        NULL,
        NULL,
        'automation_limits_updated',
        'settings',
        '1',
        jsonb_build_object(
            'max_jobs_per_run',p_max_jobs_per_run,
            'hourly_execution_limit',
                p_hourly_execution_limit
        )
    );
END;
$function$;


CREATE FUNCTION public.automation_activate_workflow(
    p_workflow_id uuid,
    p_expected_revision integer
)
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.automation_activate_workflow(
        p_workflow_id,
        p_expected_revision
    );
$function$;


CREATE FUNCTION public.automation_manual_enrollment(
    p_workflow_id uuid,
    p_contact_id uuid,
    p_request_id uuid
)
RETURNS uuid
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.automation_manual_enrollment(
        p_workflow_id,
        p_contact_id,
        p_request_id
    );
$function$;


CREATE FUNCTION public.automation_emergency_shutdown()
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.automation_emergency_shutdown();
$function$;


CREATE FUNCTION public.automation_update_safe_settings(
    p_max_jobs_per_run integer,
    p_hourly_execution_limit integer
)
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.automation_update_safe_settings(
        p_max_jobs_per_run,
        p_hourly_execution_limit
    );
$function$;


REVOKE ALL ON FUNCTION
    private.automation_activate_workflow(uuid,integer),
    private.automation_manual_enrollment(uuid,uuid,uuid),
    private.automation_emergency_shutdown(),
    private.automation_update_safe_settings(integer,integer),
    public.automation_activate_workflow(uuid,integer),
    public.automation_manual_enrollment(uuid,uuid,uuid),
    public.automation_emergency_shutdown(),
    public.automation_update_safe_settings(integer,integer)
FROM PUBLIC,anon,authenticated,service_role;


GRANT EXECUTE ON FUNCTION
    private.automation_activate_workflow(uuid,integer),
    private.automation_manual_enrollment(uuid,uuid,uuid),
    private.automation_emergency_shutdown(),
    private.automation_update_safe_settings(integer,integer),
    public.automation_activate_workflow(uuid,integer),
    public.automation_manual_enrollment(uuid,uuid,uuid),
    public.automation_emergency_shutdown(),
    public.automation_update_safe_settings(integer,integer)
TO authenticated;


UPDATE public.automation_settings
SET execution_enabled = false,
    marketing_enabled = false,
    communication_release_enabled = false,
    development_mode = true
WHERE id = 1;

COMMIT;