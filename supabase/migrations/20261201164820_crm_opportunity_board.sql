BEGIN;

-- =====================================================
-- OPPORTUNITY VALIDATION
-- =====================================================

ALTER TABLE public.crm_opportunities
    ADD CONSTRAINT crm_opportunity_title_length
        CHECK (char_length(trim(title)) BETWEEN 1 AND 200),

    ADD CONSTRAINT crm_opportunity_notes_length
        CHECK (
            notes IS NULL
            OR char_length(notes) <= 20000
        ),

    ADD CONSTRAINT crm_opportunity_address_length
        CHECK (
            property_address IS NULL
            OR char_length(property_address) <= 500
        ),

    ADD CONSTRAINT crm_opportunity_lost_reason_length
        CHECK (
            lost_reason IS NULL
            OR char_length(lost_reason) <= 5000
        ),

    ADD CONSTRAINT crm_opportunity_close_consistency
        CHECK (
            (
                status = 'open'
                AND closed_at IS NULL
                AND lost_reason IS NULL
            )
            OR
            (
                status = 'won'
                AND closed_at IS NOT NULL
                AND lost_reason IS NULL
            )
            OR
            (
                status = 'lost'
                AND closed_at IS NOT NULL
                AND lost_reason IS NOT NULL
                AND char_length(trim(lost_reason)) > 0
            )
        );

CREATE INDEX crm_opportunity_board_idx
    ON public.crm_opportunities(
        pipeline_id,
        stage_id,
        updated_at DESC
    );

-- =====================================================
-- OWNER OPPORTUNITY BOARD MANAGEMENT
-- =====================================================

CREATE FUNCTION private.crm_manage_opportunity(
    p_operation text,
    p_opportunity_id uuid,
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

    v_opportunity public.crm_opportunities%ROWTYPE;
    v_pipeline public.crm_pipelines%ROWTYPE;
    v_stage public.crm_pipeline_stages%ROWTYPE;
    v_contact public.crm_contacts%ROWTYPE;
    v_lead public.crm_leads%ROWTYPE;

    v_id uuid;
    v_pipeline_id uuid;
    v_stage_id uuid;
    v_contact_id uuid;
    v_lead_id uuid;

    v_title text;
    v_status text;
    v_reason text;
    v_activity_title text;

    v_value numeric(14,2);
    v_commission numeric(14,2);
    v_close_date date;

BEGIN

    -- Authorization is enforced inside the database.

    IF v_actor IS NULL
        OR private.is_owner_administrator()
            IS DISTINCT FROM true
    THEN
        RAISE EXCEPTION 'Owner authorization required'
            USING ERRCODE = '42501';
    END IF;

    IF p_operation IS NULL OR p_operation NOT IN (
        'create',
        'move_stage',
        'reopen'
    ) THEN
        RAISE EXCEPTION 'Invalid opportunity operation'
            USING ERRCODE = '22023';
    END IF;

    IF p_data IS NULL
        OR jsonb_typeof(p_data) <> 'object'
        OR octet_length(p_data::text) > 100000
    THEN
        RAISE EXCEPTION 'Invalid opportunity data'
            USING ERRCODE = '22023';
    END IF;

    -- =================================================
    -- RESOLVE PIPELINE
    -- =================================================

    IF p_operation = 'create' THEN

        v_pipeline_id :=
            NULLIF(p_data->>'pipeline_id', '')::uuid;

        v_contact_id :=
            NULLIF(p_data->>'contact_id', '')::uuid;

        v_lead_id :=
            NULLIF(p_data->>'lead_id', '')::uuid;

    ELSE

        SELECT pipeline_id
        INTO v_pipeline_id
        FROM public.crm_opportunities
        WHERE id = p_opportunity_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Opportunity not found'
                USING ERRCODE = 'P0002';
        END IF;

    END IF;

    -- Use the same parent pipeline lock as configuration
    -- management to prevent conflicting stage changes.

    SELECT *
    INTO v_pipeline
    FROM public.crm_pipelines
    WHERE id = v_pipeline_id
    FOR UPDATE;

    IF NOT FOUND OR NOT v_pipeline.active THEN
        RAISE EXCEPTION 'Active pipeline required';
    END IF;

    v_stage_id :=
        NULLIF(p_data->>'stage_id', '')::uuid;

    SELECT *
    INTO v_stage
    FROM public.crm_pipeline_stages
    WHERE id = v_stage_id
      AND pipeline_id = v_pipeline_id
      AND active
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Active stage required';
    END IF;

    -- =================================================
    -- CREATE OPPORTUNITY
    -- =================================================

    IF p_operation = 'create' THEN

        IF v_stage.stage_type <> 'open' THEN
            RAISE EXCEPTION
                'New opportunities require an open stage';
        END IF;

        SELECT *
        INTO v_contact
        FROM public.crm_contacts
        WHERE id = v_contact_id
        FOR UPDATE;

        IF NOT FOUND OR v_contact.status <> 'active' THEN
            RAISE EXCEPTION 'Active contact required';
        END IF;

        v_title := NULLIF(
            trim(p_data->>'title'), ''
        );

        IF v_title IS NULL
            OR char_length(v_title) > 200
        THEN
            RAISE EXCEPTION 'Invalid opportunity title';
        END IF;

        v_value :=
            NULLIF(p_data->>'estimated_value', '')::numeric;

        v_commission :=
            NULLIF(p_data->>'estimated_commission', '')::numeric;

        v_close_date :=
            NULLIF(p_data->>'expected_close_date', '')::date;

        IF v_value IS NOT NULL AND (
            v_value < 0
            OR v_value::text IN ('NaN', 'Infinity', '-Infinity')
        ) THEN
            RAISE EXCEPTION 'Invalid opportunity value';
        END IF;

        IF v_commission IS NOT NULL AND (
            v_commission < 0
            OR v_commission::text IN ('NaN', 'Infinity', '-Infinity')
        ) THEN
            RAISE EXCEPTION 'Invalid commission value';
        END IF;

        IF v_close_date IS NOT NULL
            AND NOT isfinite(v_close_date)
        THEN
            RAISE EXCEPTION 'Invalid closing date';
        END IF;

        -- Optional lead conversion.

        IF v_lead_id IS NOT NULL THEN

            SELECT *
            INTO v_lead
            FROM public.crm_leads
            WHERE id = v_lead_id
              AND contact_id = v_contact_id
            FOR UPDATE;

            IF NOT FOUND THEN
                RAISE EXCEPTION
                    'Lead does not belong to this contact';
            END IF;

            IF v_lead.status <> 'qualified' THEN
                RAISE EXCEPTION
                    'Lead must be qualified before conversion';
            END IF;

            IF EXISTS (
                SELECT 1
                FROM public.crm_opportunities
                WHERE lead_id = v_lead_id
            ) THEN
                RAISE EXCEPTION 'Lead already converted'
                    USING ERRCODE = '23505';
            END IF;

        END IF;

        INSERT INTO public.crm_opportunities (
            contact_id,
            lead_id,
            pipeline_id,
            stage_id,
            title,
            estimated_value,
            estimated_commission,
            expected_close_date,
            property_address,
            listing_id,
            notes,
            status,
            created_by
        )
        VALUES (
            v_contact_id,
            v_lead_id,
            v_pipeline_id,
            v_stage_id,
            v_title,
            v_value,
            v_commission,
            v_close_date,
            NULLIF(trim(p_data->>'property_address'), ''),
            NULLIF(trim(p_data->>'listing_id'), ''),
            NULLIF(trim(p_data->>'notes'), ''),
            'open',
            v_actor
        )
        RETURNING id INTO v_id;

        IF v_lead_id IS NOT NULL THEN

            UPDATE public.crm_leads
            SET status = 'converted'
            WHERE id = v_lead_id;

        END IF;

        INSERT INTO public.crm_opportunity_history (
            opportunity_id,
            previous_stage_id,
            new_stage_id,
            previous_status,
            new_status,
            changed_by,
            reason
        )
        VALUES (
            v_id,
            NULL,
            v_stage_id,
            NULL,
            'open',
            v_actor,
            CASE
                WHEN v_lead_id IS NOT NULL
                    THEN 'Converted from qualified lead'
                ELSE 'Opportunity created'
            END
        );

        v_activity_title := CASE
            WHEN v_lead_id IS NOT NULL
                THEN 'Lead converted to opportunity'
            ELSE 'Opportunity created'
        END;

    ELSE

        -- =============================================
        -- EXISTING OPPORTUNITY
        -- =============================================

        SELECT *
        INTO v_opportunity
        FROM public.crm_opportunities
        WHERE id = p_opportunity_id
          AND pipeline_id = v_pipeline_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Opportunity not found'
                USING ERRCODE = 'P0002';
        END IF;

        IF v_opportunity.updated_at
            IS DISTINCT FROM p_expected_updated_at
        THEN
            RAISE EXCEPTION 'Opportunity changed'
                USING ERRCODE = '40001';
        END IF;

        v_id := v_opportunity.id;
        v_contact_id := v_opportunity.contact_id;
        v_lead_id := v_opportunity.lead_id;

        v_reason := NULLIF(
            trim(p_data->>'reason'), ''
        );

        IF char_length(v_reason) > 5000 THEN
            RAISE EXCEPTION 'Reason is too long';
        END IF;

        -- =============================================
        -- REOPEN CLOSED OPPORTUNITY
        -- =============================================

        IF p_operation = 'reopen' THEN

            IF v_opportunity.status = 'open' THEN
                RAISE EXCEPTION
                    'Opportunity is already open';
            END IF;

            IF v_stage.stage_type <> 'open' THEN
                RAISE EXCEPTION
                    'Reopened opportunity requires an open stage';
            END IF;

            IF p_data->'confirmed'
                IS DISTINCT FROM 'true'::jsonb
            THEN
                RAISE EXCEPTION
                    'Reopening requires confirmation';
            END IF;

            IF v_reason IS NULL THEN
                RAISE EXCEPTION
                    'Reopening requires a reason';
            END IF;

            IF EXISTS (
                SELECT 1
                FROM public.crm_transactions
                WHERE opportunity_id = v_id
                  AND status IN ('under_contract', 'closed')
            ) THEN
                RAISE EXCEPTION
                    'Resolve the associated transaction first';
            END IF;

            v_status := 'open';
            v_activity_title := 'Opportunity reopened';

        -- =============================================
        -- MOVE OPPORTUNITY BETWEEN STAGES
        -- =============================================

        ELSE

            IF v_opportunity.status <> 'open' THEN
                RAISE EXCEPTION
                    'Closed opportunities must be reopened first';
            END IF;

            IF v_stage_id = v_opportunity.stage_id THEN
                RETURN v_id;
            END IF;

            v_status := v_stage.stage_type;

            IF v_status IN ('won', 'lost') THEN

                IF p_data->'confirmed'
                    IS DISTINCT FROM 'true'::jsonb
                THEN
                    RAISE EXCEPTION
                        'Closing requires confirmation';
                END IF;

                IF v_status = 'lost'
                    AND v_reason IS NULL
                THEN
                    RAISE EXCEPTION
                        'Lost opportunity requires a reason';
                END IF;

                IF v_status = 'lost' AND EXISTS (
                    SELECT 1
                    FROM public.crm_transactions
                    WHERE opportunity_id = v_id
                      AND status IN ('under_contract', 'closed')
                ) THEN
                    RAISE EXCEPTION
                        'Resolve the associated transaction first';
                END IF;

            END IF;

            v_activity_title := CASE
                WHEN v_status = 'won'
                    THEN 'Opportunity won'
                WHEN v_status = 'lost'
                    THEN 'Opportunity lost'
                ELSE 'Opportunity stage changed'
            END;

        END IF;

        -- =============================================
        -- ATOMIC STATUS AND STAGE UPDATE
        -- =============================================

        UPDATE public.crm_opportunities
        SET
            stage_id = v_stage_id,
            status = v_status,

            closed_at = CASE
                WHEN v_status = 'open' THEN NULL
                ELSE clock_timestamp()
            END,

            lost_reason = CASE
                WHEN v_status = 'lost' THEN v_reason
                ELSE NULL
            END

        WHERE id = v_id;

        INSERT INTO public.crm_opportunity_history (
            opportunity_id,
            previous_stage_id,
            new_stage_id,
            previous_status,
            new_status,
            changed_by,
            reason
        )
        VALUES (
            v_id,
            v_opportunity.stage_id,
            v_stage_id,
            v_opportunity.status,
            v_status,
            v_actor,
            v_reason
        );

    END IF;

    -- =================================================
    -- CONTACT ACTIVITY HISTORY
    -- =================================================

    INSERT INTO public.crm_activities (
        contact_id,
        lead_id,
        opportunity_id,
        activity_type,
        title,
        description,
        performed_by
    )
    VALUES (
        v_contact_id,
        v_lead_id,
        v_id,
        'pipeline_change',
        v_activity_title,
        v_reason,
        v_actor
    );

    PERFORM private.crm_validate_pipeline(v_pipeline_id);

    RETURN v_id;

END;
$$;

REVOKE ALL ON FUNCTION private.crm_manage_opportunity(
    text, uuid, timestamptz, jsonb
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION private.crm_manage_opportunity(
    text, uuid, timestamptz, jsonb
)
TO authenticated;

-- =====================================================
-- PUBLIC RPC WRAPPER
-- =====================================================

CREATE FUNCTION public.crm_manage_opportunity(
    p_operation text,
    p_opportunity_id uuid DEFAULT NULL,
    p_expected_updated_at timestamptz DEFAULT NULL,
    p_data jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT private.crm_manage_opportunity(
        p_operation,
        p_opportunity_id,
        p_expected_updated_at,
        p_data
    );
$$;

REVOKE ALL ON FUNCTION public.crm_manage_opportunity(
    text, uuid, timestamptz, jsonb
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.crm_manage_opportunity(
    text, uuid, timestamptz, jsonb
)
TO authenticated;

COMMIT;