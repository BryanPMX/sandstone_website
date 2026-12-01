BEGIN;

ALTER TABLE public.automation_settings
ADD COLUMN communication_release_enabled boolean
NOT NULL DEFAULT false;


CREATE FUNCTION private.automation_communication_release_allowed(
    p_communication_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $function$
DECLARE
    v_record public.communication_records%ROWTYPE;
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM public.automation_settings
        WHERE id = 1
          AND execution_enabled
          AND communication_release_enabled
          AND NOT development_mode
    ) THEN
        RETURN false;
    END IF;

    SELECT *
    INTO v_record
    FROM public.communication_records
    WHERE id = p_communication_id;

    IF NOT FOUND
       OR v_record.direction <> 'outbound'
       OR v_record.purpose <> 'transactional'
       OR v_record.status NOT IN (
           'draft','queued','processing'
       )
    THEN
        RETURN false;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM private.automation_communication_receipts a
        JOIN public.automation_jobs j
          ON j.id = a.job_id
        JOIN public.automation_enrollments e
          ON e.id = j.enrollment_id
         AND e.version_id = j.version_id
        JOIN public.automation_workflows w
          ON w.id = e.workflow_id
        JOIN public.communication_templates t
          ON t.id = a.template_id
         AND t.version = a.template_version
        JOIN public.automation_steps s
          ON s.id = j.step_id
         AND s.version_id = j.version_id
        WHERE a.communication_id = p_communication_id
          AND j.status = 'completed'
          AND e.contact_id = v_record.contact_id
          AND e.status IN (
              'running','waiting','completed'
          )
          AND w.status = 'active'
          AND w.category <> 'marketing'
          AND t.active
          AND t.purpose = 'transactional'
          AND t.channel = v_record.channel
          AND t.id = v_record.template_id
          AND t.version = v_record.template_version
          AND t.body = v_record.body
          AND t.subject IS NOT DISTINCT FROM
              v_record.subject
          AND (
              (s.step_type = 'send_email'
               AND v_record.channel = 'email')
              OR
              (s.step_type = 'send_sms'
               AND v_record.channel = 'sms')
          )
    ) THEN
        RETURN false;
    END IF;

    IF private.communication_destination_matches(
        v_record.contact_id,
        v_record.channel,
        v_record.recipient_address
    ) IS NOT TRUE THEN
        RETURN false;
    END IF;

    IF private.communication_consent_allowed(
        v_record.contact_id,
        v_record.channel,
        v_record.recipient_address,
        v_record.purpose
    ) IS NOT TRUE THEN
        RETURN false;
    END IF;

    RETURN private.communication_delivery_allowed(
        v_record.contact_id,
        v_record.channel,
        v_record.recipient_address,
        v_record.purpose
    ) IS TRUE;
END;
$function$;


REVOKE ALL ON FUNCTION
    private.automation_communication_release_allowed(uuid)
FROM PUBLIC, anon, authenticated, service_role;


-- Permit publication of validated transactional
-- communication steps. Publication does not activate
-- execution or authorize delivery.

DO $migration$
DECLARE
    v_definition text;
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
        RAISE EXCEPTION
            'Unexpected configuration validator structure';
    END IF;

    EXECUTE replace(
        v_definition,
        v_anchor,
        $replacement$
WHEN 'send_email' THEN
    IF private.automation_communication_template_allowed(
        v_step.configuration,
        'email'
    ) IS NOT TRUE THEN
        RAISE EXCEPTION
            'Invalid or unavailable email template';
    END IF;

WHEN 'send_sms' THEN
    IF private.automation_communication_template_allowed(
        v_step.configuration,
        'sms'
    ) IS NOT TRUE THEN
        RAISE EXCEPTION
            'Invalid or unavailable SMS template';
    END IF;

WHEN 'delay' THEN
$replacement$
    );
END;
$migration$;


REVOKE ALL ON FUNCTION
    private.automation_validate_configuration(uuid)
FROM PUBLIC, anon, authenticated, service_role;


-- Retain the unconditional automated queue guard.
-- No automated draft may enter the delivery queue
-- until release and worker integration are complete.

UPDATE public.automation_settings
SET execution_enabled = false,
    marketing_enabled = false,
    communication_release_enabled = false,
    development_mode = true
WHERE id = 1;

COMMIT;