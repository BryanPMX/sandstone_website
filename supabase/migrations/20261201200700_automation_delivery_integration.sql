BEGIN;

CREATE OR REPLACE FUNCTION
private.automation_guard_communication_queue()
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
        IF private.automation_communication_release_allowed(
            NEW.communication_id
        ) IS NOT TRUE THEN
            RAISE EXCEPTION
                'Automated communication release unavailable'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;


-- Preserve the existing delivery preflight checks and
-- add automation-specific authorization.

CREATE OR REPLACE FUNCTION private.communication_preflight(
    p_queue_id uuid,
    p_lock_token uuid
)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $function$
    SELECT EXISTS (
        SELECT 1
        FROM public.communication_queue q
        JOIN public.communication_records r
          ON r.id = q.communication_id
        JOIN public.communication_channels c
          ON c.channel = r.channel
        WHERE q.id = p_queue_id
          AND q.lock_token = p_lock_token
          AND q.status = 'processing'
          AND q.locked_at > now() - interval '5 minutes'
          AND r.status = 'processing'
          AND c.provider = r.provider
          AND private.communication_destination_matches(
              r.contact_id,
              r.channel,
              r.recipient_address
          )
          AND private.communication_delivery_allowed(
              r.contact_id,
              r.channel,
              r.recipient_address,
              r.purpose
          )
          AND (
              NOT EXISTS (
                  SELECT 1
                  FROM private.automation_communication_receipts a
                  WHERE a.communication_id = r.id
              )
              OR private.automation_communication_release_allowed(
                  r.id
              )
          )
    );
$function$;


CREATE FUNCTION private.automation_release_communication(
    p_communication_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
    v_workflow_id uuid;
    v_contact_id uuid;
    v_record public.communication_records%ROWTYPE;
BEGIN
    IF private.automation_communication_release_allowed(
        p_communication_id
    ) IS NOT TRUE THEN
        RETURN false;
    END IF;

    SELECT e.workflow_id, e.contact_id
    INTO v_workflow_id, v_contact_id
    FROM private.automation_communication_receipts a
    JOIN public.automation_jobs j
      ON j.id = a.job_id
    JOIN public.automation_enrollments e
      ON e.id = j.enrollment_id
    WHERE a.communication_id = p_communication_id;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    PERFORM 1
    FROM public.automation_workflows
    WHERE id = v_workflow_id
      AND status = 'active'
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    PERFORM 1
    FROM public.crm_contacts
    WHERE id = v_contact_id
      AND archived_at IS NULL
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    SELECT *
    INTO v_record
    FROM public.communication_records
    WHERE id = p_communication_id
    FOR UPDATE;

    IF NOT FOUND OR v_record.status <> 'draft' THEN
        RETURN false;
    END IF;

    IF private.automation_communication_release_allowed(
        p_communication_id
    ) IS NOT TRUE THEN
        RETURN false;
    END IF;

    INSERT INTO public.communication_queue (
        communication_id,
        status,
        priority,
        scheduled_at,
        next_attempt_at
    )
    VALUES (
        p_communication_id,
        'pending',
        5,
        now(),
        now()
    )
    ON CONFLICT (communication_id) DO NOTHING;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    UPDATE public.communication_records
    SET status = 'queued'
    WHERE id = p_communication_id;

    PERFORM private.automation_audit(
        v_workflow_id,
        NULL,
        'communication_queued',
        'communication',
        p_communication_id::text,
        jsonb_build_object(
            'channel', v_record.channel
        )
    );

    RETURN true;
END;
$function$;


-- Cancel drafts and pending deliveries when the
-- originating enrollment terminates.

CREATE OR REPLACE FUNCTION
private.automation_cancel_prepared_drafts(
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
      AND r.status IN ('draft','queued');

    UPDATE public.communication_queue q
    SET status = 'cancelled',
        completed_at = now(),
        last_error = 'automation_enrollment_terminated'
    FROM private.automation_communication_receipts a
    JOIN public.automation_jobs j
      ON j.id = a.job_id
    WHERE j.enrollment_id = p_enrollment_id
      AND q.communication_id = a.communication_id
      AND q.status IN ('pending','retry');
END;
$function$;


CREATE OR REPLACE FUNCTION
private.automation_workflow_draft_cleanup()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
    v_enrollment_id uuid;
BEGIN
    IF NEW.status = 'archived'
       AND OLD.status IS DISTINCT FROM NEW.status
    THEN
        FOR v_enrollment_id IN
            SELECT id
            FROM public.automation_enrollments
            WHERE workflow_id = NEW.id
            ORDER BY id
        LOOP
            PERFORM private.automation_cancel_prepared_drafts(
                v_enrollment_id
            );
        END LOOP;
    END IF;

    RETURN NEW;
END;
$function$;


REVOKE ALL ON FUNCTION
    private.automation_guard_communication_queue(),
    private.automation_release_communication(uuid),
    private.automation_cancel_prepared_drafts(uuid),
    private.automation_workflow_draft_cleanup()
FROM PUBLIC, anon, authenticated, service_role;


-- Preserve the existing service-role preflight contract.

REVOKE ALL ON FUNCTION
    private.communication_preflight(uuid,uuid)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    private.communication_preflight(uuid,uuid)
TO service_role;


UPDATE public.automation_settings
SET execution_enabled = false,
    marketing_enabled = false,
    communication_release_enabled = false,
    development_mode = true
WHERE id = 1;

COMMIT;