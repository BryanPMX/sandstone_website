BEGIN;

CREATE FUNCTION private.crm_edit_opportunity(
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

    v_opportunity public.crm_opportunities%ROWTYPE;
    v_pipeline_id uuid;

    v_title text;
    v_address text;
    v_listing_id text;
    v_notes text;

    v_value numeric;
    v_commission numeric;
    v_close_date date;

BEGIN

    IF v_actor IS NULL
        OR private.is_owner_administrator()
            IS DISTINCT FROM true
    THEN
        RAISE EXCEPTION 'Owner authorization required'
            USING ERRCODE = '42501';
    END IF;

    IF p_data IS NULL
        OR jsonb_typeof(p_data) <> 'object'
        OR octet_length(p_data::text) > 100000
    THEN
        RAISE EXCEPTION 'Invalid opportunity data'
            USING ERRCODE = '22023';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM jsonb_object_keys(p_data) AS fields(key)
        WHERE key NOT IN (
            'title',
            'estimated_value',
            'estimated_commission',
            'expected_close_date',
            'property_address',
            'listing_id',
            'notes'
        )
    ) THEN
        RAISE EXCEPTION 'Unsupported opportunity field'
            USING ERRCODE = '22023';
    END IF;

    SELECT pipeline_id
    INTO v_pipeline_id
    FROM public.crm_opportunities
    WHERE id = p_opportunity_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Opportunity not found'
            USING ERRCODE = 'P0002';
    END IF;

    PERFORM 1
    FROM public.crm_pipelines
    WHERE id = v_pipeline_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Pipeline not found';
    END IF;

    SELECT *
    INTO v_opportunity
    FROM public.crm_opportunities
    WHERE id = p_opportunity_id
      AND pipeline_id = v_pipeline_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Opportunity not found';
    END IF;

    IF v_opportunity.updated_at
        IS DISTINCT FROM p_expected_updated_at
    THEN
        RAISE EXCEPTION 'Opportunity changed'
            USING ERRCODE = '40001';
    END IF;

    IF v_opportunity.status <> 'open' THEN
        RAISE EXCEPTION
            'Closed opportunities are read-only';
    END IF;

    v_title := v_opportunity.title;
    v_address := v_opportunity.property_address;
    v_listing_id := v_opportunity.listing_id;
    v_notes := v_opportunity.notes;
    v_value := v_opportunity.estimated_value;
    v_commission := v_opportunity.estimated_commission;
    v_close_date := v_opportunity.expected_close_date;

    IF p_data ? 'title' THEN
        v_title := NULLIF(trim(p_data->>'title'), '');
    END IF;

    IF p_data ? 'property_address' THEN
        v_address :=
            NULLIF(trim(p_data->>'property_address'), '');
    END IF;

    IF p_data ? 'listing_id' THEN
        v_listing_id :=
            NULLIF(trim(p_data->>'listing_id'), '');
    END IF;

    IF p_data ? 'notes' THEN
        v_notes :=
            NULLIF(trim(p_data->>'notes'), '');
    END IF;

    IF p_data ? 'estimated_value' THEN
        v_value :=
            NULLIF(p_data->>'estimated_value', '')::numeric;
    END IF;

    IF p_data ? 'estimated_commission' THEN
        v_commission :=
            NULLIF(p_data->>'estimated_commission', '')::numeric;
    END IF;

    IF p_data ? 'expected_close_date' THEN
        v_close_date :=
            NULLIF(p_data->>'expected_close_date', '')::date;
    END IF;

    IF v_title IS NULL
        OR char_length(v_title) > 200
    THEN
        RAISE EXCEPTION 'Invalid opportunity title';
    END IF;

    IF char_length(v_address) > 500
        OR char_length(v_listing_id) > 200
        OR char_length(v_notes) > 20000
    THEN
        RAISE EXCEPTION 'Opportunity field exceeds maximum length';
    END IF;

    IF v_value IS NOT NULL AND (
        v_value < 0
        OR v_value > 999999999999.99
        OR v_value::text IN ('NaN', 'Infinity', '-Infinity')
    ) THEN
        RAISE EXCEPTION 'Invalid estimated value';
    END IF;

    IF v_commission IS NOT NULL AND (
        v_commission < 0
        OR v_commission > 999999999999.99
        OR v_commission::text IN ('NaN', 'Infinity', '-Infinity')
    ) THEN
        RAISE EXCEPTION 'Invalid estimated commission';
    END IF;

    IF v_close_date IS NOT NULL
        AND NOT isfinite(v_close_date)
    THEN
        RAISE EXCEPTION 'Invalid closing date';
    END IF;

    -- Preserve transaction-specific financial records.

    IF EXISTS (
        SELECT 1
        FROM public.crm_transactions
        WHERE opportunity_id = p_opportunity_id
          AND status IN ('under_contract', 'closed')
    ) AND (
        v_address IS DISTINCT FROM v_opportunity.property_address
        OR v_listing_id IS DISTINCT FROM v_opportunity.listing_id
    ) THEN
        RAISE EXCEPTION
            'Property identity is locked by the associated transaction';
    END IF;

    UPDATE public.crm_opportunities
    SET
        title = v_title,
        estimated_value = v_value,
        estimated_commission = v_commission,
        expected_close_date = v_close_date,
        property_address = v_address,
        listing_id = v_listing_id,
        notes = v_notes
    WHERE id = p_opportunity_id;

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
        v_opportunity.contact_id,
        v_opportunity.lead_id,
        p_opportunity_id,
        'system',
        'Opportunity details updated',
        'Opportunity information updated by owner',
        v_actor
    );

    RETURN p_opportunity_id;

END;
$function$;

REVOKE ALL ON FUNCTION private.crm_edit_opportunity(
    uuid, timestamptz, jsonb
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION private.crm_edit_opportunity(
    uuid, timestamptz, jsonb
) TO authenticated;

CREATE FUNCTION public.crm_edit_opportunity(
    p_opportunity_id uuid,
    p_expected_updated_at timestamptz,
    p_data jsonb
)
RETURNS uuid
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.crm_edit_opportunity(
        p_opportunity_id,
        p_expected_updated_at,
        p_data
    );
$function$;

REVOKE ALL ON FUNCTION public.crm_edit_opportunity(
    uuid, timestamptz, jsonb
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.crm_edit_opportunity(
    uuid, timestamptz, jsonb
) TO authenticated;

COMMIT;