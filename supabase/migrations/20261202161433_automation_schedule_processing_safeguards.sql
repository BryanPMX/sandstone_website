BEGIN;

-- =====================================================
-- 1. SCHEDULE PREPARATION INDEXES
-- =====================================================

CREATE INDEX automation_schedule_directory_idx
ON private.automation_schedule_definitions (
    created_at DESC,
    id
);

CREATE INDEX analytics_assignment_history_period_idx
ON private.crm_assignment_history (
    occurred_at,
    event_type
);


-- =====================================================
-- 2. BOUNDED SCHEDULE RUN MATERIALIZATION
-- =====================================================

CREATE FUNCTION private.automation_materialize_due_schedules(
    p_limit integer DEFAULT 25
)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
    v_schedule record;
    v_now timestamptz := clock_timestamp();
    v_next timestamptz;
    v_interval interval;
    v_inserted integer;
    v_total integer := 0;
BEGIN
    IF p_limit IS NULL
        OR p_limit NOT BETWEEN 1 AND 100
    THEN
        RAISE EXCEPTION 'Invalid schedule batch size';
    END IF;

    -- Shared lock with schedule preparation and cancellation.
    PERFORM pg_advisory_xact_lock(826106, 1);

    -- Fail closed when scheduling is disabled.
    PERFORM 1
    FROM private.automation_extended_controls
    WHERE id = 1
      AND scheduled_triggers_enabled
    FOR SHARE;

    IF NOT FOUND THEN
        RETURN 0;
    END IF;

    FOR v_schedule IN
        SELECT d.*
        FROM private.automation_schedule_definitions d
        JOIN public.automation_workflow_versions v
            ON v.id = d.version_id
        JOIN public.automation_workflows w
            ON w.id = v.workflow_id
        WHERE d.enabled
          AND d.cancelled_at IS NULL
          AND d.next_run_at <= v_now
          AND d.segment_id IS NULL
          AND (
              d.ends_at IS NULL
              OR d.ends_at >= v_now
          )
          AND v.status = 'published'
          AND w.status = 'active'
        ORDER BY d.next_run_at, d.id
        LIMIT p_limit
        FOR UPDATE OF d SKIP LOCKED
    LOOP
        -- Never accumulate an unlimited backlog.
        -- Overdue occurrences are skipped rather than replayed.
        IF v_schedule.next_run_at >=
            v_now - interval '15 minutes'
        THEN
            INSERT INTO private.automation_schedule_runs (
                schedule_id,
                schedule_revision,
                scheduled_for,
                status
            )
            VALUES (
                v_schedule.id,
                v_schedule.revision,
                v_schedule.next_run_at,
                'pending'
            )
            ON CONFLICT (
                schedule_id,
                scheduled_for
            ) DO NOTHING;

            GET DIAGNOSTICS v_inserted = ROW_COUNT;

            v_total := v_total + v_inserted;
        END IF;

        IF v_schedule.schedule_type = 'once' THEN

            UPDATE private.automation_schedule_definitions
            SET enabled = false,
                updated_at = clock_timestamp()
            WHERE id = v_schedule.id;

        ELSE

            v_interval := make_interval(
                mins => v_schedule.interval_minutes
            );

            v_next :=
                v_schedule.next_run_at
                + v_interval * (
                    floor(
                        extract(epoch FROM (
                            v_now - v_schedule.next_run_at
                        ))
                        / extract(epoch FROM v_interval)
                    ) + 1
                )::double precision;

            UPDATE private.automation_schedule_definitions
            SET next_run_at = v_next,
                enabled = (
                    ends_at IS NULL
                    OR v_next <= ends_at
                ),
                updated_at = clock_timestamp()
            WHERE id = v_schedule.id;

        END IF;
    END LOOP;

    RETURN v_total;
END;
$function$;

-- No application role may invoke this function.
REVOKE ALL ON FUNCTION
    private.automation_materialize_due_schedules(integer)
FROM PUBLIC, anon, authenticated, service_role;


-- =====================================================
-- 3. SCHEDULE EXECUTION RECOVERY FOUNDATION
-- =====================================================

CREATE FUNCTION private.automation_quarantine_stale_schedule_runs(
    p_limit integer DEFAULT 25
)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
    v_count integer;
BEGIN
    IF p_limit IS NULL
        OR p_limit NOT BETWEEN 1 AND 100
    THEN
        RAISE EXCEPTION 'Invalid recovery batch size';
    END IF;

    PERFORM pg_advisory_xact_lock(826106, 1);

    WITH stale AS (
        SELECT id
        FROM private.automation_schedule_runs
        WHERE status = 'processing'
          AND claimed_at <
              clock_timestamp() - interval '15 minutes'
        ORDER BY claimed_at, id
        LIMIT p_limit
        FOR UPDATE SKIP LOCKED
    )
    UPDATE private.automation_schedule_runs r
    SET status = 'uncertain',
        error_code = 'stale_processing_claim'
    FROM stale
    WHERE r.id = stale.id;

    GET DIAGNOSTICS v_count = ROW_COUNT;

    RETURN v_count;
END;
$function$;

REVOKE ALL ON FUNCTION
    private.automation_quarantine_stale_schedule_runs(integer)
FROM PUBLIC, anon, authenticated, service_role;


-- =====================================================
-- 4. SCHEDULE ACTIVATION SAFEGUARD
-- =====================================================

CREATE FUNCTION private.automation_schedule_activation_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
BEGIN
    IF NEW.enabled THEN
        RAISE EXCEPTION
            'Schedule activation is not available during development';
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION
    private.automation_schedule_activation_guard()
FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER automation_schedule_activation_guard
BEFORE INSERT OR UPDATE OF enabled
ON private.automation_schedule_definitions
FOR EACH ROW
EXECUTE FUNCTION private.automation_schedule_activation_guard();


-- =====================================================
-- 5. EXTENDED EXECUTION CONTROL SAFEGUARD
-- =====================================================

ALTER TABLE private.automation_extended_controls
ADD CONSTRAINT automation_extended_development_only
CHECK (
    NOT scheduled_triggers_enabled
    AND NOT segment_triggers_enabled
    AND NOT campaign_execution_enabled
);

COMMIT;