BEGIN;

CREATE TABLE public.automation_segments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL
        CHECK (char_length(btrim(name)) BETWEEN 1 AND 150),
    description text
        CHECK (char_length(description) <= 5000),
    configuration jsonb NOT NULL
        CHECK (jsonb_typeof(configuration) = 'object'),
    status text NOT NULL DEFAULT 'active'
        CHECK (status IN ('active','archived')),
    revision integer NOT NULL DEFAULT 1
        CHECK (revision > 0),
    created_by uuid REFERENCES auth.users(id)
        ON DELETE SET NULL,
    updated_by uuid REFERENCES auth.users(id)
        ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    archived_at timestamptz
);


CREATE TABLE public.automation_campaigns (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL
        CHECK (char_length(btrim(name)) BETWEEN 1 AND 150),
    description text
        CHECK (char_length(description) <= 5000),
    segment_id uuid NOT NULL
        REFERENCES public.automation_segments(id)
        ON DELETE RESTRICT,
    channel text NOT NULL
        CHECK (channel IN ('email','sms')),
    template_id uuid NOT NULL
        REFERENCES public.communication_templates(id)
        ON DELETE RESTRICT,
    template_version integer NOT NULL
        CHECK (template_version > 0),
    status text NOT NULL DEFAULT 'draft'
        CHECK (
            status IN (
                'draft','prepared','cancelled','archived'
            )
        ),
    revision integer NOT NULL DEFAULT 1
        CHECK (revision > 0),
    scheduled_at timestamptz,
    prepared_at timestamptz,
    cancelled_at timestamptz,
    archived_at timestamptz,
    created_by uuid REFERENCES auth.users(id)
        ON DELETE SET NULL,
    updated_by uuid REFERENCES auth.users(id)
        ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);


CREATE TABLE public.automation_campaign_snapshots (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_id uuid NOT NULL
        REFERENCES public.automation_campaigns(id)
        ON DELETE RESTRICT,
    campaign_revision integer NOT NULL
        CHECK (campaign_revision > 0),
    segment_revision integer NOT NULL
        CHECK (segment_revision > 0),
    segment_configuration jsonb NOT NULL
        CHECK (
            jsonb_typeof(segment_configuration) = 'object'
        ),
    template_version integer NOT NULL
        CHECK (template_version > 0),
    matched_count integer NOT NULL DEFAULT 0
        CHECK (matched_count >= 0),
    eligible_count integer NOT NULL DEFAULT 0
        CHECK (eligible_count >= 0),
    created_by uuid REFERENCES auth.users(id)
        ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (campaign_id,campaign_revision),
    CHECK (eligible_count <= matched_count)
);


CREATE TABLE public.automation_campaign_recipients (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    snapshot_id uuid NOT NULL
        REFERENCES public.automation_campaign_snapshots(id)
        ON DELETE RESTRICT,
    contact_id uuid NOT NULL
        REFERENCES public.crm_contacts(id)
        ON DELETE RESTRICT,
    status text NOT NULL
        CHECK (
            status IN (
                'eligible','excluded','cancelled'
            )
        ),
    exclusion_reason text
        CHECK (
            exclusion_reason IN (
                'missing_destination',
                'invalid_destination',
                'consent_unavailable',
                'duplicate_destination'
            )
        ),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (snapshot_id,contact_id),
    CHECK (
        status <> 'excluded'
        OR exclusion_reason IS NOT NULL
    )
);


CREATE INDEX automation_segments_status_idx
ON public.automation_segments(status,updated_at DESC);

CREATE INDEX automation_campaigns_status_idx
ON public.automation_campaigns(status,updated_at DESC);

CREATE INDEX automation_campaigns_segment_idx
ON public.automation_campaigns(segment_id);

CREATE INDEX automation_campaign_snapshots_campaign_idx
ON public.automation_campaign_snapshots(
    campaign_id,created_at DESC
);

CREATE INDEX automation_campaign_recipients_contact_idx
ON public.automation_campaign_recipients(contact_id);

CREATE INDEX automation_campaign_recipients_status_idx
ON public.automation_campaign_recipients(
    snapshot_id,status
);


CREATE TRIGGER automation_segments_touch
BEFORE UPDATE ON public.automation_segments
FOR EACH ROW
EXECUTE FUNCTION private.automation_touch_updated_at();

CREATE TRIGGER automation_campaigns_touch
BEFORE UPDATE ON public.automation_campaigns
FOR EACH ROW
EXECUTE FUNCTION private.automation_touch_updated_at();


ALTER TABLE public.automation_segments
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.automation_campaigns
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.automation_campaign_snapshots
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.automation_campaign_recipients
ENABLE ROW LEVEL SECURITY;


REVOKE ALL ON TABLE
    public.automation_segments,
    public.automation_campaigns,
    public.automation_campaign_snapshots,
    public.automation_campaign_recipients
FROM PUBLIC,anon,authenticated,service_role;


GRANT SELECT ON TABLE
    public.automation_segments,
    public.automation_campaigns,
    public.automation_campaign_snapshots,
    public.automation_campaign_recipients
TO authenticated;


CREATE POLICY automation_segments_owner_read
ON public.automation_segments
FOR SELECT TO authenticated
USING (
    (SELECT private.is_owner_administrator())
);


CREATE POLICY automation_campaigns_owner_read
ON public.automation_campaigns
FOR SELECT TO authenticated
USING (
    (SELECT private.is_owner_administrator())
);


CREATE POLICY automation_campaign_snapshots_owner_read
ON public.automation_campaign_snapshots
FOR SELECT TO authenticated
USING (
    (SELECT private.is_owner_administrator())
);


CREATE POLICY automation_campaign_recipients_owner_read
ON public.automation_campaign_recipients
FOR SELECT TO authenticated
USING (
    (SELECT private.is_owner_administrator())
);


-- Segments reuse the existing validated condition
-- engine, but cannot reference transient event data.

CREATE FUNCTION private.automation_segment_valid(
    p_configuration jsonb
)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $function$
BEGIN
    IF private.automation_conditions_valid(
        p_configuration
    ) IS NOT TRUE THEN
        RETURN false;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM jsonb_array_elements(
            p_configuration->'conditions'
        ) AS condition
        WHERE condition->>'field' NOT IN (
            'contact.status',
            'contact.contact_type',
            'contact.source',
            'contact.assigned_agent',
            'contact.email',
            'contact.phone'
        )
    ) THEN
        RETURN false;
    END IF;

    RETURN true;
END;
$function$;


ALTER TABLE public.automation_segments
ADD CONSTRAINT automation_segments_configuration_valid
CHECK (
    private.automation_segment_valid(configuration)
);


CREATE FUNCTION private.automation_segment_matches(
    p_configuration jsonb,
    p_contact_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $function$
DECLARE
    v_context jsonb;
BEGIN
    IF private.automation_segment_valid(
        p_configuration
    ) IS NOT TRUE THEN
        RETURN false;
    END IF;

    v_context :=
        private.automation_build_condition_context(
            p_contact_id,
            NULL
        );

    IF v_context IS NULL THEN
        RETURN false;
    END IF;

    RETURN coalesce(
        private.automation_evaluate_conditions(
            p_configuration,
            v_context
        ),
        false
    );
END;
$function$;


-- Recipient eligibility is evaluated independently
-- from segment membership.

CREATE FUNCTION private.automation_campaign_eligibility(
    p_contact_id uuid,
    p_channel text
)
RETURNS text
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $function$
DECLARE
    v_raw_destination text;
    v_destination text;
BEGIN
    IF p_channel NOT IN ('email','sms')
       OR p_channel IS NULL
    THEN
        RETURN 'invalid_destination';
    END IF;

    SELECT CASE
        WHEN p_channel = 'email' THEN email
        ELSE phone
    END
    INTO v_raw_destination
    FROM public.crm_contacts
    WHERE id = p_contact_id
      AND archived_at IS NULL
      AND status <> 'archived';

    IF NOT FOUND
       OR nullif(btrim(v_raw_destination),'') IS NULL
    THEN
        RETURN 'missing_destination';
    END IF;

    BEGIN
        v_destination :=
            private.communication_normalize_destination(
                p_channel,
                v_raw_destination
            );
    EXCEPTION WHEN invalid_parameter_value
        OR check_violation
        OR invalid_text_representation
    THEN
        RETURN 'invalid_destination';
    END;

    IF v_destination IS NULL THEN
        RETURN 'invalid_destination';
    END IF;

    IF private.communication_consent_allowed(
        p_contact_id,
        p_channel,
        v_destination,
        'marketing'
    ) IS NOT TRUE THEN
        RETURN 'consent_unavailable';
    END IF;

    RETURN 'eligible';
END;
$function$;


CREATE FUNCTION private.automation_preview_segment(
    p_segment_id uuid,
    p_channel text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_configuration jsonb;
    v_result jsonb;
BEGIN
    PERFORM private.automation_require_owner();

    IF p_channel IS NULL
       OR p_channel NOT IN ('email','sms')
    THEN
        RAISE EXCEPTION 'Invalid campaign channel';
    END IF;

    SELECT configuration
    INTO v_configuration
    FROM public.automation_segments
    WHERE id = p_segment_id
      AND status = 'active';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Active segment required';
    END IF;

    WITH audience AS MATERIALIZED (
        SELECT
            c.id,
            private.automation_campaign_eligibility(
                c.id,
                p_channel
            ) AS eligibility
        FROM public.crm_contacts c
        WHERE c.archived_at IS NULL
          AND private.automation_segment_matches(
              v_configuration,
              c.id
          )
    )
    SELECT jsonb_build_object(
        'matched',count(*),
        'eligible',count(*) FILTER (
            WHERE eligibility = 'eligible'
        ),
        'missing_destination',count(*) FILTER (
            WHERE eligibility = 'missing_destination'
        ),
        'invalid_destination',count(*) FILTER (
            WHERE eligibility = 'invalid_destination'
        ),
        'consent_unavailable',count(*) FILTER (
            WHERE eligibility = 'consent_unavailable'
        )
    )
    INTO v_result
    FROM audience;

    RETURN v_result;
END;
$function$;


CREATE FUNCTION public.automation_preview_segment(
    p_segment_id uuid,
    p_channel text
)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.automation_preview_segment(
        p_segment_id,
        p_channel
    );
$function$;


REVOKE ALL ON FUNCTION
    private.automation_segment_valid(jsonb),
    private.automation_segment_matches(jsonb,uuid),
    private.automation_campaign_eligibility(uuid,text),
    private.automation_preview_segment(uuid,text),
    public.automation_preview_segment(uuid,text)
FROM PUBLIC,anon,authenticated,service_role;


GRANT EXECUTE ON FUNCTION
    private.automation_preview_segment(uuid,text),
    public.automation_preview_segment(uuid,text)
TO authenticated;


-- No campaign sending or queue creation operation
-- is introduced by this migration.

COMMIT;