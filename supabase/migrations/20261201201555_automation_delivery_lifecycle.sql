BEGIN;

CREATE OR REPLACE FUNCTION private.automation_enrollment_draft_cleanup()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
    IF NEW.status IN ('cancelled','failed')
       AND OLD.status IS DISTINCT FROM NEW.status
    THEN
        PERFORM private.automation_cancel_prepared_drafts(
            NEW.id
        );
    END IF;

    RETURN NEW;
END;
$function$;


DROP TRIGGER IF EXISTS automation_enrollment_draft_cleanup
ON public.automation_enrollments;

CREATE TRIGGER automation_enrollment_draft_cleanup
AFTER UPDATE OF status
ON public.automation_enrollments
FOR EACH ROW
WHEN (OLD.status IS DISTINCT FROM NEW.status)
EXECUTE FUNCTION
    private.automation_enrollment_draft_cleanup();


DROP TRIGGER IF EXISTS automation_workflow_draft_cleanup
ON public.automation_workflows;

CREATE TRIGGER automation_workflow_draft_cleanup
AFTER UPDATE OF status
ON public.automation_workflows
FOR EACH ROW
WHEN (OLD.status IS DISTINCT FROM NEW.status)
EXECUTE FUNCTION
    private.automation_workflow_draft_cleanup();


-- Bounded release processing. No provider calls.

CREATE FUNCTION private.automation_process_releases(
    p_batch_size integer DEFAULT 25
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
    v_candidate record;
    v_batch_size integer;
    v_released integer := 0;
    v_skipped integer := 0;
    v_failed integer := 0;
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM public.automation_settings
        WHERE id = 1
          AND execution_enabled
          AND communication_release_enabled
          AND NOT development_mode
    ) THEN
        RETURN jsonb_build_object(
            'status','disabled',
            'released',0,
            'skipped',0,
            'failed',0
        );
    END IF;

    IF NOT pg_try_advisory_xact_lock(826106,1) THEN
        RETURN jsonb_build_object(
            'status','busy',
            'released',0,
            'skipped',0,
            'failed',0
        );
    END IF;

    SELECT least(
        greatest(coalesce(p_batch_size,25),1),
        max_jobs_per_run
    )
    INTO v_batch_size
    FROM public.automation_settings
    WHERE id = 1
    FOR SHARE;

    FOR v_candidate IN
        SELECT
            r.id,
            e.id AS enrollment_id,
            e.workflow_id
        FROM public.communication_records r
        JOIN private.automation_communication_receipts a
          ON a.communication_id = r.id
        JOIN public.automation_jobs j
          ON j.id = a.job_id
        JOIN public.automation_enrollments e
          ON e.id = j.enrollment_id
        JOIN public.automation_workflows w
          ON w.id = e.workflow_id
        WHERE r.status = 'draft'
          AND r.purpose = 'transactional'
          AND j.status = 'completed'
          AND e.status IN (
              'running','waiting','completed'
          )
          AND w.status = 'active'
          AND w.category <> 'marketing'
          AND private.automation_communication_release_allowed(
              r.id
          )
        ORDER BY r.created_at,r.id
        LIMIT v_batch_size
    LOOP
        BEGIN
            IF private.automation_release_communication(
                v_candidate.id
            ) THEN
                v_released := v_released + 1;
            ELSE
                v_skipped := v_skipped + 1;
            END IF;

        EXCEPTION WHEN OTHERS THEN
            v_failed := v_failed + 1;

            PERFORM private.automation_audit(
                v_candidate.workflow_id,
                v_candidate.enrollment_id,
                'communication_release_failed',
                'communication',
                v_candidate.id::text,
                jsonb_build_object(
                    'error_code','release_' || SQLSTATE
                )
            );
        END;
    END LOOP;

    RETURN jsonb_build_object(
        'status','completed',
        'released',v_released,
        'skipped',v_skipped,
        'failed',v_failed
    );
END;
$function$;


CREATE FUNCTION private.automation_worker_release_communications(
    p_batch_size integer DEFAULT 25
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
    IF coalesce(auth.jwt()->>'role','') <> 'service_role' THEN
        RAISE EXCEPTION 'Worker authorization required'
            USING ERRCODE = '42501';
    END IF;

    RETURN private.automation_process_releases(
        p_batch_size
    );
END;
$function$;


CREATE FUNCTION public.automation_worker_release_communications(
    p_batch_size integer DEFAULT 25
)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.automation_worker_release_communications(
        p_batch_size
    );
$function$;


REVOKE ALL ON FUNCTION
    private.automation_enrollment_draft_cleanup(),
    private.automation_process_releases(integer),
    private.automation_worker_release_communications(integer),
    public.automation_worker_release_communications(integer)
FROM PUBLIC,anon,authenticated,service_role;

GRANT EXECUTE ON FUNCTION
    private.automation_worker_release_communications(integer),
    public.automation_worker_release_communications(integer)
TO service_role;


UPDATE public.automation_settings
SET execution_enabled = false,
    marketing_enabled = false,
    communication_release_enabled = false,
    development_mode = true
WHERE id = 1;

COMMIT;