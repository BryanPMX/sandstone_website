BEGIN;

CREATE FUNCTION private.automation_prepare_schedule(
    p_version_id uuid,
    p_schedule_type text,
    p_starts_at timestamptz,
    p_interval_minutes integer
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_id uuid;
BEGIN
    PERFORM private.automation_require_owner();

    IF NOT coalesce(private.account_access_allowed(), false) THEN
        RAISE EXCEPTION 'Account access required'
            USING ERRCODE = '42501';
    END IF;

    IF p_starts_at IS NULL
        OR NOT isfinite(p_starts_at)
        OR p_starts_at <= now()
        OR p_starts_at > now() + interval '1 year'
    THEN
        RAISE EXCEPTION 'Invalid schedule start';
    END IF;

    IF p_schedule_type IS NULL
        OR p_schedule_type NOT IN ('once', 'interval')
        OR (
            p_schedule_type = 'once'
            AND p_interval_minutes IS NOT NULL
        )
        OR (
            p_schedule_type = 'interval'
            AND (
                p_interval_minutes IS NULL
                OR p_interval_minutes NOT BETWEEN 15 AND 525600
            )
        )
    THEN
        RAISE EXCEPTION 'Invalid schedule configuration';
    END IF;

    PERFORM pg_advisory_xact_lock(826106, 1);

    PERFORM 1
    FROM public.automation_workflow_versions v
    JOIN public.automation_workflows w
        ON w.id = v.workflow_id
    WHERE v.id = p_version_id
      AND v.status = 'published'
      AND w.status IN ('paused', 'active')
    FOR SHARE OF v, w;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Published workflow unavailable';
    END IF;

    INSERT INTO private.automation_schedule_definitions (
        version_id,
        schedule_type,
        starts_at,
        interval_minutes,
        next_run_at,
        enabled,
        created_by
    )
    VALUES (
        p_version_id,
        p_schedule_type,
        p_starts_at,
        p_interval_minutes,
        p_starts_at,
        false,
        auth.uid()
    )
    RETURNING id INTO v_id;

    RETURN v_id;
END;
$function$;


ALTER TABLE private.automation_schedule_definitions
    ADD COLUMN cancelled_at timestamptz,
    ADD COLUMN cancelled_by uuid
        REFERENCES auth.users(id)
        ON DELETE SET NULL;

ALTER TABLE private.automation_schedule_definitions
    ADD CONSTRAINT automation_schedule_cancelled_disabled
    CHECK (cancelled_at IS NULL OR NOT enabled);


CREATE FUNCTION private.automation_cancel_schedule(
    p_id uuid,
    p_expected_revision integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
    PERFORM private.automation_require_owner();

    IF NOT coalesce(private.account_access_allowed(), false) THEN
        RAISE EXCEPTION 'Account access required'
            USING ERRCODE = '42501';
    END IF;

    PERFORM pg_advisory_xact_lock(826106, 1);

    PERFORM 1
    FROM private.automation_schedule_definitions
    WHERE id = p_id
      AND revision = p_expected_revision
      AND cancelled_at IS NULL
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Schedule unavailable or changed'
            USING ERRCODE = '40001';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM private.automation_schedule_runs
        WHERE schedule_id = p_id
          AND status IN ('processing', 'uncertain')
    ) THEN
        RAISE EXCEPTION 'Unresolved schedule execution';
    END IF;

    UPDATE private.automation_schedule_definitions
    SET enabled = false,
        cancelled_at = clock_timestamp(),
        cancelled_by = auth.uid(),
        updated_at = clock_timestamp(),
        revision = revision + 1
    WHERE id = p_id;

    UPDATE private.automation_schedule_runs
    SET status = 'cancelled',
        completed_at = clock_timestamp()
    WHERE schedule_id = p_id
      AND status = 'pending';
END;
$function$;


CREATE FUNCTION private.automation_list_schedules(
    p_page integer
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_result jsonb;
BEGIN
    PERFORM private.automation_require_owner();

    IF NOT coalesce(private.account_access_allowed(), false) THEN
        RAISE EXCEPTION 'Account access required'
            USING ERRCODE = '42501';
    END IF;

    IF p_page IS NULL OR p_page NOT BETWEEN 1 AND 10000 THEN
        RAISE EXCEPTION 'Invalid page';
    END IF;

    SELECT jsonb_build_object(
        'total', (
            SELECT count(*)
            FROM private.automation_schedule_definitions
        ),
        'items', coalesce((
            SELECT jsonb_agg(to_jsonb(s)
                ORDER BY s.created_at DESC, s.id)
            FROM (
                SELECT
                    d.id,
                    d.version_id,
                    d.schedule_type,
                    d.starts_at,
                    d.interval_minutes,
                    d.next_run_at,
                    d.enabled,
                    d.revision,
                    d.cancelled_at,
                    d.created_at,
                    v.workflow_id,
                    v.version_number
                FROM private.automation_schedule_definitions d
                JOIN public.automation_workflow_versions v
                    ON v.id = d.version_id
                ORDER BY d.created_at DESC, d.id
                LIMIT 50
                OFFSET ((p_page - 1) * 50)
            ) s
        ), '[]'::jsonb)
    )
    INTO v_result;

    RETURN v_result;
END;
$function$;


CREATE FUNCTION public.automation_prepare_schedule(
    p_version_id uuid,
    p_schedule_type text,
    p_starts_at timestamptz,
    p_interval_minutes integer
)
RETURNS uuid
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.automation_prepare_schedule(
        p_version_id,
        p_schedule_type,
        p_starts_at,
        p_interval_minutes
    );
$function$;


CREATE FUNCTION public.automation_cancel_schedule(
    p_id uuid,
    p_expected_revision integer
)
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.automation_cancel_schedule(
        p_id,
        p_expected_revision
    );
$function$;


CREATE FUNCTION public.automation_list_schedules(
    p_page integer
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.automation_list_schedules(p_page);
$function$;


REVOKE ALL ON FUNCTION
    private.automation_prepare_schedule(uuid,text,timestamptz,integer),
    public.automation_prepare_schedule(uuid,text,timestamptz,integer),
    private.automation_cancel_schedule(uuid,integer),
    public.automation_cancel_schedule(uuid,integer),
    private.automation_list_schedules(integer),
    public.automation_list_schedules(integer)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    private.automation_prepare_schedule(uuid,text,timestamptz,integer),
    public.automation_prepare_schedule(uuid,text,timestamptz,integer),
    private.automation_cancel_schedule(uuid,integer),
    public.automation_cancel_schedule(uuid,integer),
    private.automation_list_schedules(integer),
    public.automation_list_schedules(integer)
TO authenticated;

COMMIT;