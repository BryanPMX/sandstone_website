BEGIN;

CREATE FUNCTION public.crm_financial_summary()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
    v_result jsonb;
BEGIN

    IF auth.uid() IS NULL
        OR private.is_owner_administrator()
            IS DISTINCT FROM true
    THEN
        RAISE EXCEPTION 'Owner authorization required'
            USING ERRCODE = '42501';
    END IF;

    SELECT jsonb_build_object(

        'active_contract_value',
        COALESCE(
            SUM(contract_price) FILTER (
                WHERE status IN ('pending', 'under_contract')
            ), 0
        )::text,

        'estimated_commission',
        COALESCE(
            SUM(gross_commission) FILTER (
                WHERE status IN ('pending', 'under_contract')
            ), 0
        )::text,

        'closed_sales_volume',
        COALESCE(
            SUM(final_sale_price) FILTER (
                WHERE status = 'closed'
            ), 0
        )::text,

        'realized_commission',
        COALESCE(
            SUM(gross_commission) FILTER (
                WHERE status = 'closed'
            ), 0
        )::text,

        'active_transactions',
        COUNT(*) FILTER (
            WHERE status IN ('pending', 'under_contract')
        ),

        'closed_transactions',
        COUNT(*) FILTER (
            WHERE status = 'closed'
        ),

        'missing_commission_rate',
        COUNT(*) FILTER (
            WHERE status <> 'cancelled'
              AND commission_rate IS NULL
        ),

        'missing_active_contract_price',
        COUNT(*) FILTER (
            WHERE status IN ('pending', 'under_contract')
              AND contract_price IS NULL
        ),

        'missing_closed_commission',
        COUNT(*) FILTER (
            WHERE status = 'closed'
              AND gross_commission IS NULL
        ),

        'buyer_closed_volume',
        COALESCE(
            SUM(final_sale_price) FILTER (
                WHERE status = 'closed'
                  AND transaction_type = 'buyer'
            ), 0
        )::text,

        'seller_closed_volume',
        COALESCE(
            SUM(final_sale_price) FILTER (
                WHERE status = 'closed'
                  AND transaction_type = 'seller'
            ), 0
        )::text,

        'other_closed_volume',
        COALESCE(
            SUM(final_sale_price) FILTER (
                WHERE status = 'closed'
                  AND transaction_type = 'other'
            ), 0
        )::text,

        'buyer_realized_commission',
        COALESCE(
            SUM(gross_commission) FILTER (
                WHERE status = 'closed'
                  AND transaction_type = 'buyer'
            ), 0
        )::text,

        'seller_realized_commission',
        COALESCE(
            SUM(gross_commission) FILTER (
                WHERE status = 'closed'
                  AND transaction_type = 'seller'
            ), 0
        )::text,

        'other_realized_commission',
        COALESCE(
            SUM(gross_commission) FILTER (
                WHERE status = 'closed'
                  AND transaction_type = 'other'
            ), 0
        )::text

    )
    INTO v_result
    FROM public.crm_transactions;

    RETURN v_result;

END;
$function$;

REVOKE ALL ON FUNCTION public.crm_financial_summary()
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.crm_financial_summary()
    TO authenticated;

COMMIT;