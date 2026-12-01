BEGIN;

ALTER TABLE public.automation_workflows
ADD COLUMN activated_at timestamptz;


CREATE OR REPLACE FUNCTION private.automation_activation_boundary()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
    IF NEW.status = 'active' THEN
        IF TG_OP = 'INSERT' THEN
            NEW.activated_at := clock_timestamp();

        ELSIF OLD.status IS DISTINCT FROM 'active' THEN
            NEW.activated_at := clock_timestamp();

        ELSE
            NEW.activated_at := OLD.activated_at;
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;


CREATE TRIGGER automation_workflow_activation_boundary
BEFORE INSERT OR UPDATE
ON public.automation_workflows
FOR EACH ROW
EXECUTE FUNCTION private.automation_activation_boundary();


CREATE OR REPLACE FUNCTION private.automation_dispatch_events(
    p_batch_size integer DEFAULT 25
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
    v_event public.automation_events%ROWTYPE;
    v_workflow record;
    v_enrollment_id uuid;
    v_batch_size integer;
    v_processed integer := 0;
    v_ignored integer := 0;
    v_failed integer := 0;
    v_matched integer := 0;
    v_event_matches integer;
BEGIN
    IF NOT private.automation_execution_allowed() THEN
        RETURN jsonb_build_object(
            'status', 'disabled',
            'processed', 0,
            'ignored', 0,
            'failed', 0,
            'matched', 0
        );
    END IF;

    IF NOT pg_try_advisory_xact_lock(826106, 1) THEN
        RETURN jsonb_build_object(
            'status', 'busy',
            'processed', 0,
            'ignored', 0,
            'failed', 0,
            'matched', 0
        );
    END IF;

    SELECT least(
        greatest(coalesce(p_batch_size, 25), 1),
        max_jobs_per_run
    )
    INTO v_batch_size
    FROM public.automation_settings
    WHERE id = 1;

    FOR v_event IN
        SELECT *
        FROM public.automation_events
        WHERE status = 'pending'
        ORDER BY occurred_at, id
        LIMIT v_batch_size
        FOR UPDATE SKIP LOCKED
    LOOP
        EXIT WHEN NOT private.automation_execution_allowed();

        BEGIN
            v_event_matches := 0;

            UPDATE public.automation_events
            SET status = 'processing',
                error_code = NULL
            WHERE id = v_event.id;

            IF v_event.event_type NOT IN (
                'contact_created',
                'contact_updated',
                'lead_created',
                'lead_status_changed',
                'transaction_status_changed'
            ) THEN
                UPDATE public.automation_events
                SET status = 'ignored',
                    processed_at = now(),
                    error_code = 'unsupported_event'
                WHERE id = v_event.id;

                v_ignored := v_ignored + 1;
                CONTINUE;
            END IF;

            IF v_event.contact_id IS NULL THEN
                UPDATE public.automation_events
                SET status = 'failed',
                    processed_at = now(),
                    error_code = 'contact_resolution_required'
                WHERE id = v_event.id;

                v_failed := v_failed + 1;
                CONTINUE;
            END IF;

            IF NOT EXISTS (
                SELECT 1
                FROM public.crm_contacts
                WHERE id = v_event.contact_id
                  AND archived_at IS NULL
                  AND status <> 'archived'
            ) THEN
                UPDATE public.automation_events
                SET status = 'ignored',
                    processed_at = now(),
                    error_code = 'contact_unavailable'
                WHERE id = v_event.id;

                v_ignored := v_ignored + 1;
                CONTINUE;
            END IF;

            FOR v_workflow IN
                SELECT w.id, w.category
                FROM public.automation_workflows w
                WHERE w.status = 'active'
                  AND w.activated_at IS NOT NULL
                  AND w.activated_at <= v_event.occurred_at
                  AND EXISTS (
                      SELECT 1
                      FROM public.automation_workflow_versions v
                      JOIN public.automation_triggers t
                        ON t.version_id = v.id
                      WHERE v.workflow_id = w.id
                        AND v.status = 'published'
                        AND v.published_at <= v_event.occurred_at
                        AND t.enabled
                        AND t.trigger_type = v_event.event_type
                  )
                ORDER BY w.id
                FOR UPDATE OF w
            LOOP
                IF NOT private.automation_execution_allowed() THEN
                    RAISE EXCEPTION 'Execution disabled'
                        USING ERRCODE = '55000';
                END IF;

                IF v_workflow.category = 'marketing'
                   AND NOT EXISTS (
                       SELECT 1
                       FROM public.automation_settings
                       WHERE id = 1
                         AND marketing_enabled
                   )
                THEN
                    CONTINUE;
                END IF;

                v_enrollment_id :=
                    private.automation_enroll_contact(
                        v_workflow.id,
                        v_event.contact_id,
                        v_event.id,
                        v_event.id
                    );

                IF v_enrollment_id IS NOT NULL THEN
                    v_event_matches := v_event_matches + 1;
                END IF;
            END LOOP;

            IF v_event_matches > 0 THEN
                UPDATE public.automation_events
                SET status = 'processed',
                    processed_at = now(),
                    error_code = NULL
                WHERE id = v_event.id;

                v_processed := v_processed + 1;
                v_matched := v_matched + v_event_matches;

            ELSE
                UPDATE public.automation_events
                SET status = 'ignored',
                    processed_at = now(),
                    error_code = 'no_eligible_enrollment'
                WHERE id = v_event.id;

                v_ignored := v_ignored + 1;
            END IF;

        EXCEPTION
            WHEN object_not_in_prerequisite_state THEN
                IF NOT private.automation_execution_allowed() THEN
                    EXIT;
                END IF;

                UPDATE public.automation_events
                SET status = 'failed',
                    processed_at = now(),
                    error_code = 'invalid_execution_state'
                WHERE id = v_event.id;

                v_failed := v_failed + 1;

            WHEN OTHERS THEN
                UPDATE public.automation_events
                SET status = 'failed',
                    processed_at = now(),
                    error_code = 'dispatch_' || SQLSTATE
                WHERE id = v_event.id;

                v_failed := v_failed + 1;
        END;
    END LOOP;

    RETURN jsonb_build_object(
        'status', 'completed',
        'processed', v_processed,
        'ignored', v_ignored,
        'failed', v_failed,
        'matched', v_matched
    );
END;
$function$;


REVOKE ALL ON FUNCTION
    private.automation_activation_boundary(),
    private.automation_dispatch_events(integer)
FROM PUBLIC, anon, authenticated, service_role;


CREATE OR REPLACE FUNCTION private.automation_worker_dispatch_events(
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

    RETURN private.automation_dispatch_events(
        p_batch_size
    );
END;
$function$;


CREATE OR REPLACE FUNCTION public.automation_worker_dispatch_events(
    p_batch_size integer DEFAULT 25
)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.automation_worker_dispatch_events(
        p_batch_size
    );
$function$;


REVOKE ALL ON FUNCTION
    private.automation_worker_dispatch_events(integer),
    public.automation_worker_dispatch_events(integer)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    private.automation_worker_dispatch_events(integer),
    public.automation_worker_dispatch_events(integer)
TO service_role;


CREATE INDEX automation_active_workflow_boundary_idx
ON public.automation_workflows (
    activated_at,
    id
)
WHERE status = 'active';


UPDATE public.automation_settings
SET execution_enabled = false,
    marketing_enabled = false,
    development_mode = true
WHERE id = 1;

COMMIT;