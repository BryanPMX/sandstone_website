BEGIN;

-- Prevent automated drafts from entering the delivery queue
-- until the controlled release mechanism is implemented.

CREATE FUNCTION private.automation_guard_communication_queue()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM private.automation_communication_receipts
        WHERE communication_id = NEW.communication_id
    ) THEN
        RAISE EXCEPTION
            'Automated communication release is disabled'
            USING ERRCODE = '42501';
    END IF;

    RETURN NEW;
END;
$function$;

CREATE TRIGGER automation_guard_communication_queue
BEFORE INSERT OR UPDATE OF communication_id
ON public.communication_queue
FOR EACH ROW
EXECUTE FUNCTION
    private.automation_guard_communication_queue();

REVOKE ALL ON FUNCTION
    private.automation_guard_communication_queue()
FROM PUBLIC, anon, authenticated, service_role;


-- Cancel unsent automated drafts when their parent
-- enrollment is cancelled or fails.

CREATE FUNCTION private.automation_cancel_prepared_drafts(
    p_enrollment_id uuid
)
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
    UPDATE public.communication_records r
    SET status = 'cancelled',
        error_code = 'automation_enrollment_terminated'
    FROM private.automation_communication_receipts a
    JOIN public.automation_jobs j
      ON j.id = a.job_id
    WHERE j.enrollment_id = p_enrollment_id
      AND r.id = a.communication_id
      AND r.status = 'draft';
END;
$function$;


CREATE FUNCTION private.automation_enrollment_draft_cleanup()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
    IF NEW.status IN ('cancelled','failed')
       AND NEW.status IS DISTINCT FROM OLD.status
    THEN
        PERFORM private.automation_cancel_prepared_drafts(
            NEW.id
        );
    END IF;

    RETURN NEW;
END;
$function$;


CREATE TRIGGER automation_enrollment_draft_cleanup
AFTER UPDATE OF status
ON public.automation_enrollments
FOR EACH ROW
EXECUTE FUNCTION
    private.automation_enrollment_draft_cleanup();


CREATE FUNCTION private.automation_workflow_draft_cleanup()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
    IF NEW.status = 'archived'
       AND OLD.status IS DISTINCT FROM NEW.status
    THEN
        UPDATE public.communication_records r
        SET status = 'cancelled',
            error_code = 'automation_workflow_archived'
        FROM private.automation_communication_receipts a
        JOIN public.automation_jobs j
          ON j.id = a.job_id
        JOIN public.automation_enrollments e
          ON e.id = j.enrollment_id
        WHERE e.workflow_id = NEW.id
          AND r.id = a.communication_id
          AND r.status = 'draft';
    END IF;

    RETURN NEW;
END;
$function$;


CREATE TRIGGER automation_workflow_draft_cleanup
AFTER UPDATE OF status
ON public.automation_workflows
FOR EACH ROW
EXECUTE FUNCTION
    private.automation_workflow_draft_cleanup();


REVOKE ALL ON FUNCTION
    private.automation_cancel_prepared_drafts(uuid),
    private.automation_enrollment_draft_cleanup(),
    private.automation_workflow_draft_cleanup()
FROM PUBLIC, anon, authenticated, service_role;


-- Extend the existing executor without replacing
-- previously implemented CRM and delay behavior.

DO $migration$
DECLARE
    v_definition text;
    v_original text;
    v_marker text := 'WHEN ''end'' THEN';
    v_replacement text;
BEGIN
    SELECT pg_get_functiondef(
        'private.automation_execute_job(uuid)'::regprocedure
    )
    INTO v_definition;

    v_original := v_definition;

    IF position(v_marker IN v_definition) = 0
       OR position(
           'automation_apply_crm_action' IN v_definition
       ) = 0
       OR position(
           'automation_delay_valid' IN v_definition
       ) = 0
       OR position(
           'automation_prepare_communication' IN v_definition
       ) > 0
    THEN
        RAISE EXCEPTION
            'Unexpected executor definition';
    END IF;

    v_replacement := $replacement$
WHEN 'send_email' THEN
    UPDATE public.automation_executions
    SET communication_id =
        private.automation_prepare_communication(v_job.id)
    WHERE id = v_execution_id;

    v_branch := 'next';

WHEN 'send_sms' THEN
    UPDATE public.automation_executions
    SET communication_id =
        private.automation_prepare_communication(v_job.id)
    WHERE id = v_execution_id;

    v_branch := 'next';

WHEN 'end' THEN
$replacement$;

    v_definition := replace(
        v_definition,
        v_marker,
        v_replacement
    );

    IF v_definition = v_original THEN
        RAISE EXCEPTION 'Executor integration failed';
    END IF;

    EXECUTE v_definition;
END;
$migration$;


REVOKE ALL ON FUNCTION
    private.automation_execute_job(uuid)
FROM PUBLIC, anon, authenticated, service_role;


-- Preserve the existing configuration validator.
-- Communication publication remains restricted until
-- controlled release and template validation are integrated.

UPDATE public.automation_settings
SET execution_enabled = false,
    marketing_enabled = false,
    development_mode = true
WHERE id = 1;

COMMIT;