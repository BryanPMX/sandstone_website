BEGIN;

CREATE FUNCTION private.automation_save_segment(
    p_id uuid,
    p_expected_revision integer,
    p_name text,
    p_description text,
    p_configuration jsonb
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

    IF p_name IS NULL
       OR char_length(btrim(p_name)) NOT BETWEEN 1 AND 150
       OR char_length(coalesce(p_description,'')) > 5000
       OR private.automation_segment_valid(
           p_configuration
       ) IS NOT TRUE
    THEN
        RAISE EXCEPTION 'Invalid segment configuration';
    END IF;

    IF p_id IS NULL THEN
        INSERT INTO public.automation_segments (
            name,
            description,
            configuration,
            created_by,
            updated_by
        )
        VALUES (
            btrim(p_name),
            nullif(btrim(p_description),''),
            p_configuration,
            auth.uid(),
            auth.uid()
        )
        RETURNING id INTO v_id;
    ELSE
        UPDATE public.automation_segments
        SET name = btrim(p_name),
            description = nullif(btrim(p_description),''),
            configuration = p_configuration,
            revision = revision + 1,
            updated_by = auth.uid()
        WHERE id = p_id
          AND revision = p_expected_revision
          AND status = 'active'
        RETURNING id INTO v_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION
                'Segment unavailable or revision changed';
        END IF;
    END IF;

    PERFORM private.automation_audit(
        NULL,
        NULL,
        'segment_saved',
        'segment',
        v_id::text,
        '{}'::jsonb
    );

    RETURN v_id;
END;
$function$;


CREATE FUNCTION private.automation_archive_segment(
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

    PERFORM 1
    FROM public.automation_segments
    WHERE id = p_id
      AND status = 'active'
      AND revision = p_expected_revision
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Segment unavailable or revision changed';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.automation_campaigns
        WHERE segment_id = p_id
          AND status IN ('draft','prepared')
    ) THEN
        RAISE EXCEPTION
            'Segment is used by an unfinished campaign';
    END IF;

    UPDATE public.automation_segments
    SET status = 'archived',
        archived_at = now(),
        revision = revision + 1,
        updated_by = auth.uid()
    WHERE id = p_id;

    PERFORM private.automation_audit(
        NULL,
        NULL,
        'segment_archived',
        'segment',
        p_id::text,
        '{}'::jsonb
    );
END;
$function$;


CREATE FUNCTION private.automation_save_campaign(
    p_id uuid,
    p_expected_revision integer,
    p_name text,
    p_description text,
    p_segment_id uuid,
    p_channel text,
    p_template_id uuid,
    p_template_version integer,
    p_scheduled_at timestamptz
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

    IF p_name IS NULL
       OR char_length(btrim(p_name)) NOT BETWEEN 1 AND 150
       OR char_length(coalesce(p_description,'')) > 5000
       OR p_channel IS NULL
       OR p_channel NOT IN ('email','sms')
       OR p_template_version IS NULL
       OR p_template_version < 1
    THEN
        RAISE EXCEPTION 'Invalid campaign configuration';
    END IF;

    IF p_scheduled_at IS NOT NULL
       AND (
           p_scheduled_at < now()
           OR p_scheduled_at > now() + interval '365 days'
       )
    THEN
        RAISE EXCEPTION 'Invalid campaign schedule';
    END IF;

    PERFORM 1
    FROM public.automation_segments
    WHERE id = p_segment_id
      AND status = 'active'
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Active segment required';
    END IF;

    PERFORM 1
    FROM public.communication_templates
    WHERE id = p_template_id
      AND version = p_template_version
      AND channel = p_channel
      AND purpose = 'marketing'
      AND active
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Active marketing template required';
    END IF;

    IF p_id IS NULL THEN
        INSERT INTO public.automation_campaigns (
            name,
            description,
            segment_id,
            channel,
            template_id,
            template_version,
            scheduled_at,
            created_by,
            updated_by
        )
        VALUES (
            btrim(p_name),
            nullif(btrim(p_description),''),
            p_segment_id,
            p_channel,
            p_template_id,
            p_template_version,
            p_scheduled_at,
            auth.uid(),
            auth.uid()
        )
        RETURNING id INTO v_id;
    ELSE
        UPDATE public.automation_campaigns
        SET name = btrim(p_name),
            description = nullif(btrim(p_description),''),
            segment_id = p_segment_id,
            channel = p_channel,
            template_id = p_template_id,
            template_version = p_template_version,
            scheduled_at = p_scheduled_at,
            revision = revision + 1,
            updated_by = auth.uid()
        WHERE id = p_id
          AND revision = p_expected_revision
          AND status = 'draft'
        RETURNING id INTO v_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION
                'Campaign unavailable or revision changed';
        END IF;
    END IF;

    PERFORM private.automation_audit(
        NULL,
        NULL,
        'campaign_saved',
        'campaign',
        v_id::text,
        '{}'::jsonb
    );

    RETURN v_id;
END;
$function$;


-- Preserve campaign content independently of later
-- template edits. No message is created or queued.

ALTER TABLE public.automation_campaign_snapshots
ADD COLUMN template_subject text,
ADD COLUMN template_body text,
ADD COLUMN template_variables jsonb;


CREATE FUNCTION private.automation_prepare_campaign(
    p_id uuid,
    p_expected_revision integer
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_campaign public.automation_campaigns%ROWTYPE;
    v_segment public.automation_segments%ROWTYPE;
    v_template public.communication_templates%ROWTYPE;
    v_snapshot_id uuid;
    v_matched integer;
    v_eligible integer;
BEGIN
    PERFORM private.automation_require_owner();

    PERFORM pg_advisory_xact_lock(826106,2);

    SELECT *
    INTO v_campaign
    FROM public.automation_campaigns
    WHERE id = p_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Campaign unavailable';
    END IF;

    SELECT *
    INTO v_segment
    FROM public.automation_segments
    WHERE id = v_campaign.segment_id
      AND status = 'active'
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Active segment required';
    END IF;

    SELECT *
    INTO v_campaign
    FROM public.automation_campaigns
    WHERE id = p_id
      AND segment_id = v_segment.id
      AND revision = p_expected_revision
      AND status = 'draft'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Campaign unavailable or revision changed';
    END IF;

    SELECT *
    INTO v_template
    FROM public.communication_templates
    WHERE id = v_campaign.template_id
      AND version = v_campaign.template_version
      AND channel = v_campaign.channel
      AND purpose = 'marketing'
      AND active
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Campaign template changed';
    END IF;

    IF nullif(btrim(v_template.body),'') IS NULL
       OR (
           v_campaign.channel = 'email'
           AND nullif(btrim(v_template.subject),'') IS NULL
       )
    THEN
        RAISE EXCEPTION 'Incomplete campaign template';
    END IF;

    INSERT INTO public.automation_campaign_snapshots (
        campaign_id,
        campaign_revision,
        segment_revision,
        segment_configuration,
        template_version,
        template_subject,
        template_body,
        template_variables,
        created_by
    )
    VALUES (
        v_campaign.id,
        v_campaign.revision,
        v_segment.revision,
        v_segment.configuration,
        v_template.version,
        v_template.subject,
        v_template.body,
        v_template.variables,
        auth.uid()
    )
    RETURNING id INTO v_snapshot_id;

    WITH audience AS MATERIALIZED (
        SELECT
            c.id,
            c.created_at,
            CASE
                WHEN v_campaign.channel = 'email'
                THEN c.email
                ELSE c.phone
            END AS raw_destination,
            private.automation_campaign_eligibility(
                c.id,
                v_campaign.channel
            ) AS eligibility
        FROM public.crm_contacts c
        WHERE c.archived_at IS NULL
          AND private.automation_segment_matches(
              v_segment.configuration,
              c.id
          )
    ),
    normalized AS MATERIALIZED (
        SELECT
            id,
            created_at,
            eligibility,
            CASE
                WHEN eligibility = 'eligible'
                THEN private.communication_normalize_destination(
                    v_campaign.channel,
                    raw_destination
                )
                ELSE NULL
            END AS destination
        FROM audience
    ),
    ranked AS (
        SELECT
            id,
            eligibility,
            row_number() OVER (
                PARTITION BY eligibility,destination
                ORDER BY created_at,id
            ) AS destination_rank
        FROM normalized
    )
    INSERT INTO public.automation_campaign_recipients (
        snapshot_id,
        contact_id,
        status,
        exclusion_reason
    )
    SELECT
        v_snapshot_id,
        id,
        CASE
            WHEN eligibility = 'eligible'
                 AND destination_rank = 1
            THEN 'eligible'
            ELSE 'excluded'
        END,
        CASE
            WHEN eligibility <> 'eligible'
            THEN eligibility
            WHEN destination_rank > 1
            THEN 'duplicate_destination'
            ELSE NULL
        END
    FROM ranked;

    SELECT
        count(*)::integer,
        count(*) FILTER (
            WHERE status = 'eligible'
        )::integer
    INTO v_matched,v_eligible
    FROM public.automation_campaign_recipients
    WHERE snapshot_id = v_snapshot_id;

    IF v_matched > 10000 THEN
        RAISE EXCEPTION
            'Campaign exceeds preparation limit of 10000 contacts';
    END IF;

    UPDATE public.automation_campaign_snapshots
    SET matched_count = v_matched,
        eligible_count = v_eligible
    WHERE id = v_snapshot_id;

    UPDATE public.automation_campaigns
    SET status = 'prepared',
        prepared_at = now(),
        revision = revision + 1,
        updated_by = auth.uid()
    WHERE id = p_id;

    PERFORM private.automation_audit(
        NULL,
        NULL,
        'campaign_prepared',
        'campaign',
        p_id::text,
        jsonb_build_object(
            'snapshot_id',v_snapshot_id,
            'matched',v_matched,
            'eligible',v_eligible
        )
    );

    RETURN v_snapshot_id;
END;
$function$;


CREATE FUNCTION private.automation_cancel_campaign(
    p_id uuid,
    p_expected_revision integer,
    p_reason text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
    PERFORM private.automation_require_owner();

    IF p_reason IS NULL
       OR char_length(btrim(p_reason)) NOT BETWEEN 3 AND 500
    THEN
        RAISE EXCEPTION 'Cancellation reason required';
    END IF;

    UPDATE public.automation_campaigns
    SET status = 'cancelled',
        cancelled_at = now(),
        revision = revision + 1,
        updated_by = auth.uid()
    WHERE id = p_id
      AND revision = p_expected_revision
      AND status IN ('draft','prepared');

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Campaign unavailable or revision changed';
    END IF;

    UPDATE public.automation_campaign_recipients r
    SET status = 'cancelled'
    FROM public.automation_campaign_snapshots s
    WHERE r.snapshot_id = s.id
      AND s.campaign_id = p_id
      AND r.status = 'eligible';

    PERFORM private.automation_audit(
        NULL,
        NULL,
        'campaign_cancelled',
        'campaign',
        p_id::text,
        jsonb_build_object(
            'reason',btrim(p_reason)
        )
    );
END;
$function$;


CREATE FUNCTION private.automation_archive_campaign(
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

    UPDATE public.automation_campaigns
    SET status = 'archived',
        archived_at = now(),
        revision = revision + 1,
        updated_by = auth.uid()
    WHERE id = p_id
      AND revision = p_expected_revision
      AND status = 'cancelled';

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Cancelled campaign required';
    END IF;

    PERFORM private.automation_audit(
        NULL,
        NULL,
        'campaign_archived',
        'campaign',
        p_id::text,
        '{}'::jsonb
    );
END;
$function$;


-- Public invoker wrappers.

CREATE FUNCTION public.automation_save_segment(
    p_id uuid,
    p_expected_revision integer,
    p_name text,
    p_description text,
    p_configuration jsonb
)
RETURNS uuid
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.automation_save_segment(
        p_id,
        p_expected_revision,
        p_name,
        p_description,
        p_configuration
    );
$function$;


CREATE FUNCTION public.automation_archive_segment(
    p_id uuid,
    p_expected_revision integer
)
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.automation_archive_segment(
        p_id,
        p_expected_revision
    );
$function$;


CREATE FUNCTION public.automation_save_campaign(
    p_id uuid,
    p_expected_revision integer,
    p_name text,
    p_description text,
    p_segment_id uuid,
    p_channel text,
    p_template_id uuid,
    p_template_version integer,
    p_scheduled_at timestamptz
)
RETURNS uuid
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.automation_save_campaign(
        p_id,
        p_expected_revision,
        p_name,
        p_description,
        p_segment_id,
        p_channel,
        p_template_id,
        p_template_version,
        p_scheduled_at
    );
$function$;


CREATE FUNCTION public.automation_prepare_campaign(
    p_id uuid,
    p_expected_revision integer
)
RETURNS uuid
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.automation_prepare_campaign(
        p_id,
        p_expected_revision
    );
$function$;


CREATE FUNCTION public.automation_cancel_campaign(
    p_id uuid,
    p_expected_revision integer,
    p_reason text
)
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.automation_cancel_campaign(
        p_id,
        p_expected_revision,
        p_reason
    );
$function$;


CREATE FUNCTION public.automation_archive_campaign(
    p_id uuid,
    p_expected_revision integer
)
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.automation_archive_campaign(
        p_id,
        p_expected_revision
    );
$function$;


DO $permissions$
DECLARE
    v_function record;
BEGIN
    FOR v_function IN
        SELECT
            n.nspname,
            p.proname,
            pg_get_function_identity_arguments(p.oid)
                AS arguments
        FROM pg_proc p
        JOIN pg_namespace n
          ON n.oid = p.pronamespace
        WHERE n.nspname IN ('private','public')
          AND p.proname IN (
              'automation_save_segment',
              'automation_archive_segment',
              'automation_save_campaign',
              'automation_prepare_campaign',
              'automation_cancel_campaign',
              'automation_archive_campaign'
          )
    LOOP
        EXECUTE format(
            'REVOKE ALL ON FUNCTION %I.%I(%s)
             FROM PUBLIC,anon,authenticated,service_role',
            v_function.nspname,
            v_function.proname,
            v_function.arguments
        );

        EXECUTE format(
            'GRANT EXECUTE ON FUNCTION %I.%I(%s)
             TO authenticated',
            v_function.nspname,
            v_function.proname,
            v_function.arguments
        );
    END LOOP;
END;
$permissions$;

COMMIT;