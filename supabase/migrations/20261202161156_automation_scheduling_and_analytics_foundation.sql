BEGIN;

-- =====================================================
-- 1. INDEPENDENT AUTOMATION ACTIVATION CONTROLS
-- =====================================================

CREATE TABLE private.automation_extended_controls (
    id integer PRIMARY KEY CHECK (id = 1),

    scheduled_triggers_enabled boolean
        NOT NULL DEFAULT false,

    segment_triggers_enabled boolean
        NOT NULL DEFAULT false,

    campaign_execution_enabled boolean
        NOT NULL DEFAULT false,

    updated_at timestamptz
        NOT NULL DEFAULT now()
);

INSERT INTO private.automation_extended_controls (id)
VALUES (1);

ALTER TABLE private.automation_extended_controls
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON private.automation_extended_controls
    FROM PUBLIC, anon, authenticated, service_role;


-- =====================================================
-- 2. VERSION-PINNED SCHEDULE DEFINITIONS
-- =====================================================

CREATE TABLE private.automation_schedule_definitions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    version_id uuid NOT NULL
        REFERENCES public.automation_workflow_versions(id)
        ON DELETE CASCADE,

    segment_id uuid,

    schedule_type text NOT NULL
        CHECK (schedule_type IN ('once', 'interval')),

    starts_at timestamptz NOT NULL,

    interval_minutes integer,

    next_run_at timestamptz NOT NULL,

    ends_at timestamptz,

    enabled boolean NOT NULL DEFAULT false,

    revision integer NOT NULL DEFAULT 1
        CHECK (revision > 0),

    created_by uuid
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at timestamptz NOT NULL DEFAULT now(),

    updated_at timestamptz NOT NULL DEFAULT now(),

    CHECK (
        (
            schedule_type = 'once'
            AND interval_minutes IS NULL
        )
        OR
        (
            schedule_type = 'interval'
            AND interval_minutes BETWEEN 15 AND 525600
            AND interval_minutes IS NOT NULL
        )
    ),

    CHECK (next_run_at >= starts_at),

    CHECK (
        ends_at IS NULL
        OR ends_at >= starts_at
    )
);

ALTER TABLE private.automation_schedule_definitions
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON private.automation_schedule_definitions
    FROM PUBLIC, anon, authenticated, service_role;

CREATE INDEX automation_schedule_due_idx
    ON private.automation_schedule_definitions (
        next_run_at,
        id
    )
    WHERE enabled;


-- =====================================================
-- 3. IDEMPOTENT SCHEDULE RUN HISTORY
-- =====================================================

CREATE TABLE private.automation_schedule_runs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    schedule_id uuid NOT NULL
        REFERENCES private.automation_schedule_definitions(id)
        ON DELETE RESTRICT,

    schedule_revision integer NOT NULL,

    scheduled_for timestamptz NOT NULL,

    status text NOT NULL DEFAULT 'pending'
        CHECK (
            status IN (
                'pending',
                'processing',
                'completed',
                'failed',
                'cancelled',
                'uncertain'
            )
        ),

    attempt_count integer NOT NULL DEFAULT 0
        CHECK (attempt_count BETWEEN 0 AND 10),

    claim_id uuid,

    claimed_at timestamptz,

    completed_at timestamptz,

    error_code text,

    created_at timestamptz NOT NULL DEFAULT now(),

    UNIQUE (schedule_id, scheduled_for),

    CHECK (
        error_code IS NULL
        OR char_length(error_code) <= 100
    ),

    CHECK (
        status <> 'processing'
        OR (
            claim_id IS NOT NULL
            AND claimed_at IS NOT NULL
        )
    )
);

ALTER TABLE private.automation_schedule_runs
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON private.automation_schedule_runs
    FROM PUBLIC, anon, authenticated, service_role;

CREATE INDEX automation_schedule_run_status_idx
    ON private.automation_schedule_runs (
        status,
        scheduled_for,
        id
    );


-- =====================================================
-- 4. SEGMENT MEMBERSHIP STATE
-- =====================================================

CREATE TABLE private.automation_segment_membership_state (
    segment_id uuid NOT NULL,

    contact_id uuid NOT NULL
        REFERENCES public.crm_contacts(id)
        ON DELETE CASCADE,

    configuration_revision integer NOT NULL
        CHECK (configuration_revision > 0),

    is_member boolean NOT NULL DEFAULT false,

    membership_generation bigint NOT NULL DEFAULT 0
        CHECK (membership_generation >= 0),

    entered_at timestamptz,

    exited_at timestamptz,

    evaluated_at timestamptz NOT NULL DEFAULT now(),

    PRIMARY KEY (segment_id, contact_id),

    CHECK (
        NOT is_member
        OR entered_at IS NOT NULL
    )
);

ALTER TABLE private.automation_segment_membership_state
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON private.automation_segment_membership_state
    FROM PUBLIC, anon, authenticated, service_role;

CREATE INDEX automation_segment_membership_contact_idx
    ON private.automation_segment_membership_state (
        contact_id,
        segment_id
    );


-- =====================================================
-- 5. SEGMENT ENTRY RECEIPTS
-- =====================================================

CREATE TABLE private.automation_segment_entry_receipts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    segment_id uuid NOT NULL,

    contact_id uuid NOT NULL
        REFERENCES public.crm_contacts(id)
        ON DELETE CASCADE,

    version_id uuid NOT NULL
        REFERENCES public.automation_workflow_versions(id)
        ON DELETE CASCADE,

    membership_generation bigint NOT NULL
        CHECK (membership_generation > 0),

    configuration_revision integer NOT NULL
        CHECK (configuration_revision > 0),

    entered_at timestamptz NOT NULL,

    enrollment_id uuid
        REFERENCES public.automation_enrollments(id)
        ON DELETE SET NULL,

    status text NOT NULL DEFAULT 'pending'
        CHECK (
            status IN (
                'pending',
                'processed',
                'skipped',
                'failed',
                'cancelled'
            )
        ),

    created_at timestamptz NOT NULL DEFAULT now(),

    UNIQUE (
        segment_id,
        contact_id,
        version_id,
        configuration_revision,
        membership_generation
    )
);

ALTER TABLE private.automation_segment_entry_receipts
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON private.automation_segment_entry_receipts
    FROM PUBLIC, anon, authenticated, service_role;

CREATE INDEX automation_segment_entry_pending_idx
    ON private.automation_segment_entry_receipts (
        entered_at,
        id
    )
    WHERE status = 'pending';


-- =====================================================
-- 6. HISTORICAL CONTACT ASSIGNMENT CAPTURE
-- =====================================================

CREATE TABLE private.crm_assignment_history (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    contact_id uuid NOT NULL
        REFERENCES public.crm_contacts(id)
        ON DELETE CASCADE,

    previous_agent_id uuid,

    assigned_agent_id uuid,

    changed_by uuid,

    event_type text NOT NULL
        CHECK (
            event_type IN (
                'contact_created',
                'assignment_changed'
            )
        ),

    occurred_at timestamptz NOT NULL
        DEFAULT clock_timestamp()
);

ALTER TABLE private.crm_assignment_history
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON private.crm_assignment_history
    FROM PUBLIC, anon, authenticated, service_role;

CREATE INDEX crm_assignment_history_contact_time_idx
    ON private.crm_assignment_history (
        contact_id,
        occurred_at DESC,
        id
    );

CREATE INDEX crm_assignment_history_agent_time_idx
    ON private.crm_assignment_history (
        assigned_agent_id,
        occurred_at
    );


CREATE FUNCTION private.crm_capture_assignment_history()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
    IF TG_OP = 'INSERT' THEN

        INSERT INTO private.crm_assignment_history (
            contact_id,
            previous_agent_id,
            assigned_agent_id,
            changed_by,
            event_type
        )
        VALUES (
            NEW.id,
            NULL,
            NEW.assigned_agent_id,
            auth.uid(),
            'contact_created'
        );

    ELSIF OLD.assigned_agent_id
        IS DISTINCT FROM NEW.assigned_agent_id THEN

        INSERT INTO private.crm_assignment_history (
            contact_id,
            previous_agent_id,
            assigned_agent_id,
            changed_by,
            event_type
        )
        VALUES (
            NEW.id,
            OLD.assigned_agent_id,
            NEW.assigned_agent_id,
            auth.uid(),
            'assignment_changed'
        );

    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION
    private.crm_capture_assignment_history()
    FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER crm_capture_assignment_history
AFTER INSERT OR UPDATE OF assigned_agent_id
ON public.crm_contacts
FOR EACH ROW
EXECUTE FUNCTION private.crm_capture_assignment_history();


-- =====================================================
-- 7. FINANCIAL REPORTING CONSISTENCY
-- =====================================================

DO $block$
DECLARE
    v_definition text;

    v_old text :=
        'WHERE t.actual_close_date BETWEEN p_start AND p_end';

    v_new text :=
        'WHERE t.status = ''closed'' AND t.actual_close_date BETWEEN p_start AND p_end';

    v_matches integer;
BEGIN
    SELECT pg_get_functiondef(
        'private.analytics_overview(date,date,text,uuid)'::regprocedure
    )
    INTO v_definition;

    v_matches := (
        length(v_definition)
        - length(replace(v_definition, v_old, ''))
    ) / length(v_old);

    IF v_matches <> 1 THEN
        RAISE EXCEPTION
            'Analytics financial reporting anchor changed';
    END IF;

    EXECUTE replace(
        v_definition,
        v_old,
        v_new
    );
END;
$block$;


-- =====================================================
-- 8. HISTORICAL ATTRIBUTION COVERAGE BOUNDARY
-- =====================================================

CREATE TABLE private.analytics_history_coverage (
    id integer PRIMARY KEY CHECK (id = 1),

    assignment_capture_started_at timestamptz
        NOT NULL DEFAULT clock_timestamp()
);

INSERT INTO private.analytics_history_coverage (id)
VALUES (1);

ALTER TABLE private.analytics_history_coverage
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON private.analytics_history_coverage
    FROM PUBLIC, anon, authenticated, service_role;


-- =====================================================
-- 9. OWNER-ONLY ASSIGNMENT CHANGE REPORT
-- =====================================================

CREATE FUNCTION private.analytics_assignment_changes(
    p_start date,
    p_end date
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_start timestamptz;
    v_end timestamptz;
    v_coverage timestamptz;
    v_result jsonb;
BEGIN
    IF auth.uid() IS NULL
        OR NOT coalesce(
            private.is_owner_administrator(),
            false
        )
    THEN
        RAISE EXCEPTION 'Owner access required'
            USING ERRCODE = '42501';
    END IF;

    PERFORM private.analytics_validate_period(
        p_start,
        p_end
    );

    v_start :=
        p_start::timestamp
        AT TIME ZONE 'America/Denver';

    v_end :=
        (p_end + 1)::timestamp
        AT TIME ZONE 'America/Denver';

    SELECT assignment_capture_started_at
    INTO STRICT v_coverage
    FROM private.analytics_history_coverage
    WHERE id = 1;

    SELECT jsonb_build_object(
        'start', p_start,
        'end', p_end,
        'captureStartedAt', v_coverage,

        'completePeriod',
            v_start >= v_coverage
            AND v_end <= now(),

        'assignmentChanges',
            count(*) FILTER (
                WHERE event_type = 'assignment_changed'
            ),

        'newContactsCaptured',
            count(*) FILTER (
                WHERE event_type = 'contact_created'
            ),

        'reassignments',
            count(*) FILTER (
                WHERE event_type = 'assignment_changed'
                  AND previous_agent_id IS NOT NULL
                  AND assigned_agent_id IS NOT NULL
            ),

        'assignments',
            count(*) FILTER (
                WHERE event_type = 'assignment_changed'
                  AND previous_agent_id IS NULL
                  AND assigned_agent_id IS NOT NULL
            ),

        'unassignments',
            count(*) FILTER (
                WHERE event_type = 'assignment_changed'
                  AND previous_agent_id IS NOT NULL
                  AND assigned_agent_id IS NULL
            )
    )
    INTO v_result
    FROM private.crm_assignment_history
    WHERE occurred_at >= v_start
      AND occurred_at < v_end;

    RETURN v_result;
END;
$function$;

CREATE FUNCTION public.analytics_assignment_changes(
    p_start date,
    p_end date
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.analytics_assignment_changes(
        p_start,
        p_end
    );
$function$;

REVOKE ALL ON FUNCTION
    private.analytics_assignment_changes(date, date)
    FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.analytics_assignment_changes(date, date)
    FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    private.analytics_assignment_changes(date, date)
    TO authenticated;

GRANT EXECUTE ON FUNCTION
    public.analytics_assignment_changes(date, date)
    TO authenticated;

COMMIT;