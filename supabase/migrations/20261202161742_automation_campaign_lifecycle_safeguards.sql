BEGIN;

-- =====================================================
-- 1. CAMPAIGN SCHEDULING FOUNDATION
-- =====================================================

CREATE TABLE private.automation_campaign_schedules (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    campaign_id uuid NOT NULL
        REFERENCES public.automation_campaigns(id)
        ON DELETE RESTRICT,

    snapshot_id uuid NOT NULL
        REFERENCES public.automation_campaign_snapshots(id)
        ON DELETE RESTRICT,

    campaign_revision integer NOT NULL
        CHECK (campaign_revision > 0),

    segment_revision integer NOT NULL
        CHECK (segment_revision > 0),

    scheduled_at timestamptz NOT NULL,

    status text NOT NULL DEFAULT 'prepared'
        CHECK (status IN ('prepared', 'cancelled', 'invalidated')),

    revision integer NOT NULL DEFAULT 1
        CHECK (revision > 0),

    created_by uuid
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at timestamptz NOT NULL DEFAULT now(),

    cancelled_by uuid
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    completed_at timestamptz,

    reason text,

    CHECK (isfinite(scheduled_at)),

    CHECK (
        reason IS NULL
        OR char_length(reason) BETWEEN 3 AND 500
    ),

    CHECK (
        (status = 'prepared' AND completed_at IS NULL)
        OR
        (status <> 'prepared' AND completed_at IS NOT NULL)
    )
);

ALTER TABLE private.automation_campaign_schedules
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON private.automation_campaign_schedules
FROM PUBLIC, anon, authenticated, service_role;

CREATE UNIQUE INDEX automation_campaign_one_prepared_schedule_idx
ON private.automation_campaign_schedules(campaign_id)
WHERE status = 'prepared';

CREATE INDEX automation_campaign_schedule_directory_idx
ON private.automation_campaign_schedules(
    created_at DESC,
    id
);


-- =====================================================
-- 2. OWNER-AUTHORIZED CAMPAIGN SCHEDULE PREPARATION
-- =====================================================

CREATE FUNCTION private.automation_prepare_campaign_schedule(
    p_campaign_id uuid,
    p_snapshot_id uuid,
    p_expected_revision integer,
    p_scheduled_at timestamptz
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_campaign record;
    v_segment_revision integer;
    v_id uuid;
BEGIN
    PERFORM private.automation_require_owner();

    IF NOT coalesce(private.account_access_allowed(), false) THEN
        RAISE EXCEPTION 'Account access required'
            USING ERRCODE = '42501';
    END IF;

    IF p_campaign_id IS NULL
        OR p_snapshot_id IS NULL
        OR p_expected_revision IS NULL
        OR p_expected_revision < 1
        OR p_scheduled_at IS NULL
        OR NOT isfinite(p_scheduled_at)
        OR p_scheduled_at <= now()
        OR p_scheduled_at > now() + interval '1 year'
    THEN
        RAISE EXCEPTION 'Invalid campaign schedule';
    END IF;

    SELECT id, status, revision, segment_id
    INTO v_campaign
    FROM public.automation_campaigns
    WHERE id = p_campaign_id
    FOR UPDATE;

    IF NOT FOUND
        OR v_campaign.status <> 'prepared'
        OR v_campaign.revision <> p_expected_revision
    THEN
        RAISE EXCEPTION 'Campaign unavailable or changed'
            USING ERRCODE = '40001';
    END IF;

    SELECT revision
    INTO v_segment_revision
    FROM public.automation_segments
    WHERE id = v_campaign.segment_id
      AND status = 'active'
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Active segment required';
    END IF;

    PERFORM 1
    FROM public.automation_campaign_snapshots
    WHERE id = p_snapshot_id
      AND campaign_id = p_campaign_id
      AND eligible_count > 0
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Eligible recipient snapshot required';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.automation_campaign_snapshots
        WHERE campaign_id = p_campaign_id
          AND campaign_revision > (
              SELECT campaign_revision
              FROM public.automation_campaign_snapshots
              WHERE id = p_snapshot_id
          )
    ) THEN
        RAISE EXCEPTION 'A newer campaign snapshot exists';
    END IF;

    INSERT INTO private.automation_campaign_schedules (
        campaign_id,
        snapshot_id,
        campaign_revision,
        segment_revision,
        scheduled_at,
        created_by
    )
    VALUES (
        p_campaign_id,
        p_snapshot_id,
        p_expected_revision,
        v_segment_revision,
        p_scheduled_at,
        auth.uid()
    )
    RETURNING id INTO v_id;

    PERFORM private.automation_audit(
        NULL,
        NULL,
        'campaign_schedule_prepared',
        'campaign',
        p_campaign_id::text,
        jsonb_build_object(
            'schedule_id', v_id,
            'snapshot_id', p_snapshot_id
        )
    );

    RETURN v_id;
END;
$function$;


-- =====================================================
-- 3. REVISION-AWARE SCHEDULE CANCELLATION
-- =====================================================

CREATE FUNCTION private.automation_cancel_campaign_schedule(
    p_schedule_id uuid,
    p_expected_revision integer,
    p_reason text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_campaign_id uuid;
    v_reason text := btrim(p_reason);
BEGIN
    PERFORM private.automation_require_owner();

    IF NOT coalesce(private.account_access_allowed(), false) THEN
        RAISE EXCEPTION 'Account access required'
            USING ERRCODE = '42501';
    END IF;

    IF p_schedule_id IS NULL
        OR p_expected_revision IS NULL
        OR p_expected_revision < 1
        OR v_reason IS NULL
        OR char_length(v_reason) NOT BETWEEN 3 AND 500
    THEN
        RAISE EXCEPTION 'Invalid cancellation request';
    END IF;

    SELECT campaign_id
    INTO v_campaign_id
    FROM private.automation_campaign_schedules
    WHERE id = p_schedule_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Schedule unavailable';
    END IF;

    -- Maintain campaign-before-schedule lock ordering.
    PERFORM 1
    FROM public.automation_campaigns
    WHERE id = v_campaign_id
    FOR UPDATE;

    UPDATE private.automation_campaign_schedules
    SET status = 'cancelled',
        revision = revision + 1,
        cancelled_by = auth.uid(),
        completed_at = clock_timestamp(),
        reason = v_reason
    WHERE id = p_schedule_id
      AND revision = p_expected_revision
      AND status = 'prepared';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Schedule unavailable or changed'
            USING ERRCODE = '40001';
    END IF;

    PERFORM private.automation_audit(
        NULL,
        NULL,
        'campaign_schedule_cancelled',
        'campaign',
        v_campaign_id::text,
        jsonb_build_object(
            'schedule_id', p_schedule_id
        )
    );
END;
$function$;


-- =====================================================
-- 4. CAMPAIGN CHANGE INVALIDATION
-- =====================================================

CREATE FUNCTION private.automation_invalidate_campaign_schedule()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
    IF OLD.revision IS DISTINCT FROM NEW.revision
        OR OLD.status IS DISTINCT FROM NEW.status
        OR OLD.segment_id IS DISTINCT FROM NEW.segment_id
    THEN

        UPDATE private.automation_campaign_schedules
        SET status = 'invalidated',
            revision = revision + 1,
            completed_at = clock_timestamp(),
            reason = 'Campaign configuration changed'
        WHERE campaign_id = NEW.id
          AND status = 'prepared';

    END IF;

    RETURN NEW;
END;
$function$;

CREATE TRIGGER automation_invalidate_campaign_schedule
AFTER UPDATE OF revision, status, segment_id
ON public.automation_campaigns
FOR EACH ROW
EXECUTE FUNCTION private.automation_invalidate_campaign_schedule();


-- =====================================================
-- 5. SEGMENT CHANGE INVALIDATION
-- =====================================================

CREATE FUNCTION private.automation_invalidate_segment_campaign_schedules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
    IF OLD.revision IS DISTINCT FROM NEW.revision
        OR OLD.status IS DISTINCT FROM NEW.status
    THEN

        UPDATE private.automation_campaign_schedules s
        SET status = 'invalidated',
            revision = s.revision + 1,
            completed_at = clock_timestamp(),
            reason = 'Segment configuration changed'
        WHERE s.status = 'prepared'
          AND EXISTS (
              SELECT 1
              FROM public.automation_campaigns c
              WHERE c.id = s.campaign_id
                AND c.segment_id = NEW.id
          );

    END IF;

    RETURN NEW;
END;
$function$;

CREATE TRIGGER automation_invalidate_segment_campaign_schedules
AFTER UPDATE OF revision, status
ON public.automation_segments
FOR EACH ROW
EXECUTE FUNCTION private.automation_invalidate_segment_campaign_schedules();


-- =====================================================
-- 6. OWNER-ONLY CAMPAIGN PREPARATION ANALYTICS
-- =====================================================

CREATE FUNCTION private.analytics_campaign_preparation(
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
    v_result jsonb;
BEGIN
    IF auth.uid() IS NULL
        OR NOT coalesce(
            private.is_owner_administrator(),
            false
        )
        OR NOT coalesce(
            private.account_access_allowed(),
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

    SELECT jsonb_build_object(
        'start', p_start,
        'end', p_end,

        'schedulesCreated', count(*),

        'preparedSchedules',
            count(*) FILTER (
                WHERE status = 'prepared'
            ),

        'cancelledSchedules',
            count(*) FILTER (
                WHERE status = 'cancelled'
            ),

        'invalidatedSchedules',
            count(*) FILTER (
                WHERE status = 'invalidated'
            ),

        'overduePreparedSchedules',
            count(*) FILTER (
                WHERE status = 'prepared'
                  AND scheduled_at <= now()
            )
    )
    INTO v_result
    FROM private.automation_campaign_schedules
    WHERE created_at >= v_start
      AND created_at < v_end;

    RETURN v_result;
END;
$function$;

CREATE FUNCTION public.analytics_campaign_preparation(
    p_start date,
    p_end date
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.analytics_campaign_preparation(
        p_start,
        p_end
    );
$function$;


-- =====================================================
-- 7. FUNCTION ACCESS RESTRICTIONS
-- =====================================================

REVOKE ALL ON FUNCTION
    private.automation_prepare_campaign_schedule(
        uuid, uuid, integer, timestamptz
    ),
    private.automation_cancel_campaign_schedule(
        uuid, integer, text
    ),
    private.automation_invalidate_campaign_schedule(),
    private.automation_invalidate_segment_campaign_schedules(),
    private.analytics_campaign_preparation(date, date),
    public.analytics_campaign_preparation(date, date)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    private.analytics_campaign_preparation(date, date),
    public.analytics_campaign_preparation(date, date)
TO authenticated;

-- Campaign schedule mutation functions remain ungranted
-- until snapshot revision integration is completed.

COMMIT;