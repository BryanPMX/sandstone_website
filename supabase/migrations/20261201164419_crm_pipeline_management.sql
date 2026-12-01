BEGIN;

-- =====================================================
-- PIPELINE VALIDATION
-- =====================================================

ALTER TABLE public.crm_pipelines
    ADD CONSTRAINT crm_pipeline_name_valid
        CHECK (char_length(trim(name)) BETWEEN 1 AND 120),
    ADD CONSTRAINT crm_pipeline_slug_valid
        CHECK (
            char_length(slug) BETWEEN 1 AND 100
            AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
        ),
    ADD CONSTRAINT crm_pipeline_description_length
        CHECK (
            description IS NULL
            OR char_length(description) <= 5000
        );

ALTER TABLE public.crm_pipeline_stages
    ADD CONSTRAINT crm_stage_name_valid
        CHECK (char_length(trim(name)) BETWEEN 1 AND 120),
    ADD CONSTRAINT crm_stage_slug_valid
        CHECK (
            char_length(slug) BETWEEN 1 AND 100
            AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
        ),
    ADD CONSTRAINT crm_stage_color_valid
        CHECK (color ~ '^#[0-9a-fA-F]{6}$'),
    ADD CONSTRAINT crm_stage_probability_valid
        CHECK (
            (stage_type = 'won' AND probability = 100)
            OR
            (stage_type = 'lost' AND probability = 0)
            OR
            (stage_type = 'open'
                AND probability BETWEEN 0 AND 99)
        );

CREATE INDEX crm_opportunities_open_pipeline_idx
    ON public.crm_opportunities(pipeline_id, stage_id)
    WHERE status = 'open';

-- =====================================================
-- PIPELINE CONFIGURATION AUDIT
-- =====================================================

CREATE TABLE public.crm_pipeline_audit (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    pipeline_id uuid NOT NULL
        REFERENCES public.crm_pipelines(id)
        ON DELETE RESTRICT,

    stage_id uuid
        REFERENCES public.crm_pipeline_stages(id)
        ON DELETE RESTRICT,

    actor_id uuid
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    action text NOT NULL,

    previous_data jsonb,
    new_data jsonb,

    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX crm_pipeline_audit_history_idx
    ON public.crm_pipeline_audit(
        pipeline_id,
        created_at DESC
    );

ALTER TABLE public.crm_pipeline_audit
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.crm_pipeline_audit
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.crm_pipeline_audit
TO authenticated;

CREATE POLICY crm_pipeline_audit_owner_read
    ON public.crm_pipeline_audit
    FOR SELECT
    TO authenticated
    USING (
        (SELECT private.is_owner_administrator())
    );

-- =====================================================
-- ACTIVE PIPELINE INTEGRITY
-- =====================================================

CREATE FUNCTION private.crm_validate_pipeline(
    p_pipeline_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_active boolean;
BEGIN
    SELECT active
    INTO v_active
    FROM public.crm_pipelines
    WHERE id = p_pipeline_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Pipeline not found';
    END IF;

    IF v_active THEN

        IF NOT EXISTS (
            SELECT 1
            FROM public.crm_pipeline_stages
            WHERE pipeline_id = p_pipeline_id
              AND active
              AND stage_type = 'open'
        ) THEN
            RAISE EXCEPTION
                'Active pipeline requires an open stage';
        END IF;

        IF NOT EXISTS (
            SELECT 1
            FROM public.crm_pipeline_stages
            WHERE pipeline_id = p_pipeline_id
              AND active
              AND stage_type = 'won'
        ) THEN
            RAISE EXCEPTION
                'Active pipeline requires a won stage';
        END IF;

        IF NOT EXISTS (
            SELECT 1
            FROM public.crm_pipeline_stages
            WHERE pipeline_id = p_pipeline_id
              AND active
              AND stage_type = 'lost'
        ) THEN
            RAISE EXCEPTION
                'Active pipeline requires a lost stage';
        END IF;

    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.crm_opportunities o
        JOIN public.crm_pipeline_stages s
            ON s.id = o.stage_id
           AND s.pipeline_id = o.pipeline_id
        WHERE o.pipeline_id = p_pipeline_id
          AND o.status = 'open'
          AND (
              NOT v_active
              OR NOT s.active
              OR s.stage_type <> 'open'
          )
    ) THEN
        RAISE EXCEPTION
            'Move open opportunities before deactivation';
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION private.crm_validate_pipeline(uuid)
FROM PUBLIC, anon, authenticated;

-- =====================================================
-- OWNER PIPELINE MANAGEMENT
-- =====================================================

CREATE FUNCTION private.crm_manage_pipeline(
    p_operation text,
    p_pipeline_id uuid,
    p_stage_id uuid,
    p_expected_updated_at timestamptz,
    p_data jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();

    v_pipeline public.crm_pipelines%ROWTYPE;
    v_stage public.crm_pipeline_stages%ROWTYPE;
    v_neighbor public.crm_pipeline_stages%ROWTYPE;

    v_pipeline_id uuid;
    v_stage_id uuid;

    v_name text;
    v_slug text;
    v_description text;
    v_type text;
    v_color text;
    v_probability integer;
    v_active boolean;
    v_direction text;

    v_order integer;
    v_temporary_order integer;

    v_before jsonb;
    v_after jsonb;
BEGIN

    IF v_actor IS NULL
        OR private.is_owner_administrator()
            IS DISTINCT FROM true
    THEN
        RAISE EXCEPTION 'Owner authorization required'
            USING ERRCODE = '42501';
    END IF;

    IF p_operation IS NULL OR p_operation NOT IN (
        'create_pipeline',
        'edit_pipeline',
        'set_pipeline_active',
        'create_stage',
        'edit_stage',
        'set_stage_active',
        'move_stage'
    ) THEN
        RAISE EXCEPTION 'Invalid pipeline operation'
            USING ERRCODE = '22023';
    END IF;

    IF p_data IS NULL
        OR jsonb_typeof(p_data) <> 'object'
        OR octet_length(p_data::text) > 50000
    THEN
        RAISE EXCEPTION 'Invalid pipeline data'
            USING ERRCODE = '22023';
    END IF;

    -- Serialize pipeline creation to protect ordering.

    IF p_operation = 'create_pipeline' THEN

        PERFORM pg_advisory_xact_lock(64419, 1);

        v_name := NULLIF(trim(p_data->>'name'), '');

        v_slug := NULLIF(
            lower(trim(p_data->>'slug')), ''
        );

        v_description := NULLIF(
            trim(p_data->>'description'), ''
        );

        v_type := COALESCE(
            NULLIF(p_data->>'pipeline_type', ''),
            'other'
        );

        IF v_name IS NULL OR v_slug IS NULL THEN
            RAISE EXCEPTION 'Name and slug required';
        END IF;

        IF v_type NOT IN ('buyer', 'seller', 'other') THEN
            RAISE EXCEPTION 'Invalid pipeline type';
        END IF;

        SELECT COALESCE(MAX(sort_order), 0) + 1
        INTO v_order
        FROM public.crm_pipelines;

        INSERT INTO public.crm_pipelines (
            name,
            slug,
            description,
            pipeline_type,
            active,
            sort_order
        )
        VALUES (
            v_name,
            v_slug,
            v_description,
            v_type,
            true,
            v_order
        )
        RETURNING id INTO v_pipeline_id;

        INSERT INTO public.crm_pipeline_stages (
            pipeline_id,
            slug,
            name,
            sort_order,
            probability,
            color,
            stage_type
        )
        VALUES
            (
                v_pipeline_id,
                'new-lead',
                'New Lead',
                1,
                5,
                '#253471',
                'open'
            ),
            (
                v_pipeline_id,
                'closed',
                'Closed',
                2,
                100,
                '#15803d',
                'won'
            ),
            (
                v_pipeline_id,
                'lost',
                'Lost',
                3,
                0,
                '#b91c1c',
                'lost'
            );

    ELSE

        -- All configuration operations lock the
        -- parent pipeline before modifying stages.

        SELECT *
        INTO v_pipeline
        FROM public.crm_pipelines
        WHERE id = p_pipeline_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Pipeline not found'
                USING ERRCODE = 'P0002';
        END IF;

        v_pipeline_id := v_pipeline.id;

        IF v_pipeline.updated_at
            IS DISTINCT FROM p_expected_updated_at
        THEN
            RAISE EXCEPTION 'Pipeline configuration changed'
                USING ERRCODE = '40001';
        END IF;

        v_before := to_jsonb(v_pipeline);

        IF p_operation IN (
            'edit_stage',
            'set_stage_active',
            'move_stage'
        ) THEN

            SELECT *
            INTO v_stage
            FROM public.crm_pipeline_stages
            WHERE id = p_stage_id
              AND pipeline_id = v_pipeline_id
            FOR UPDATE;

            IF NOT FOUND THEN
                RAISE EXCEPTION 'Stage not found'
                    USING ERRCODE = 'P0002';
            END IF;

            v_stage_id := v_stage.id;
            v_before := to_jsonb(v_stage);

        END IF;

        -- =============================================
        -- EDIT PIPELINE
        -- =============================================

        IF p_operation = 'edit_pipeline' THEN

            v_name := NULLIF(
                trim(p_data->>'name'), ''
            );

            v_description := NULLIF(
                trim(p_data->>'description'), ''
            );

            IF v_name IS NULL THEN
                RAISE EXCEPTION 'Pipeline name required';
            END IF;

            UPDATE public.crm_pipelines
            SET
                name = v_name,
                description = v_description
            WHERE id = v_pipeline_id;

        -- =============================================
        -- ACTIVATE OR DEACTIVATE PIPELINE
        -- =============================================

        ELSIF p_operation = 'set_pipeline_active' THEN

            IF jsonb_typeof(p_data->'active')
                IS DISTINCT FROM 'boolean'
            THEN
                RAISE EXCEPTION 'Boolean active value required';
            END IF;

            v_active := (p_data->>'active')::boolean;

            IF v_active = v_pipeline.active THEN
                RETURN v_pipeline_id;
            END IF;

            UPDATE public.crm_pipelines
            SET active = v_active
            WHERE id = v_pipeline_id;

        -- =============================================
        -- CREATE OR EDIT STAGE
        -- =============================================

        ELSIF p_operation IN (
            'create_stage',
            'edit_stage'
        ) THEN

            v_name := NULLIF(
                trim(p_data->>'name'), ''
            );

            v_type := p_data->>'stage_type';

            v_color := COALESCE(
                NULLIF(p_data->>'color', ''),
                '#253471'
            );

            IF v_name IS NULL
                OR v_type IS NULL
                OR v_type NOT IN ('open', 'won', 'lost')
            THEN
                RAISE EXCEPTION 'Invalid stage details';
            END IF;

            v_probability := CASE
                WHEN v_type = 'won' THEN 100
                WHEN v_type = 'lost' THEN 0
                ELSE COALESCE(
                    NULLIF(
                        p_data->>'probability', ''
                    )::integer,
                    0
                )
            END;

            IF p_operation = 'create_stage' THEN

                v_slug := NULLIF(
                    lower(trim(p_data->>'slug')), ''
                );

                IF v_slug IS NULL THEN
                    RAISE EXCEPTION 'Stage slug required';
                END IF;

                SELECT COALESCE(MAX(sort_order), 0) + 1
                INTO v_order
                FROM public.crm_pipeline_stages
                WHERE pipeline_id = v_pipeline_id;

                INSERT INTO public.crm_pipeline_stages (
                    pipeline_id,
                    name,
                    slug,
                    stage_type,
                    probability,
                    color,
                    sort_order,
                    active
                )
                VALUES (
                    v_pipeline_id,
                    v_name,
                    v_slug,
                    v_type,
                    v_probability,
                    v_color,
                    v_order,
                    true
                )
                RETURNING id INTO v_stage_id;

                v_before := NULL;

            ELSE

                IF v_type <> v_stage.stage_type
                    AND (
                        EXISTS (
                            SELECT 1
                            FROM public.crm_opportunities
                            WHERE stage_id = v_stage_id
                        )
                        OR EXISTS (
                            SELECT 1
                            FROM public.crm_opportunity_history
                            WHERE previous_stage_id = v_stage_id
                               OR new_stage_id = v_stage_id
                        )
                    )
                THEN
                    RAISE EXCEPTION
                        'Cannot change the type of a historical stage';
                END IF;

                UPDATE public.crm_pipeline_stages
                SET
                    name = v_name,
                    stage_type = v_type,
                    probability = v_probability,
                    color = v_color
                WHERE id = v_stage_id;

            END IF;

        -- =============================================
        -- ACTIVATE OR DEACTIVATE STAGE
        -- =============================================

        ELSIF p_operation = 'set_stage_active' THEN

            IF jsonb_typeof(p_data->'active')
                IS DISTINCT FROM 'boolean'
            THEN
                RAISE EXCEPTION 'Boolean active value required';
            END IF;

            v_active := (p_data->>'active')::boolean;

            IF v_active = v_stage.active THEN
                RETURN v_pipeline_id;
            END IF;

            UPDATE public.crm_pipeline_stages
            SET active = v_active
            WHERE id = v_stage_id;

        -- =============================================
        -- TRANSACTIONAL STAGE REORDERING
        -- =============================================

        ELSIF p_operation = 'move_stage' THEN

            v_direction := p_data->>'direction';

            IF v_direction = 'up' THEN

                SELECT *
                INTO v_neighbor
                FROM public.crm_pipeline_stages
                WHERE pipeline_id = v_pipeline_id
                  AND sort_order < v_stage.sort_order
                ORDER BY sort_order DESC
                LIMIT 1
                FOR UPDATE;

            ELSIF v_direction = 'down' THEN

                SELECT *
                INTO v_neighbor
                FROM public.crm_pipeline_stages
                WHERE pipeline_id = v_pipeline_id
                  AND sort_order > v_stage.sort_order
                ORDER BY sort_order ASC
                LIMIT 1
                FOR UPDATE;

            ELSE
                RAISE EXCEPTION 'Invalid move direction';
            END IF;

            IF v_neighbor.id IS NULL THEN
                RETURN v_pipeline_id;
            END IF;

            SELECT MAX(sort_order) + 1
            INTO v_temporary_order
            FROM public.crm_pipeline_stages
            WHERE pipeline_id = v_pipeline_id;

            -- Temporary position prevents a collision
            -- with the existing unique order constraint.

            UPDATE public.crm_pipeline_stages
            SET sort_order = v_temporary_order
            WHERE id = v_stage_id;

            UPDATE public.crm_pipeline_stages
            SET sort_order = v_stage.sort_order
            WHERE id = v_neighbor.id;

            UPDATE public.crm_pipeline_stages
            SET sort_order = v_neighbor.sort_order
            WHERE id = v_stage_id;

            v_before := jsonb_build_object(
                'stage', to_jsonb(v_stage),
                'neighbor', to_jsonb(v_neighbor)
            );

        END IF;

        -- Update the parent configuration version
        -- after every stage modification.

        UPDATE public.crm_pipelines
        SET updated_at = clock_timestamp()
        WHERE id = v_pipeline_id;

    END IF;

    -- Reject invalid final configurations.
    -- Any failure rolls back the entire operation.

    PERFORM private.crm_validate_pipeline(
        v_pipeline_id
    );

    -- =============================================
    -- CONFIGURATION AUDIT
    -- =============================================

    IF p_operation = 'move_stage' THEN

        SELECT jsonb_build_object(
            'stage', to_jsonb(s),
            'neighbor', to_jsonb(n)
        )
        INTO v_after
        FROM public.crm_pipeline_stages s
        CROSS JOIN public.crm_pipeline_stages n
        WHERE s.id = v_stage_id
          AND n.id = v_neighbor.id;

    ELSIF v_stage_id IS NOT NULL THEN

        SELECT to_jsonb(s)
        INTO v_after
        FROM public.crm_pipeline_stages s
        WHERE id = v_stage_id;

    ELSE

        SELECT to_jsonb(p)
        INTO v_after
        FROM public.crm_pipelines p
        WHERE id = v_pipeline_id;

    END IF;

    INSERT INTO public.crm_pipeline_audit (
        pipeline_id,
        stage_id,
        actor_id,
        action,
        previous_data,
        new_data
    )
    VALUES (
        v_pipeline_id,
        v_stage_id,
        v_actor,
        p_operation,
        v_before,
        v_after
    );

    RETURN v_pipeline_id;

END;
$$;

REVOKE ALL ON FUNCTION private.crm_manage_pipeline(
    text, uuid, uuid, timestamptz, jsonb
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION private.crm_manage_pipeline(
    text, uuid, uuid, timestamptz, jsonb
)
TO authenticated;

-- =====================================================
-- PUBLIC RPC WRAPPER
-- =====================================================

CREATE FUNCTION public.crm_manage_pipeline(
    p_operation text,
    p_pipeline_id uuid DEFAULT NULL,
    p_stage_id uuid DEFAULT NULL,
    p_expected_updated_at timestamptz DEFAULT NULL,
    p_data jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT private.crm_manage_pipeline(
        p_operation,
        p_pipeline_id,
        p_stage_id,
        p_expected_updated_at,
        p_data
    );
$$;

REVOKE ALL ON FUNCTION public.crm_manage_pipeline(
    text, uuid, uuid, timestamptz, jsonb
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.crm_manage_pipeline(
    text, uuid, uuid, timestamptz, jsonb
)
TO authenticated;

-- Validate existing seeded pipelines.

DO $$
DECLARE
    v_id uuid;
BEGIN
    FOR v_id IN
        SELECT id FROM public.crm_pipelines
    LOOP
        PERFORM private.crm_validate_pipeline(v_id);
    END LOOP;
END;
$$;

COMMIT;