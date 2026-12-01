BEGIN;

ALTER TABLE public.automation_settings
ADD COLUMN execution_enabled_at timestamptz;


CREATE FUNCTION private.automation_execution_boundary()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
    IF NEW.execution_enabled
       AND NOT NEW.development_mode
    THEN
        IF NOT OLD.execution_enabled
           OR OLD.development_mode
           OR OLD.execution_enabled_at IS NULL
        THEN
            NEW.execution_enabled_at :=
                clock_timestamp();
        ELSE
            NEW.execution_enabled_at :=
                OLD.execution_enabled_at;
        END IF;
    ELSE
        NEW.execution_enabled_at := NULL;
    END IF;

    RETURN NEW;
END;
$function$;


CREATE TRIGGER automation_execution_boundary
BEFORE UPDATE
ON public.automation_settings
FOR EACH ROW
EXECUTE FUNCTION
    private.automation_execution_boundary();


CREATE OR REPLACE FUNCTION
private.automation_execution_allowed()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $function$
    SELECT coalesce(
        (
            SELECT execution_enabled
               AND NOT development_mode
               AND execution_enabled_at IS NOT NULL
            FROM public.automation_settings
            WHERE id = 1
        ),
        false
    );
$function$;


-- Resolve transaction events when captured.
-- Do not expose financial or property information.

CREATE FUNCTION private.automation_resolve_event_contact()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
    IF NEW.event_type = 'transaction_status_changed'
       AND NEW.source_entity_type = 'transaction'
       AND NEW.contact_id IS NULL
    THEN
        SELECT o.contact_id
        INTO NEW.contact_id
        FROM public.crm_transactions t
        JOIN public.crm_opportunities o
          ON o.id = t.opportunity_id
        JOIN public.crm_contacts c
          ON c.id = o.contact_id
        WHERE t.id = NEW.source_entity_id
          AND c.archived_at IS NULL;
    END IF;

    RETURN NEW;
END;
$function$;


CREATE TRIGGER automation_resolve_event_contact
BEFORE INSERT
ON public.automation_events
FOR EACH ROW
EXECUTE FUNCTION
    private.automation_resolve_event_contact();


-- Retire events captured before global execution
-- was enabled. Preserve records for audit purposes.

CREATE FUNCTION private.automation_retire_historical_events(
    p_batch_size integer DEFAULT 100
)
RETURNS integer
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
    v_count integer;
    v_boundary timestamptz;
BEGIN
    IF private.automation_execution_allowed()
        IS NOT TRUE
    THEN
        RETURN 0;
    END IF;

    SELECT execution_enabled_at
    INTO v_boundary
    FROM public.automation_settings
    WHERE id = 1;

    WITH historical AS (
        SELECT id
        FROM public.automation_events
        WHERE status = 'pending'
          AND occurred_at < v_boundary
        ORDER BY occurred_at,id
        LIMIT least(
            greatest(coalesce(p_batch_size,100),1),
            1000
        )
        FOR UPDATE SKIP LOCKED
    )
    UPDATE public.automation_events e
    SET status = 'ignored',
        processed_at = now(),
        error_code = 'before_execution_boundary'
    FROM historical h
    WHERE e.id = h.id;

    GET DIAGNOSTICS v_count = ROW_COUNT;

    RETURN v_count;
END;
$function$;


-- Enforce the global boundary inside the enrollment
-- operation as well as during event processing.

DO $migration$
DECLARE
    v_definition text;
    v_anchor text :=
        'PERFORM private.automation_validate_graph';
BEGIN
    SELECT pg_get_functiondef(
        'private.automation_enroll_contact(uuid,uuid,uuid,uuid)'
        ::regprocedure
    )
    INTO v_definition;

    IF position(v_anchor IN v_definition) = 0 THEN
        RAISE EXCEPTION
            'Unexpected enrollment function structure';
    END IF;

    EXECUTE replace(
        v_definition,
        v_anchor,
        $replacement$
IF p_event_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.automation_events ev
    JOIN public.automation_settings settings
      ON settings.id = 1
    JOIN public.automation_workflows workflow
      ON workflow.id = p_workflow_id
    WHERE ev.id = p_event_id
      AND ev.contact_id = p_contact_id
      AND ev.occurred_at >= settings.execution_enabled_at
      AND ev.occurred_at >= workflow.activated_at
) THEN
    RETURN NULL;
END IF;

PERFORM private.automation_validate_graph
$replacement$
    );
END;
$migration$;


-- Preserve the existing worker dispatch contract.

CREATE OR REPLACE FUNCTION
private.automation_worker_dispatch_events(
    p_batch_size integer DEFAULT 25
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
    IF coalesce(auth.jwt()->>'role','') <> 'service_role'
    THEN
        RAISE EXCEPTION 'Worker authorization required'
            USING ERRCODE = '42501';
    END IF;

    IF private.automation_execution_allowed() THEN
        IF NOT pg_try_advisory_xact_lock(826106,1) THEN
            RETURN jsonb_build_object(
                'status','busy',
                'processed',0,
                'ignored',0,
                'failed',0,
                'matched',0
            );
        END IF;

        PERFORM private.automation_retire_historical_events(
            1000
        );
    END IF;

    RETURN private.automation_dispatch_events(
        p_batch_size
    );
END;
$function$;


REVOKE ALL ON FUNCTION
    private.automation_execution_boundary(),
    private.automation_execution_allowed(),
    private.automation_resolve_event_contact(),
    private.automation_retire_historical_events(integer),
    private.automation_enroll_contact(uuid,uuid,uuid,uuid),
    private.automation_worker_dispatch_events(integer)
FROM PUBLIC,anon,authenticated,service_role;


GRANT EXECUTE ON FUNCTION
    private.automation_worker_dispatch_events(integer)
TO service_role;


UPDATE public.automation_settings
SET execution_enabled = false,
    marketing_enabled = false,
    communication_release_enabled = false,
    development_mode = true,
    execution_enabled_at = NULL
WHERE id = 1;

COMMIT;