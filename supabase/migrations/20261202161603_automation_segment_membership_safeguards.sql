BEGIN;

-- =====================================================
-- 1. SEGMENT REFERENTIAL INTEGRITY
-- =====================================================

ALTER TABLE private.automation_schedule_definitions
ADD CONSTRAINT automation_schedule_segment_fk
FOREIGN KEY (segment_id)
REFERENCES public.automation_segments(id)
ON DELETE RESTRICT;

ALTER TABLE private.automation_segment_membership_state
ADD CONSTRAINT automation_membership_segment_fk
FOREIGN KEY (segment_id)
REFERENCES public.automation_segments(id)
ON DELETE RESTRICT;

ALTER TABLE private.automation_segment_entry_receipts
ADD CONSTRAINT automation_entry_segment_fk
FOREIGN KEY (segment_id)
REFERENCES public.automation_segments(id)
ON DELETE RESTRICT;


-- =====================================================
-- 2. REVISION-AWARE MEMBERSHIP TRANSITIONS
-- =====================================================

CREATE FUNCTION private.automation_record_segment_membership(
    p_segment_id uuid,
    p_contact_id uuid,
    p_expected_revision integer,
    p_is_member boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
    v_segment record;
    v_previous record;
    v_now timestamptz := clock_timestamp();
    v_generation bigint;
    v_transition text;
BEGIN
    IF p_segment_id IS NULL
        OR p_contact_id IS NULL
        OR p_expected_revision IS NULL
        OR p_expected_revision < 1
        OR p_is_member IS NULL
    THEN
        RAISE EXCEPTION 'Invalid membership request';
    END IF;

    PERFORM pg_advisory_xact_lock(826106, 2);

    PERFORM 1
    FROM private.automation_extended_controls
    WHERE id = 1
      AND segment_triggers_enabled
    FOR SHARE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'status', 'disabled',
            'entered', false
        );
    END IF;

    SELECT id, revision, status
    INTO v_segment
    FROM public.automation_segments
    WHERE id = p_segment_id
    FOR SHARE;

    IF NOT FOUND
        OR v_segment.status <> 'active'
        OR v_segment.revision <> p_expected_revision
    THEN
        RAISE EXCEPTION 'Segment unavailable or changed'
            USING ERRCODE = '40001';
    END IF;

    PERFORM 1
    FROM public.crm_contacts
    WHERE id = p_contact_id
      AND status = 'active'
    FOR SHARE;

    IF NOT FOUND THEN
        IF p_is_member THEN
            RAISE EXCEPTION 'Contact unavailable';
        END IF;

        PERFORM 1
        FROM public.crm_contacts
        WHERE id = p_contact_id
        FOR SHARE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Contact unavailable';
        END IF;
    END IF;

    SELECT *
    INTO v_previous
    FROM private.automation_segment_membership_state
    WHERE segment_id = p_segment_id
      AND contact_id = p_contact_id
    FOR UPDATE;

    -- Initial observations establish a baseline.
    -- They must not create historical entry events.

    IF NOT FOUND THEN

        INSERT INTO private.automation_segment_membership_state (
            segment_id,
            contact_id,
            configuration_revision,
            is_member,
            membership_generation,
            entered_at,
            exited_at,
            evaluated_at
        )
        VALUES (
            p_segment_id,
            p_contact_id,
            p_expected_revision,
            p_is_member,
            0,
            CASE WHEN p_is_member THEN v_now END,
            NULL,
            v_now
        );

        RETURN jsonb_build_object(
            'status', 'baseline',
            'entered', false,
            'generation', 0
        );

    END IF;

    v_generation := v_previous.membership_generation;

    -- A changed segment configuration establishes
    -- a new baseline instead of enrolling old members.

    IF v_previous.configuration_revision
        <> p_expected_revision
    THEN

        UPDATE private.automation_segment_membership_state
        SET configuration_revision = p_expected_revision,
            is_member = p_is_member,
            entered_at = CASE
                WHEN p_is_member THEN v_now
                ELSE NULL
            END,
            exited_at = NULL,
            evaluated_at = v_now
        WHERE segment_id = p_segment_id
          AND contact_id = p_contact_id;

        RETURN jsonb_build_object(
            'status', 'revision_baseline',
            'entered', false,
            'generation', v_generation
        );

    END IF;

    IF v_previous.is_member = p_is_member THEN

        UPDATE private.automation_segment_membership_state
        SET evaluated_at = v_now
        WHERE segment_id = p_segment_id
          AND contact_id = p_contact_id;

        RETURN jsonb_build_object(
            'status', 'unchanged',
            'entered', false,
            'generation', v_generation
        );

    END IF;

    IF p_is_member THEN
        v_generation := v_generation + 1;
        v_transition := 'entered';
    ELSE
        v_transition := 'exited';
    END IF;

    UPDATE private.automation_segment_membership_state
    SET is_member = p_is_member,
        membership_generation = v_generation,
        entered_at = CASE
            WHEN p_is_member THEN v_now
            ELSE entered_at
        END,
        exited_at = CASE
            WHEN p_is_member THEN NULL
            ELSE v_now
        END,
        evaluated_at = v_now
    WHERE segment_id = p_segment_id
      AND contact_id = p_contact_id;

    RETURN jsonb_build_object(
        'status', v_transition,
        'entered', p_is_member,
        'generation', v_generation
    );
END;
$function$;

REVOKE ALL ON FUNCTION
    private.automation_record_segment_membership(
        uuid, uuid, integer, boolean
    )
FROM PUBLIC, anon, authenticated, service_role;


-- =====================================================
-- 3. IDEMPOTENT SEGMENT ENTRY RECEIPTS
-- =====================================================

CREATE FUNCTION private.automation_prepare_segment_entry(
    p_segment_id uuid,
    p_contact_id uuid,
    p_version_id uuid,
    p_expected_revision integer,
    p_generation bigint
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
    v_membership record;
    v_id uuid;
BEGIN
    IF p_expected_revision IS NULL
        OR p_expected_revision < 1
        OR p_generation IS NULL
        OR p_generation < 1
    THEN
        RAISE EXCEPTION 'Invalid segment entry';
    END IF;

    PERFORM pg_advisory_xact_lock(826106, 2);

    PERFORM 1
    FROM private.automation_extended_controls
    WHERE id = 1
      AND segment_triggers_enabled
    FOR SHARE;

    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    SELECT m.*
    INTO v_membership
    FROM private.automation_segment_membership_state m
    JOIN public.automation_segments s
        ON s.id = m.segment_id
    JOIN public.crm_contacts c
        ON c.id = m.contact_id
    WHERE m.segment_id = p_segment_id
      AND m.contact_id = p_contact_id
      AND m.configuration_revision = p_expected_revision
      AND m.membership_generation = p_generation
      AND m.is_member
      AND s.status = 'active'
      AND s.revision = p_expected_revision
      AND c.status = 'active'
    FOR SHARE OF m, s, c;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Membership changed or unavailable'
            USING ERRCODE = '40001';
    END IF;

    PERFORM 1
    FROM public.automation_workflow_versions v
    JOIN public.automation_workflows w
        ON w.id = v.workflow_id
    WHERE v.id = p_version_id
      AND v.status = 'published'
      AND w.status = 'active'
      AND v.published_at <= v_membership.entered_at
      AND EXISTS (
          SELECT 1
          FROM public.automation_triggers t
          WHERE t.version_id = v.id
            AND t.trigger_type = 'segment_entered'
            AND t.enabled
      )
    FOR SHARE OF v, w;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Eligible workflow unavailable';
    END IF;

    -- Receipt preparation remains disabled until the
    -- exact segment-to-trigger configuration is validated.
    -- Do not infer a workflow's audience from trigger type.

    RAISE EXCEPTION
        'Segment trigger binding requires integration';

    RETURN v_id;
END;
$function$;

REVOKE ALL ON FUNCTION
    private.automation_prepare_segment_entry(
        uuid, uuid, uuid, integer, bigint
    )
FROM PUBLIC, anon, authenticated, service_role;


-- =====================================================
-- 4. SCHEDULE TRIGGER VALIDATION
-- =====================================================

CREATE FUNCTION private.automation_validate_schedule_trigger()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM public.automation_triggers t
        WHERE t.version_id = NEW.version_id
          AND t.trigger_type = 'scheduled'
          AND t.enabled
    ) THEN
        RAISE EXCEPTION
            'Workflow requires an enabled scheduled trigger';
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION
    private.automation_validate_schedule_trigger()
FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER automation_validate_schedule_trigger
BEFORE INSERT OR UPDATE OF version_id
ON private.automation_schedule_definitions
FOR EACH ROW
EXECUTE FUNCTION private.automation_validate_schedule_trigger();


-- =====================================================
-- 5. SEGMENT MEMBERSHIP QUERY INDEXES
-- =====================================================

CREATE INDEX automation_segment_current_members_idx
ON private.automation_segment_membership_state (
    segment_id,
    configuration_revision,
    contact_id
)
WHERE is_member;

CREATE INDEX automation_segment_evaluation_age_idx
ON private.automation_segment_membership_state (
    segment_id,
    evaluated_at,
    contact_id
);

COMMIT;