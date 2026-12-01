CREATE FUNCTION private.crm_agent_manage_lead(
    p_operation text,
    p_lead_id uuid,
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
    v_contact_id uuid;
    v_contact public.crm_contacts%ROWTYPE;
    v_lead public.crm_leads%ROWTYPE;
    v_id uuid;
    v_title text;
    v_source text;
    v_interest text;
    v_priority text;
    v_budget numeric;
    v_notes text;
    v_status text;
    v_follow_up timestamptz;
    v_activity_type text;
    v_activity_title text;
    v_description text;
BEGIN

    IF v_actor IS NULL
       OR private.employee_session_valid()
          IS DISTINCT FROM true
    THEN
        RAISE EXCEPTION 'Active employee session required'
            USING ERRCODE = '42501';
    END IF;

    IF p_operation IS NULL OR p_operation NOT IN (
        'create',
        'edit',
        'set_status',
        'schedule_follow_up',
        'clear_follow_up',
        'record_interaction'
    ) THEN
        RAISE EXCEPTION 'Unsupported lead operation'
            USING ERRCODE = '22023';
    END IF;

    IF p_data IS NULL
       OR jsonb_typeof(p_data) <> 'object'
       OR octet_length(p_data::text) > 100000
    THEN
        RAISE EXCEPTION 'Invalid operation data'
            USING ERRCODE = '22023';
    END IF;

    IF p_operation = 'create' THEN

        v_contact_id :=
            NULLIF(p_data->>'contact_id', '')::uuid;

    ELSE

        SELECT contact_id
        INTO v_contact_id
        FROM public.crm_leads
        WHERE id = p_lead_id;

    END IF;

    -- Lock the contact before the lead.
    -- This follows the existing CRM mutation lock order.

    SELECT *
    INTO v_contact
    FROM public.crm_contacts
    WHERE id = v_contact_id
      AND assigned_agent_id = v_actor
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Contact unavailable'
            USING ERRCODE = '42501';
    END IF;

    IF v_contact.status <> 'active'
       OR private.crm_agent_can_access_contact(
           v_contact_id
       ) IS DISTINCT FROM true
    THEN
        RAISE EXCEPTION 'Contact unavailable'
            USING ERRCODE = '42501';
    END IF;

    IF p_operation <> 'create' THEN

        SELECT *
        INTO v_lead
        FROM public.crm_leads
        WHERE id = p_lead_id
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

        IF v_lead.status = 'converted'
           AND p_operation <> 'record_interaction'
        THEN
            RAISE EXCEPTION 'Converted lead is protected';
        END IF;

        v_id := v_lead.id;

    END IF;

    IF p_operation IN ('create', 'edit') THEN

        v_title := btrim(
            COALESCE(p_data->>'title', '')
        );

        v_source := COALESCE(
            NULLIF(btrim(p_data->>'source'), ''),
            'manual'
        );

        v_interest := COALESCE(
            p_data->>'interest', 'unknown'
        );

        v_priority := COALESCE(
            p_data->>'priority', 'normal'
        );

        v_budget :=
            NULLIF(p_data->>'estimated_budget', '')::numeric;

        v_notes :=
            NULLIF(btrim(p_data->>'notes'), '');

        IF char_length(v_title) NOT BETWEEN 1 AND 200
           OR char_length(v_source) > 100
           OR char_length(COALESCE(v_notes, '')) > 20000
           OR v_interest NOT IN (
               'buying',
               'selling',
               'both',
               'investing',
               'unknown'
           )
           OR v_priority NOT IN (
               'low',
               'normal',
               'high',
               'urgent'
           )
        THEN
            RAISE EXCEPTION 'Invalid lead details'
                USING ERRCODE = '22023';
        END IF;

        IF v_budget IS NOT NULL AND (
            v_budget::text IN (
                'NaN', 'Infinity', '-Infinity'
            )
            OR v_budget < 0
            OR v_budget > 999999999999.99
        ) THEN
            RAISE EXCEPTION 'Invalid estimated budget'
                USING ERRCODE = '22023';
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
            RETURNING id INTO v_id;

            v_activity_title := 'Lead created';

        ELSE

            UPDATE public.crm_leads
            SET title = v_title,
                source = v_source,
                interest = v_interest,
                priority = v_priority,
                estimated_budget = v_budget,
                notes = v_notes
            WHERE id = v_id;

            v_activity_title := 'Lead details updated';

        END IF;

        v_activity_type := 'system';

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
            RETURN v_id;
        END IF;

        IF NOT (
            (
                v_lead.status = 'new'
                AND v_status IN (
                    'contacted', 'qualified',
                    'unqualified', 'lost'
                )
            )
            OR (
                v_lead.status = 'contacted'
                AND v_status IN (
                    'qualified', 'unqualified', 'lost'
                )
            )
            OR (
                v_lead.status = 'qualified'
                AND v_status IN (
                    'contacted', 'unqualified', 'lost'
                )
            )
            OR (
                v_lead.status IN ('unqualified', 'lost')
                AND v_status = 'new'
            )
        ) THEN
            RAISE EXCEPTION 'Invalid status transition';
        END IF;

        UPDATE public.crm_leads
        SET status = v_status,
            next_follow_up_at = CASE
                WHEN v_status IN ('lost', 'unqualified')
                    THEN NULL
                ELSE next_follow_up_at
            END
        WHERE id = v_id;

        v_activity_type := 'status_change';
        v_activity_title := 'Lead status updated';
        v_description :=
            v_lead.status || ' -> ' || v_status;

    ELSIF p_operation = 'schedule_follow_up' THEN

        IF v_lead.status NOT IN (
            'new', 'contacted', 'qualified'
        ) THEN
            RAISE EXCEPTION 'Lead is not active';
        END IF;

        v_follow_up :=
            NULLIF(p_data->>'follow_up_at', '')::timestamptz;

        IF v_follow_up IS NULL
           OR NOT isfinite(v_follow_up)
           OR v_follow_up <= clock_timestamp()
        THEN
            RAISE EXCEPTION 'Future follow-up required';
        END IF;

        UPDATE public.crm_leads
        SET next_follow_up_at = v_follow_up
        WHERE id = v_id;

        v_activity_type := 'task';
        v_activity_title := 'Lead follow-up scheduled';
        v_description :=
            to_char(
                v_follow_up AT TIME ZONE 'UTC',
                'YYYY-MM-DD HH24:MI'
            ) || ' UTC';

    ELSIF p_operation = 'clear_follow_up' THEN

        IF v_lead.next_follow_up_at IS NULL THEN
            RETURN v_id;
        END IF;

        UPDATE public.crm_leads
        SET next_follow_up_at = NULL
        WHERE id = v_id;

        v_activity_type := 'task';
        v_activity_title := 'Lead follow-up cleared';

    ELSIF p_operation = 'record_interaction' THEN

        v_activity_type := p_data->>'interaction_type';

        v_description :=
            btrim(COALESCE(p_data->>'description', ''));

        IF v_activity_type IS NULL
           OR v_activity_type NOT IN (
               'note', 'call', 'email', 'sms', 'meeting'
           )
           OR char_length(v_description)
              NOT BETWEEN 1 AND 10000
        THEN
            RAISE EXCEPTION 'Invalid interaction';
        END IF;

        UPDATE public.crm_leads
        SET last_contacted_at = CASE
                WHEN v_activity_type <> 'note'
                    THEN clock_timestamp()
                ELSE last_contacted_at
            END,
            status = CASE
                WHEN status = 'new'
                     AND v_activity_type <> 'note'
                    THEN 'contacted'
                ELSE status
            END
        WHERE id = v_id;

        v_activity_title :=
            initcap(v_activity_type) || ' recorded';

    END IF;

    -- Recheck authorization before recording the mutation.

    IF private.employee_session_valid()
       IS DISTINCT FROM true
       OR private.crm_agent_can_access_contact(
           v_contact_id
       ) IS DISTINCT FROM true
    THEN
        RAISE EXCEPTION 'Assignment or session changed'
            USING ERRCODE = '42501';
    END IF;

    INSERT INTO public.crm_activities (
        contact_id,
        lead_id,
        activity_type,
        title,
        description,
        performed_by
    )
    VALUES (
        v_contact_id,
        v_id,
        v_activity_type,
        v_activity_title,
        v_description,
        v_actor
    );

    RETURN v_id;

END;
$function$;

REVOKE ALL ON FUNCTION private.crm_agent_manage_lead(
    text, uuid, timestamptz, jsonb
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION private.crm_agent_manage_lead(
    text, uuid, timestamptz, jsonb
) TO authenticated;

CREATE FUNCTION public.crm_agent_manage_lead(
    p_operation text,
    p_lead_id uuid DEFAULT NULL,
    p_expected_updated_at timestamptz DEFAULT NULL,
    p_data jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.crm_agent_manage_lead(
        p_operation,
        p_lead_id,
        p_expected_updated_at,
        p_data
    );
$function$;

REVOKE ALL ON FUNCTION public.crm_agent_manage_lead(
    text, uuid, timestamptz, jsonb
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.crm_agent_manage_lead(
    text, uuid, timestamptz, jsonb
) TO authenticated;