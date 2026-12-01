BEGIN;

-- =====================================================
-- LEAD VALIDATION
-- =====================================================

ALTER TABLE public.crm_leads
    ADD CONSTRAINT crm_lead_title_length
        CHECK (char_length(title) <= 200),
    ADD CONSTRAINT crm_lead_source_length
        CHECK (char_length(source) <= 100),
    ADD CONSTRAINT crm_lead_notes_length
        CHECK (notes IS NULL OR char_length(notes) <= 20000),
    ADD CONSTRAINT crm_lead_follow_up_finite
        CHECK (
            next_follow_up_at IS NULL
            OR isfinite(next_follow_up_at)
        );

-- =====================================================
-- CROSS-RECORD CONSISTENCY
-- =====================================================

ALTER TABLE public.crm_leads
    ADD CONSTRAINT crm_leads_contact_id_unique
        UNIQUE (contact_id, id);

ALTER TABLE public.crm_opportunities
    ADD CONSTRAINT crm_opportunities_contact_id_unique
        UNIQUE (contact_id, id),
    ADD CONSTRAINT crm_opportunity_lead_contact_fk
        FOREIGN KEY (contact_id, lead_id)
        REFERENCES public.crm_leads(contact_id, id)
        ON DELETE RESTRICT;

ALTER TABLE public.crm_activities
    ADD CONSTRAINT crm_activity_lead_contact_fk
        FOREIGN KEY (contact_id, lead_id)
        REFERENCES public.crm_leads(contact_id, id)
        ON DELETE RESTRICT,
    ADD CONSTRAINT crm_activity_opportunity_contact_fk
        FOREIGN KEY (contact_id, opportunity_id)
        REFERENCES public.crm_opportunities(contact_id, id)
        ON DELETE RESTRICT;

-- One converted opportunity per lead.
-- Contacts can still have multiple independent leads.

CREATE UNIQUE INDEX crm_opportunities_unique_lead_idx
    ON public.crm_opportunities(lead_id)
    WHERE lead_id IS NOT NULL;

CREATE INDEX crm_leads_active_follow_up_idx
    ON public.crm_leads(next_follow_up_at)
    WHERE status IN ('new', 'contacted', 'qualified');

-- =====================================================
-- SECURE LEAD MANAGEMENT
-- =====================================================

CREATE FUNCTION private.crm_manage_lead(
    p_operation text,
    p_lead_id uuid,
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
    v_lead public.crm_leads%ROWTYPE;
    v_contact public.crm_contacts%ROWTYPE;
    v_pipeline public.crm_pipelines%ROWTYPE;
    v_stage public.crm_pipeline_stages%ROWTYPE;
    v_contact_id uuid;
    v_lead_id uuid;
    v_opportunity_id uuid;
    v_title text;
    v_source text;
    v_interest text;
    v_priority text;
    v_status text;
    v_budget numeric;
    v_notes text;
    v_follow_up timestamptz;
    v_activity_type text := 'system';
    v_activity_title text;
    v_activity_description text;
BEGIN
    IF v_actor IS NULL
        OR private.is_owner_administrator()
            IS DISTINCT FROM true
    THEN
        RAISE EXCEPTION 'Owner authorization required'
            USING ERRCODE = '42501';
    END IF;

    IF p_operation IS NULL OR p_operation NOT IN (
        'create',
        'edit',
        'set_status',
        'schedule_follow_up',
        'clear_follow_up',
        'record_interaction',
        'convert'
    ) THEN
        RAISE EXCEPTION 'Invalid lead operation'
            USING ERRCODE = '22023';
    END IF;

    IF p_data IS NULL
        OR jsonb_typeof(p_data) <> 'object'
        OR octet_length(p_data::text) > 100000
    THEN
        RAISE EXCEPTION 'Invalid lead data'
            USING ERRCODE = '22023';
    END IF;

    -- Lock contact first, then lead.
    -- This prevents conversion during contact archiving.

    IF p_operation = 'create' THEN

        v_contact_id := NULLIF(
            p_data->>'contact_id', ''
        )::uuid;

    ELSE

        SELECT contact_id
        INTO v_contact_id
        FROM public.crm_leads
        WHERE id = p_lead_id;

    END IF;

    IF v_contact_id IS NULL THEN
        RAISE EXCEPTION 'Contact or lead not found'
            USING ERRCODE = 'P0002';
    END IF;

    SELECT *
    INTO v_contact
    FROM public.crm_contacts
    WHERE id = v_contact_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Contact not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_contact.status = 'archived' THEN
        RAISE EXCEPTION 'Restore contact before managing leads';
    END IF;

    IF p_operation <> 'create' THEN

        SELECT *
        INTO v_lead
        FROM public.crm_leads
        WHERE id = p_lead_id
          AND contact_id = v_contact_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Lead not found'
                USING ERRCODE = 'P0002';
        END IF;

        IF v_lead.updated_at
            IS DISTINCT FROM p_expected_updated_at
        THEN
            RAISE EXCEPTION 'Lead has changed'
                USING ERRCODE = '40001';
        END IF;

        v_lead_id := v_lead.id;

        IF v_lead.status = 'converted'
            AND p_operation <> 'record_interaction'
        THEN
            RAISE EXCEPTION 'Lead has already been converted';
        END IF;

    END IF;

    -- =================================================
    -- CREATE AND EDIT LEADS
    -- =================================================

    IF p_operation IN ('create', 'edit') THEN

        v_title := NULLIF(
            trim(p_data->>'title'), ''
        );

        v_source := COALESCE(
            NULLIF(trim(p_data->>'source'), ''),
            'manual'
        );

        v_interest := COALESCE(
            NULLIF(p_data->>'interest', ''),
            'unknown'
        );

        v_priority := COALESCE(
            NULLIF(p_data->>'priority', ''),
            'normal'
        );

        v_budget := NULLIF(
            p_data->>'estimated_budget', ''
        )::numeric;

        v_notes := NULLIF(
            trim(p_data->>'notes'), ''
        );

        IF v_title IS NULL
            OR char_length(v_title) > 200
        THEN
            RAISE EXCEPTION 'Invalid lead title';
        END IF;

        IF v_budget IS NOT NULL AND (
            v_budget::text IN ('NaN', 'Infinity', '-Infinity')
            OR v_budget < 0
            OR v_budget > 999999999999.99
        ) THEN
            RAISE EXCEPTION 'Invalid estimated budget';
        END IF;

        IF v_interest NOT IN (
            'buying', 'selling', 'both',
            'investing', 'unknown'
        ) THEN
            RAISE EXCEPTION 'Invalid lead interest';
        END IF;

        IF v_priority NOT IN (
            'low', 'normal', 'high', 'urgent'
        ) THEN
            RAISE EXCEPTION 'Invalid lead priority';
        END IF;

        IF p_operation = 'create' THEN

            INSERT INTO public.crm_leads (
                contact_id,
                title,
                source,
                interest,
                priority,
                estimated_budget,
                notes,
                created_by
            )
            VALUES (
                v_contact_id,
                v_title,
                v_source,
                v_interest,
                v_priority,
                v_budget,
                v_notes,
                v_actor
            )
            RETURNING id INTO v_lead_id;

            v_activity_title := 'Lead created';

        ELSE

            UPDATE public.crm_leads
            SET
                title = v_title,
                source = v_source,
                interest = v_interest,
                priority = v_priority,
                estimated_budget = v_budget,
                notes = v_notes
            WHERE id = v_lead_id;

            v_activity_title := 'Lead details updated';

        END IF;

    -- =================================================
    -- LEAD QUALIFICATION
    -- =================================================

    ELSIF p_operation = 'set_status' THEN

        v_status := p_data->>'status';

        IF v_status IS NULL OR v_status NOT IN (
            'new',
            'contacted',
            'qualified',
            'unqualified',
            'lost'
        ) THEN
            RAISE EXCEPTION 'Invalid lead status';
        END IF;

        IF v_status = v_lead.status THEN
            RETURN v_lead_id;
        END IF;

        IF NOT (
            (v_lead.status = 'new'
                AND v_status IN (
                    'contacted', 'qualified',
                    'unqualified', 'lost'
                ))
            OR
            (v_lead.status = 'contacted'
                AND v_status IN (
                    'qualified', 'unqualified', 'lost'
                ))
            OR
            (v_lead.status = 'qualified'
                AND v_status IN (
                    'contacted', 'unqualified', 'lost'
                ))
            OR
            (v_lead.status IN ('unqualified', 'lost')
                AND v_status = 'new')
        ) THEN
            RAISE EXCEPTION 'Invalid lead status transition';
        END IF;

        UPDATE public.crm_leads
        SET
            status = v_status,
            next_follow_up_at = CASE
                WHEN v_status IN ('lost', 'unqualified')
                    THEN NULL
                ELSE next_follow_up_at
            END
        WHERE id = v_lead_id;

        v_activity_type := 'status_change';
        v_activity_title := 'Lead status updated';

        v_activity_description :=
            v_lead.status || ' -> ' || v_status;

    -- =================================================
    -- FOLLOW-UP SCHEDULING
    -- =================================================

    ELSIF p_operation = 'schedule_follow_up' THEN

        IF v_lead.status NOT IN (
            'new', 'contacted', 'qualified'
        ) THEN
            RAISE EXCEPTION 'Active lead required';
        END IF;

        v_follow_up := NULLIF(
            p_data->>'follow_up_at', ''
        )::timestamptz;

        IF v_follow_up IS NULL
            OR NOT isfinite(v_follow_up)
            OR v_follow_up <= clock_timestamp()
        THEN
            RAISE EXCEPTION 'Future follow-up time required';
        END IF;

        UPDATE public.crm_leads
        SET next_follow_up_at = v_follow_up
        WHERE id = v_lead_id;

        v_activity_type := 'task';
        v_activity_title := 'Lead follow-up scheduled';
        v_activity_description :=
            to_char(
                v_follow_up AT TIME ZONE 'UTC',
                'YYYY-MM-DD HH24:MI'
            ) || ' UTC';

    ELSIF p_operation = 'clear_follow_up' THEN

        IF v_lead.next_follow_up_at IS NULL THEN
            RETURN v_lead_id;
        END IF;

        UPDATE public.crm_leads
        SET next_follow_up_at = NULL
        WHERE id = v_lead_id;

        v_activity_type := 'task';
        v_activity_title := 'Lead follow-up cleared';

    -- =================================================
    -- RECORD CUSTOMER INTERACTIONS
    -- =================================================

    ELSIF p_operation = 'record_interaction' THEN

        v_activity_type := p_data->>'interaction_type';

        IF v_activity_type IS NULL
            OR v_activity_type NOT IN (
                'note', 'call', 'email',
                'sms', 'meeting'
            )
        THEN
            RAISE EXCEPTION 'Invalid interaction type';
        END IF;

        v_notes := NULLIF(
            trim(p_data->>'description'), ''
        );

        IF v_notes IS NULL
            OR char_length(v_notes) > 10000
        THEN
            RAISE EXCEPTION 'Invalid interaction description';
        END IF;

        UPDATE public.crm_leads
        SET
            last_contacted_at = CASE
                WHEN v_activity_type = 'note'
                    THEN last_contacted_at
                ELSE clock_timestamp()
            END,
            status = CASE
                WHEN status = 'new'
                    AND v_activity_type <> 'note'
                    THEN 'contacted'
                ELSE status
            END
        WHERE id = v_lead_id;

        v_activity_title :=
            initcap(v_activity_type) || ' recorded';

        v_activity_description := v_notes;

    -- =================================================
    -- TRANSACTIONAL LEAD CONVERSION
    -- =================================================

    ELSIF p_operation = 'convert' THEN

        IF v_lead.status <> 'qualified' THEN
            RAISE EXCEPTION 'Qualify lead before conversion';
        END IF;

        SELECT *
        INTO v_pipeline
        FROM public.crm_pipelines
        WHERE id = NULLIF(
            p_data->>'pipeline_id', ''
        )::uuid
          AND active = true
        FOR SHARE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Active pipeline required';
        END IF;

        SELECT *
        INTO v_stage
        FROM public.crm_pipeline_stages
        WHERE pipeline_id = v_pipeline.id
          AND active = true
          AND stage_type = 'open'
        ORDER BY sort_order
        LIMIT 1
        FOR SHARE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Pipeline has no active open stage';
        END IF;

        v_title := COALESCE(
            NULLIF(trim(p_data->>'title'), ''),
            v_lead.title
        );

        IF char_length(v_title) > 200 THEN
            RAISE EXCEPTION 'Opportunity title is too long';
        END IF;

        INSERT INTO public.crm_opportunities (
            contact_id,
            lead_id,
            pipeline_id,
            stage_id,
            title,
            estimated_value,
            status,
            created_by
        )
        VALUES (
            v_contact_id,
            v_lead_id,
            v_pipeline.id,
            v_stage.id,
            v_title,
            v_lead.estimated_budget,
            'open',
            v_actor
        )
        RETURNING id INTO v_opportunity_id;

        INSERT INTO public.crm_opportunity_history (
            opportunity_id,
            new_stage_id,
            new_status,
            changed_by,
            reason
        )
        VALUES (
            v_opportunity_id,
            v_stage.id,
            'open',
            v_actor,
            'Converted from qualified lead'
        );

        UPDATE public.crm_leads
        SET
            status = 'converted',
            next_follow_up_at = NULL
        WHERE id = v_lead_id;

        v_activity_type := 'pipeline_change';
        v_activity_title := 'Lead converted to opportunity';

        v_activity_description :=
            v_pipeline.name || ' / ' || v_stage.name;

    END IF;

    -- =================================================
    -- CENTRALIZED ACTIVITY HISTORY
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
        v_opportunity_id,
        v_activity_type,
        v_activity_title,
        v_activity_description,
        v_actor
    );

    RETURN v_lead_id;
END;
$$;

REVOKE ALL ON FUNCTION private.crm_manage_lead(
    text, uuid, timestamptz, jsonb
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION private.crm_manage_lead(
    text, uuid, timestamptz, jsonb
)
TO authenticated;

-- =====================================================
-- PUBLIC SECURITY-INVOKER RPC
-- =====================================================

CREATE FUNCTION public.crm_manage_lead(
    p_operation text,
    p_lead_id uuid DEFAULT NULL,
    p_expected_updated_at timestamptz DEFAULT NULL,
    p_data jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT private.crm_manage_lead(
        p_operation,
        p_lead_id,
        p_expected_updated_at,
        p_data
    );
$$;

REVOKE ALL ON FUNCTION public.crm_manage_lead(
    text, uuid, timestamptz, jsonb
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.crm_manage_lead(
    text, uuid, timestamptz, jsonb
)
TO authenticated;

COMMIT;