BEGIN;

-- Extend the existing executor without removing its
-- transaction, locking, audit or failure handling.

DO $migration$
DECLARE
    v_definition text;
    v_updated text;
    v_anchor text;
BEGIN
    SELECT pg_get_functiondef(
        'private.automation_execute_job(uuid)'::regprocedure
    )
    INTO v_definition;

    v_anchor := 'WHEN ''end'' THEN';

    IF (
        length(v_definition) -
        length(replace(v_definition, v_anchor, ''))
    ) / length(v_anchor) <> 1 THEN
        RAISE EXCEPTION 'Unexpected executor structure';
    END IF;

    v_updated := replace(
        v_definition,
        v_anchor,
        $replacement$
WHEN 'create_task' THEN
                PERFORM private.automation_apply_crm_action(
                    v_job.id
                );

                v_branch := 'next';

            WHEN 'update_contact' THEN
                PERFORM private.automation_apply_crm_action(
                    v_job.id
                );

                v_branch := 'next';

            WHEN 'end' THEN
$replacement$
    );

    -- Acquire the stronger contact lock up front so CRM
    -- actions do not need to upgrade a shared row lock.

    IF position('FOR SHARE;' IN v_updated) = 0 THEN
        RAISE EXCEPTION 'Expected contact lock not found';
    END IF;

    v_updated := replace(
        v_updated,
        'FOR SHARE;',
        'FOR UPDATE;'
    );

    EXECUTE v_updated;
END;
$migration$;


-- Extend publication validation while retaining the
-- previously supported configuration types.

DO $migration$
DECLARE
    v_definition text;
    v_updated text;
    v_anchor text := 'WHEN ''delay'' THEN';
BEGIN
    SELECT pg_get_functiondef(
        'private.automation_validate_configuration(uuid)'::regprocedure
    )
    INTO v_definition;

    IF (
        length(v_definition) -
        length(replace(v_definition, v_anchor, ''))
    ) / length(v_anchor) <> 1 THEN
        RAISE EXCEPTION 'Unexpected configuration validator structure';
    END IF;

    v_updated := replace(
        v_definition,
        v_anchor,
        $replacement$
WHEN 'create_task' THEN
                IF private.automation_task_valid(
                    v_step.configuration
                ) IS NOT TRUE THEN
                    RAISE EXCEPTION 'Invalid task configuration';
                END IF;

            WHEN 'update_contact' THEN
                IF private.automation_contact_update_valid(
                    v_step.configuration
                ) IS NOT TRUE THEN
                    RAISE EXCEPTION 'Invalid contact update configuration';
                END IF;

            WHEN 'delay' THEN
$replacement$
    );

    EXECUTE v_updated;
END;
$migration$;


-- Prevent recursive automation events.
-- Do not trust the session marker alone: it must identify
-- a real processing job for this exact contact and action.

CREATE OR REPLACE FUNCTION
private.automation_is_internal_contact_update(
    p_contact_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $function$
DECLARE
    v_marker text;
BEGIN
    v_marker := current_setting(
        'sandstone.automation_job_id',
        true
    );

    IF v_marker IS NULL
       OR v_marker !~* (
           '^[0-9a-f]{8}-[0-9a-f]{4}-' ||
           '[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       )
    THEN
        RETURN false;
    END IF;

    RETURN EXISTS (
        SELECT 1
        FROM public.automation_jobs j
        JOIN public.automation_enrollments e
          ON e.id = j.enrollment_id
         AND e.version_id = j.version_id
        JOIN public.automation_steps s
          ON s.id = j.step_id
         AND s.version_id = j.version_id
        JOIN public.automation_workflows w
          ON w.id = e.workflow_id
        WHERE j.id = v_marker::uuid
          AND j.status = 'processing'
          AND j.locked_by = 'database-worker'
          AND e.status = 'running'
          AND e.contact_id = p_contact_id
          AND s.step_type = 'update_contact'
          AND w.status = 'active'
    );
END;
$function$;


DO $migration$
DECLARE
    v_definition text;
    v_updated text;
BEGIN
    SELECT pg_get_functiondef(
        'private.automation_capture_contact_event()'::regprocedure
    )
    INTO v_definition;

    IF (
        length(v_definition) -
        length(replace(v_definition, 'BEGIN', ''))
    ) / length('BEGIN') <> 1 THEN
        RAISE EXCEPTION 'Unexpected contact trigger structure';
    END IF;

    v_updated := replace(
        v_definition,
        'BEGIN',
        $replacement$
BEGIN
    IF TG_OP = 'UPDATE'
       AND private.automation_is_internal_contact_update(
           NEW.id
       )
    THEN
        RETURN NEW;
    END IF;
$replacement$
    );

    EXECUTE v_updated;
END;
$migration$;


REVOKE ALL ON FUNCTION
    private.automation_is_internal_contact_update(uuid),
    private.automation_execute_job(uuid),
    private.automation_validate_configuration(uuid),
    private.automation_capture_contact_event()
FROM PUBLIC, anon, authenticated, service_role;

COMMIT;