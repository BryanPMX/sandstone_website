BEGIN;

CREATE OR REPLACE FUNCTION private.automation_delay_valid(
    p_configuration jsonb
)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $function$
DECLARE
    v_seconds numeric;
BEGIN
    IF jsonb_typeof(p_configuration)
       IS DISTINCT FROM 'object'
    THEN
        RETURN false;
    END IF;

    IF NOT p_configuration ? 'seconds'
       OR (p_configuration - 'seconds') <> '{}'::jsonb
       OR jsonb_typeof(p_configuration->'seconds')
          IS DISTINCT FROM 'number'
    THEN
        RETURN false;
    END IF;

    v_seconds :=
        (p_configuration->>'seconds')::numeric;

    RETURN v_seconds = trunc(v_seconds)
       AND v_seconds BETWEEN 60 AND 2592000;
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
        CASE v_step.step_type

            WHEN 'start', 'end' THEN
                IF v_step.configuration <> '{}'::jsonb THEN
                    RAISE EXCEPTION
                        'Start and end require empty configuration';
                END IF;

            WHEN 'condition' THEN
                IF NOT private.automation_conditions_valid(
                    v_step.configuration
                ) THEN
                    RAISE EXCEPTION
                        'Invalid condition configuration';
                END IF;

            WHEN 'delay' THEN
                IF NOT private.automation_delay_valid(
                    v_step.configuration
                ) THEN
                    RAISE EXCEPTION
                        'Invalid delay configuration';
                END IF;

            ELSE
                RAISE EXCEPTION
                    'Action step execution is not yet supported';

        END CASE;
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
                'Unsupported workflow trigger';
        END IF;

        IF v_trigger.configuration <> '{}'::jsonb
           AND NOT private.automation_conditions_valid(
               v_trigger.configuration
           )
        THEN
            RAISE EXCEPTION
                'Invalid trigger configuration';
        END IF;
    END LOOP;
END;
$function$;


REVOKE ALL ON FUNCTION
    private.automation_delay_valid(jsonb),
    private.automation_validate_configuration(uuid)
FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.automation_execute_job(
    p_job_id uuid
)
RETURNS text
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
    v_workflow public.automation_workflows%ROWTYPE;
    v_enrollment public.automation_enrollments%ROWTYPE;
    v_job public.automation_jobs%ROWTYPE;
    v_step public.automation_steps%ROWTYPE;
    v_workflow_id uuid;
    v_enrollment_id uuid;
    v_execution_id uuid;
    v_next_step_id uuid;
    v_context jsonb;
    v_branch text := 'next';
    v_condition boolean;
    v_error text;
    v_next_run_at timestamptz := now();
    v_delay_seconds integer;
BEGIN
    IF NOT private.automation_execution_allowed() THEN
        RETURN 'disabled';
    END IF;

    SELECT e.workflow_id, e.id
    INTO v_workflow_id, v_enrollment_id
    FROM public.automation_jobs j
    JOIN public.automation_enrollments e
      ON e.id = j.enrollment_id
    WHERE j.id = p_job_id;

    IF NOT FOUND THEN
        RETURN 'skipped';
    END IF;

    SELECT *
    INTO v_workflow
    FROM public.automation_workflows
    WHERE id = v_workflow_id
    FOR UPDATE;

    IF NOT FOUND OR v_workflow.status <> 'active' THEN
        RETURN 'skipped';
    END IF;

    IF v_workflow.category = 'marketing'
       AND NOT EXISTS (
           SELECT 1
           FROM public.automation_settings
           WHERE id = 1
             AND marketing_enabled
       )
    THEN
        RETURN 'skipped';
    END IF;

    SELECT *
    INTO v_enrollment
    FROM public.automation_enrollments
    WHERE id = v_enrollment_id
    FOR UPDATE;

    IF NOT FOUND
       OR v_enrollment.status NOT IN (
           'pending', 'running', 'waiting'
       )
    THEN
        RETURN 'skipped';
    END IF;

    SELECT *
    INTO v_job
    FROM public.automation_jobs
    WHERE id = p_job_id
    FOR UPDATE;

    IF NOT FOUND
       OR v_job.status NOT IN ('pending', 'retry')
       OR v_job.next_attempt_at > now()
       OR v_job.scheduled_at > now()
       OR v_job.attempt_count >= v_job.max_attempts
    THEN
        RETURN 'skipped';
    END IF;

    IF NOT private.automation_execution_allowed() THEN
        RETURN 'disabled';
    END IF;

    UPDATE public.automation_jobs
    SET status = 'processing',
        attempt_count = attempt_count + 1,
        locked_at = now(),
        locked_by = 'database-worker',
        lock_token = gen_random_uuid()
    WHERE id = v_job.id
    RETURNING * INTO v_job;

    INSERT INTO public.automation_executions (
        job_id,
        attempt_number,
        status,
        started_at
    )
    VALUES (
        v_job.id,
        v_job.attempt_count,
        'started',
        now()
    )
    RETURNING id INTO v_execution_id;

    BEGIN
        PERFORM 1
        FROM public.crm_contacts
        WHERE id = v_enrollment.contact_id
          AND archived_at IS NULL
          AND status <> 'archived'
        FOR SHARE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Contact unavailable';
        END IF;

        IF NOT EXISTS (
            SELECT 1
            FROM public.automation_workflow_versions
            WHERE id = v_enrollment.version_id
              AND workflow_id = v_workflow.id
              AND status IN ('published', 'retired')
        ) THEN
            RAISE EXCEPTION 'Invalid workflow version';
        END IF;

        SELECT *
        INTO v_step
        FROM public.automation_steps
        WHERE id = v_job.step_id
          AND version_id = v_enrollment.version_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Workflow step unavailable';
        END IF;

        UPDATE public.automation_enrollments
        SET status = 'running',
            started_at = coalesce(started_at, now())
        WHERE id = v_enrollment.id;

        CASE v_step.step_type

            WHEN 'start' THEN
                IF v_step.configuration <> '{}'::jsonb THEN
                    RAISE EXCEPTION 'Invalid start configuration';
                END IF;

                v_branch := 'next';

            WHEN 'condition' THEN
                IF NOT private.automation_conditions_valid(
                    v_step.configuration
                ) THEN
                    RAISE EXCEPTION 'Invalid condition configuration';
                END IF;

                v_context :=
                    private.automation_build_condition_context(
                        v_enrollment.contact_id,
                        v_enrollment.trigger_event_id
                    );

                IF v_context IS NULL THEN
                    RAISE EXCEPTION 'Condition context unavailable';
                END IF;

                v_condition :=
                    private.automation_evaluate_conditions(
                        v_step.configuration,
                        v_context
                    );

                v_branch :=
                    CASE WHEN v_condition
                         THEN 'true'
                         ELSE 'false'
                    END;

            WHEN 'delay' THEN
                IF NOT private.automation_delay_valid(
                    v_step.configuration
                ) THEN
                    RAISE EXCEPTION 'Invalid delay configuration';
                END IF;

                v_delay_seconds :=
                    (v_step.configuration->>'seconds')::integer;

                v_next_run_at :=
                    clock_timestamp() +
                    make_interval(secs => v_delay_seconds);

                v_branch := 'next';

                UPDATE public.automation_enrollments
                SET status = 'waiting'
                WHERE id = v_enrollment.id;

            WHEN 'end' THEN
                IF v_step.configuration <> '{}'::jsonb THEN
                    RAISE EXCEPTION 'Invalid end configuration';
                END IF;

                v_branch := NULL;

            ELSE
                RAISE EXCEPTION 'Unsupported execution step';

        END CASE;

        IF v_step.step_type = 'end' THEN

            UPDATE public.automation_enrollments
            SET status = 'completed',
                completed_at = now()
            WHERE id = v_enrollment.id;

        ELSE

            SELECT target_step_id
            INTO v_next_step_id
            FROM public.automation_step_edges
            WHERE version_id = v_enrollment.version_id
              AND source_step_id = v_step.id
              AND branch_key = v_branch;

            IF NOT FOUND THEN
                RAISE EXCEPTION 'Next workflow step unavailable';
            END IF;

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
                v_enrollment.id,
                v_enrollment.version_id,
                v_next_step_id,
                'pending',
                'step:' ||
                    v_enrollment.id::text || ':' ||
                    v_next_step_id::text,
                v_next_run_at,
                v_next_run_at
            );

        END IF;

        UPDATE public.automation_jobs
        SET status = 'completed',
            completed_at = now(),
            locked_at = NULL,
            locked_by = NULL,
            lock_token = NULL,
            last_error_code = NULL
        WHERE id = v_job.id;

        UPDATE public.automation_executions
        SET status = 'succeeded',
            completed_at = now(),
            result = jsonb_build_object(
                'step_type', v_step.step_type,
                'branch', v_branch,
                'next_step_id', v_next_step_id,
                'next_run_at', CASE
                    WHEN v_step.step_type = 'delay'
                    THEN v_next_run_at
                    ELSE NULL
                END
            )
        WHERE id = v_execution_id;

        PERFORM private.automation_audit(
            v_workflow.id,
            v_enrollment.id,
            'step_completed',
            'automation_job',
            v_job.id::text,
            jsonb_build_object(
                'step_type', v_step.step_type,
                'branch', v_branch
            )
        );

        RETURN 'completed';

    EXCEPTION
        WHEN OTHERS THEN
            v_error := 'execution_' || SQLSTATE;

            UPDATE public.automation_jobs
            SET status = 'failed',
                completed_at = now(),
                last_error_code = v_error,
                locked_at = NULL,
                locked_by = NULL,
                lock_token = NULL
            WHERE id = v_job.id;

            UPDATE public.automation_executions
            SET status = 'failed',
                completed_at = now(),
                error_code = v_error
            WHERE id = v_execution_id;

            UPDATE public.automation_jobs
            SET status = 'cancelled',
                completed_at = now()
            WHERE enrollment_id = v_enrollment.id
              AND status IN ('pending', 'retry');

            UPDATE public.automation_enrollments
            SET status = 'failed',
                completed_at = now()
            WHERE id = v_enrollment.id;

            PERFORM private.automation_audit(
                v_workflow.id,
                v_enrollment.id,
                'step_failed',
                'automation_job',
                v_job.id::text,
                jsonb_build_object(
                    'error_code', v_error
                )
            );

            RETURN 'failed';
    END;
END;
$function$;

REVOKE ALL ON FUNCTION
    private.automation_execute_job(uuid)
FROM PUBLIC, anon, authenticated, service_role;

UPDATE public.automation_settings
SET execution_enabled = false,
    marketing_enabled = false,
    development_mode = true
WHERE id = 1;

COMMIT;