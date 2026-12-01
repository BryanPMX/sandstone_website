BEGIN;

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
                now(),
                now()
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
                'next_step_id', v_next_step_id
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


CREATE OR REPLACE FUNCTION private.automation_process_jobs(
    p_batch_size integer DEFAULT 25
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
    v_job_id uuid;
    v_result text;
    v_limit integer;
    v_hourly_limit integer;
    v_recent bigint;
    v_completed integer := 0;
    v_failed integer := 0;
    v_skipped integer := 0;
BEGIN
    IF NOT private.automation_execution_allowed() THEN
        RETURN jsonb_build_object(
            'status', 'disabled',
            'completed', 0,
            'failed', 0,
            'skipped', 0
        );
    END IF;

    IF NOT pg_try_advisory_xact_lock(826106, 1) THEN
        RETURN jsonb_build_object(
            'status', 'busy',
            'completed', 0,
            'failed', 0,
            'skipped', 0
        );
    END IF;

    SELECT
        least(
            greatest(coalesce(p_batch_size, 25), 1),
            max_jobs_per_run
        ),
        hourly_execution_limit
    INTO v_limit, v_hourly_limit
    FROM public.automation_settings
    WHERE id = 1
    FOR SHARE;

    IF NOT private.automation_execution_allowed() THEN
        RETURN jsonb_build_object(
            'status', 'disabled',
            'completed', 0,
            'failed', 0,
            'skipped', 0
        );
    END IF;

    SELECT count(*)
    INTO v_recent
    FROM public.automation_executions
    WHERE started_at >= now() - interval '1 hour';

    v_limit := least(
        v_limit,
        greatest(v_hourly_limit - v_recent, 0)::integer
    );

    IF v_limit = 0 THEN
        RETURN jsonb_build_object(
            'status', 'rate_limited',
            'completed', 0,
            'failed', 0,
            'skipped', 0
        );
    END IF;

    FOR v_job_id IN
        SELECT j.id
        FROM public.automation_jobs j
        JOIN public.automation_enrollments e
          ON e.id = j.enrollment_id
        JOIN public.automation_workflows w
          ON w.id = e.workflow_id
        WHERE j.status IN ('pending', 'retry')
          AND j.scheduled_at <= now()
          AND j.next_attempt_at <= now()
          AND j.attempt_count < j.max_attempts
          AND e.status IN (
              'pending', 'running', 'waiting'
          )
          AND w.status = 'active'
          AND (
              w.category <> 'marketing'
              OR EXISTS (
                  SELECT 1
                  FROM public.automation_settings
                  WHERE id = 1
                    AND marketing_enabled
              )
          )
        ORDER BY j.next_attempt_at, j.id
        LIMIT v_limit
    LOOP
        v_result :=
            private.automation_execute_job(v_job_id);

        CASE v_result
            WHEN 'completed' THEN
                v_completed := v_completed + 1;

            WHEN 'failed' THEN
                v_failed := v_failed + 1;

            WHEN 'disabled' THEN
                EXIT;

            ELSE
                v_skipped := v_skipped + 1;
        END CASE;
    END LOOP;

    RETURN jsonb_build_object(
        'status', 'completed',
        'completed', v_completed,
        'failed', v_failed,
        'skipped', v_skipped
    );
END;
$function$;


CREATE OR REPLACE FUNCTION private.automation_worker_process_jobs(
    p_batch_size integer DEFAULT 25
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
    IF coalesce(auth.jwt()->>'role', '') <> 'service_role' THEN
        RAISE EXCEPTION 'Worker authorization required'
            USING ERRCODE = '42501';
    END IF;

    RETURN private.automation_process_jobs(p_batch_size);
END;
$function$;


CREATE OR REPLACE FUNCTION public.automation_worker_process_jobs(
    p_batch_size integer DEFAULT 25
)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.automation_worker_process_jobs(
        p_batch_size
    );
$function$;


REVOKE ALL ON FUNCTION
    private.automation_execute_job(uuid),
    private.automation_process_jobs(integer),
    private.automation_worker_process_jobs(integer),
    public.automation_worker_process_jobs(integer)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    private.automation_worker_process_jobs(integer),
    public.automation_worker_process_jobs(integer)
TO service_role;


UPDATE public.automation_settings
SET execution_enabled = false,
    marketing_enabled = false,
    development_mode = true
WHERE id = 1;

COMMIT;