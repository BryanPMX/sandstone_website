CREATE FUNCTION private.crm_agent_manage_opportunity(
    p_operation text,
    p_opportunity_id uuid,
    p_expected_updated_at timestamptz,
    p_data jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_actor uuid := auth.uid();
    v_id uuid;
    v_contact_id uuid;
    v_pipeline_id uuid;
    v_stage_id uuid;
    v_lead_id uuid;
    v_contact public.crm_contacts%ROWTYPE;
    v_pipeline public.crm_pipelines%ROWTYPE;
    v_stage public.crm_pipeline_stages%ROWTYPE;
    v_opportunity public.crm_opportunities%ROWTYPE;
    v_lead public.crm_leads%ROWTYPE;
    v_title text;
    v_notes text;
    v_address text;
    v_value numeric;
    v_close_date date;
    v_activity_title text;
    v_previous_stage uuid;
    v_previous_status text;
BEGIN
    IF v_actor IS NULL
       OR private.employee_session_valid()
          IS DISTINCT FROM true
    THEN
        RAISE EXCEPTION 'Active employee session required'
            USING ERRCODE = '42501';
    END IF;

    IF p_operation IS NULL
       OR p_operation NOT IN (
           'create',
           'convert_lead',
           'move_stage'
       )
    THEN
        RAISE EXCEPTION 'Unsupported opportunity operation'
            USING ERRCODE = '22023';
    END IF;

    IF p_data IS NULL
       OR jsonb_typeof(p_data) <> 'object'
       OR octet_length(p_data::text) > 100000
    THEN
        RAISE EXCEPTION 'Invalid operation data'
            USING ERRCODE = '22023';
    END IF;

    IF p_operation = 'move_stage' THEN

        SELECT pipeline_id, contact_id
        INTO v_pipeline_id, v_contact_id
        FROM public.crm_opportunities
        WHERE id = p_opportunity_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Opportunity unavailable'
                USING ERRCODE = '42501';
        END IF;

    ELSE

        v_pipeline_id :=
            NULLIF(p_data->>'pipeline_id', '')::uuid;

        IF p_operation = 'convert_lead' THEN

            v_lead_id :=
                NULLIF(p_data->>'lead_id', '')::uuid;

            SELECT contact_id
            INTO v_contact_id
            FROM public.crm_leads
            WHERE id = v_lead_id;

        ELSE

            v_contact_id :=
                NULLIF(p_data->>'contact_id', '')::uuid;

        END IF;

    END IF;

    -- Preliminary authorization before acquiring locks.

    IF private.crm_agent_can_access_contact(
        v_contact_id
    ) IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Contact unavailable'
            USING ERRCODE = '42501';
    END IF;

    -- Preserve pipeline-first lock ordering.

    SELECT *
    INTO v_pipeline
    FROM public.crm_pipelines
    WHERE id = v_pipeline_id
    FOR UPDATE;

    IF NOT FOUND OR NOT v_pipeline.active THEN
        RAISE EXCEPTION 'Pipeline unavailable';
    END IF;

    v_stage_id :=
        NULLIF(p_data->>'stage_id', '')::uuid;

    IF v_stage_id IS NULL
       AND p_operation <> 'move_stage'
    THEN
        SELECT id
        INTO v_stage_id
        FROM public.crm_pipeline_stages
        WHERE pipeline_id = v_pipeline_id
          AND active
          AND stage_type = 'open'
        ORDER BY sort_order
        LIMIT 1;
    END IF;

    SELECT *
    INTO v_stage
    FROM public.crm_pipeline_stages
    WHERE id = v_stage_id
      AND pipeline_id = v_pipeline_id
    FOR UPDATE;

    IF NOT FOUND
       OR NOT v_stage.active
       OR v_stage.stage_type <> 'open'
    THEN
        RAISE EXCEPTION
            'Only active open stages are available to agents';
    END IF;

    SELECT *
    INTO v_contact
    FROM public.crm_contacts
    WHERE id = v_contact_id
      AND assigned_agent_id = v_actor
    FOR UPDATE;

    IF NOT FOUND
       OR v_contact.status <> 'active'
       OR private.crm_agent_can_access_contact(
           v_contact_id
       ) IS DISTINCT FROM true
    THEN
        RAISE EXCEPTION 'Contact unavailable'
            USING ERRCODE = '42501';
    END IF;

    IF p_operation = 'move_stage' THEN

        SELECT *
        INTO v_opportunity
        FROM public.crm_opportunities
        WHERE id = p_opportunity_id
          AND contact_id = v_contact_id
          AND pipeline_id = v_pipeline_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Opportunity unavailable'
                USING ERRCODE = '42501';
        END IF;

        IF p_expected_updated_at IS NULL
           OR v_opportunity.updated_at
              IS DISTINCT FROM p_expected_updated_at
        THEN
            RAISE EXCEPTION 'Opportunity has changed'
                USING ERRCODE = '40001';
        END IF;

        IF v_opportunity.status <> 'open' THEN
            RAISE EXCEPTION 'Closed opportunity is protected';
        END IF;

        IF v_opportunity.stage_id = v_stage_id THEN
            RETURN v_opportunity.id;
        END IF;

        v_id := v_opportunity.id;
        v_lead_id := v_opportunity.lead_id;
        v_previous_stage := v_opportunity.stage_id;
        v_previous_status := v_opportunity.status;

        UPDATE public.crm_opportunities
        SET stage_id = v_stage_id
        WHERE id = v_id;

        v_activity_title := 'Opportunity stage updated';

    ELSE

        IF p_operation = 'convert_lead' THEN

            SELECT *
            INTO v_lead
            FROM public.crm_leads
            WHERE id = v_lead_id
              AND contact_id = v_contact_id
            FOR UPDATE;

            IF NOT FOUND THEN
                RAISE EXCEPTION 'Lead unavailable'
                    USING ERRCODE = '42501';
            END IF;

            IF p_expected_updated_at IS NULL
               OR v_lead.updated_at
                  IS DISTINCT FROM p_expected_updated_at
            THEN
                RAISE EXCEPTION 'Lead has changed'
                    USING ERRCODE = '40001';
            END IF;

            IF v_lead.status <> 'qualified' THEN
                RAISE EXCEPTION
                    'Only qualified leads can be converted';
            END IF;

            IF EXISTS (
                SELECT 1
                FROM public.crm_opportunities
                WHERE lead_id = v_lead_id
            ) THEN
                RAISE EXCEPTION
                    'Lead already has an opportunity';
            END IF;

        END IF;

        v_title := btrim(
            COALESCE(
                NULLIF(p_data->>'title', ''),
                v_lead.title,
                ''
            )
        );

        v_notes :=
            NULLIF(btrim(p_data->>'notes'), '');

        v_address :=
            NULLIF(btrim(p_data->>'property_address'), '');

        v_value :=
            NULLIF(p_data->>'estimated_value', '')::numeric;

        IF v_value IS NULL
           AND p_operation = 'convert_lead'
        THEN
            v_value := v_lead.estimated_budget;
        END IF;

        v_close_date :=
            NULLIF(p_data->>'expected_close_date', '')::date;

        IF char_length(v_title) NOT BETWEEN 1 AND 200
           OR char_length(COALESCE(v_notes, '')) > 20000
           OR char_length(COALESCE(v_address, '')) > 500
        THEN
            RAISE EXCEPTION 'Invalid opportunity details'
                USING ERRCODE = '22023';
        END IF;

        IF v_value IS NOT NULL AND (
            v_value::text IN (
                'NaN', 'Infinity', '-Infinity'
            )
            OR v_value < 0
            OR v_value > 999999999999.99
        ) THEN
            RAISE EXCEPTION 'Invalid estimated value'
                USING ERRCODE = '22023';
        END IF;

        IF v_close_date IS NOT NULL
           AND NOT isfinite(v_close_date)
        THEN
            RAISE EXCEPTION 'Invalid expected close date'
                USING ERRCODE = '22023';
        END IF;

        INSERT INTO public.crm_opportunities (
            contact_id,
            lead_id,
            pipeline_id,
            stage_id,
            title,
            estimated_value,
            expected_close_date,
            property_address,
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
            v_close_date,
            v_address,
            v_notes,
            'open',
            v_actor
        )
        RETURNING id INTO v_id;

        IF p_operation = 'convert_lead' THEN

            UPDATE public.crm_leads
            SET status = 'converted',
                next_follow_up_at = NULL
            WHERE id = v_lead_id;

            v_activity_title :=
                'Lead converted to opportunity';

        ELSE

            v_activity_title := 'Opportunity created';

        END IF;

    END IF;

    -- Validate pipeline consistency.

    PERFORM private.crm_validate_pipeline(v_pipeline_id);

    -- Recheck session and assignment before finalizing.

    IF private.employee_session_valid()
       IS DISTINCT FROM true
       OR private.crm_agent_can_access_contact(
           v_contact_id
       ) IS DISTINCT FROM true
    THEN
        RAISE EXCEPTION 'Assignment or session changed'
            USING ERRCODE = '42501';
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
        v_previous_stage,
        v_stage_id,
        v_previous_status,
        'open',
        v_actor,
        v_activity_title
    );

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
        'Stage: ' || v_stage.name,
        v_actor
    );

    RETURN v_id;
END;
$function$;

REVOKE ALL ON FUNCTION
    private.crm_agent_manage_opportunity(
        text, uuid, timestamptz, jsonb
    )
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    private.crm_agent_manage_opportunity(
        text, uuid, timestamptz, jsonb
    )
TO authenticated;

CREATE FUNCTION public.crm_agent_manage_opportunity(
    p_operation text,
    p_opportunity_id uuid DEFAULT NULL,
    p_expected_updated_at timestamptz DEFAULT NULL,
    p_data jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.crm_agent_manage_opportunity(
        p_operation,
        p_opportunity_id,
        p_expected_updated_at,
        p_data
    );
$function$;

REVOKE ALL ON FUNCTION
    public.crm_agent_manage_opportunity(
        text, uuid, timestamptz, jsonb
    )
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.crm_agent_manage_opportunity(
        text, uuid, timestamptz, jsonb
    )
TO authenticated;