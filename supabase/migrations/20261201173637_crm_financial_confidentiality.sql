-- Protect commission information from direct authenticated reads.

REVOKE SELECT ON public.crm_opportunities
FROM PUBLIC, anon, authenticated;

GRANT SELECT (
    id,
    contact_id,
    lead_id,
    pipeline_id,
    stage_id,
    title,
    estimated_value,
    expected_close_date,
    property_address,
    listing_id,
    status,
    lost_reason,
    notes,
    closed_at,
    created_by,
    created_at,
    updated_at
)
ON public.crm_opportunities TO authenticated;

REVOKE SELECT ON public.crm_transactions
FROM PUBLIC, anon, authenticated;

GRANT SELECT (
    id,
    opportunity_id,
    transaction_type,
    property_address,
    listing_id,
    status,
    contract_price,
    final_sale_price,
    contract_date,
    inspection_deadline,
    financing_deadline,
    expected_close_date,
    actual_close_date,
    notes,
    created_by,
    created_at,
    updated_at
)
ON public.crm_transactions TO authenticated;

-- Owner-only opportunity commission access.

CREATE FUNCTION private.crm_owner_opportunity_financials(
    p_ids uuid[]
)
RETURNS TABLE (
    id uuid,
    estimated_commission numeric
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
    IF auth.uid() IS NULL
       OR private.is_owner_administrator()
          IS DISTINCT FROM true
    THEN
        RAISE EXCEPTION 'Owner authorization required'
            USING ERRCODE = '42501';
    END IF;

    IF p_ids IS NULL
       OR cardinality(p_ids) > 1000
    THEN
        RAISE EXCEPTION 'Invalid opportunity selection'
            USING ERRCODE = '22023';
    END IF;

    RETURN QUERY
    SELECT o.id, o.estimated_commission
    FROM public.crm_opportunities o
    WHERE o.id = ANY(p_ids);
END;
$function$;

CREATE FUNCTION public.crm_owner_opportunity_financials(
    p_ids uuid[]
)
RETURNS TABLE (
    id uuid,
    estimated_commission numeric
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT *
    FROM private.crm_owner_opportunity_financials(p_ids);
$function$;

-- Owner-only transaction commission access.

CREATE FUNCTION private.crm_owner_transaction_financials(
    p_ids uuid[]
)
RETURNS TABLE (
    id uuid,
    commission_rate numeric,
    gross_commission numeric
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
    IF auth.uid() IS NULL
       OR private.is_owner_administrator()
          IS DISTINCT FROM true
    THEN
        RAISE EXCEPTION 'Owner authorization required'
            USING ERRCODE = '42501';
    END IF;

    IF p_ids IS NULL
       OR cardinality(p_ids) > 1000
    THEN
        RAISE EXCEPTION 'Invalid transaction selection'
            USING ERRCODE = '22023';
    END IF;

    RETURN QUERY
    SELECT t.id, t.commission_rate, t.gross_commission
    FROM public.crm_transactions t
    WHERE t.id = ANY(p_ids);
END;
$function$;

CREATE FUNCTION public.crm_owner_transaction_financials(
    p_ids uuid[]
)
RETURNS TABLE (
    id uuid,
    commission_rate numeric,
    gross_commission numeric
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT *
    FROM private.crm_owner_transaction_financials(p_ids);
$function$;

-- Preserve the existing financial summary implementation.
-- Its existing owner authorization check remains intact.

ALTER FUNCTION public.crm_financial_summary()
SET SCHEMA private;

ALTER FUNCTION private.crm_financial_summary()
SECURITY DEFINER;

CREATE FUNCTION public.crm_financial_summary()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.crm_financial_summary();
$function$;

REVOKE ALL ON FUNCTION
    private.crm_owner_opportunity_financials(uuid[]),
    public.crm_owner_opportunity_financials(uuid[]),
    private.crm_owner_transaction_financials(uuid[]),
    public.crm_owner_transaction_financials(uuid[]),
    private.crm_financial_summary(),
    public.crm_financial_summary()
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    private.crm_owner_opportunity_financials(uuid[]),
    public.crm_owner_opportunity_financials(uuid[]),
    private.crm_owner_transaction_financials(uuid[]),
    public.crm_owner_transaction_financials(uuid[]),
    private.crm_financial_summary(),
    public.crm_financial_summary()
TO authenticated;

-- Fail the migration if sensitive direct access remains.

DO $verify$
BEGIN
    IF has_column_privilege(
        'authenticated',
        'public.crm_opportunities',
        'estimated_commission',
        'SELECT'
    ) OR has_column_privilege(
        'authenticated',
        'public.crm_transactions',
        'commission_rate',
        'SELECT'
    ) OR has_column_privilege(
        'authenticated',
        'public.crm_transactions',
        'gross_commission',
        'SELECT'
    ) THEN
        RAISE EXCEPTION 'Financial column protection failed';
    END IF;

    IF NOT has_column_privilege(
        'authenticated',
        'public.crm_transactions',
        'contract_price',
        'SELECT'
    ) OR NOT has_column_privilege(
        'authenticated',
        'public.crm_opportunities',
        'estimated_value',
        'SELECT'
    ) THEN
        RAISE EXCEPTION 'Operational column access missing';
    END IF;
END;
$verify$;

NOTIFY pgrst, 'reload schema';