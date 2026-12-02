BEGIN;

CREATE FUNCTION public.agent_dashboard_assignment_summary()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
    v_user_id uuid;
    v_agent_slug text;
    v_now timestamptz := statement_timestamp();
    v_result jsonb;
BEGIN
    v_user_id := auth.uid();

    IF v_user_id IS NULL
       OR public.account_access_authorized() IS NOT TRUE
       OR public.agent_session_authorized() IS NOT TRUE
    THEN
        RAISE EXCEPTION 'Agent authorization required'
            USING ERRCODE = '42501';
    END IF;

    SELECT a.agent_slug
    INTO v_agent_slug
    FROM public.agent_accounts a
    WHERE a.user_id = v_user_id
      AND a.active = true
      AND a.must_change_password = false
      AND a.removed_at IS NULL;

    IF v_agent_slug IS NULL THEN
        RAISE EXCEPTION 'Agent authorization required'
            USING ERRCODE = '42501';
    END IF;

    WITH assigned AS MATERIALIZED (
        SELECT ca.user_id
        FROM public.client_agent_assignments ca
        WHERE ca.agent_slug = v_agent_slug
    ),
    profile_counts AS (
        SELECT
            count(*) FILTER (
                WHERE p.interest IN ('buying', 'both')
            ) AS buyers,
            count(*) FILTER (
                WHERE p.interest IN ('selling', 'both')
            ) AS sellers
        FROM public.profiles p
        JOIN assigned a ON a.user_id = p.id
    ),
    showing_counts AS (
        SELECT
            count(*) FILTER (
                WHERE s.status = 'pending'
            ) AS pending,
            count(*) FILTER (
                WHERE s.status = 'confirmed'
                  AND s.confirmed_at >= v_now
            ) AS upcoming
        FROM public.showing_requests s
        JOIN assigned a ON a.user_id = s.user_id
    ),
    appointments AS (
        SELECT
            s.id,
            s.listing_id,
            s.confirmed_at
        FROM public.showing_requests s
        JOIN assigned a ON a.user_id = s.user_id
        WHERE s.status = 'confirmed'
          AND s.confirmed_at >= v_now
        ORDER BY s.confirmed_at, s.id
        LIMIT 5
    )
    SELECT jsonb_build_object(
        'assignedClients',
        (SELECT count(*) FROM assigned),

        'buyers',
        pc.buyers,

        'sellers',
        pc.sellers,

        'pendingShowings',
        sc.pending,

        'upcomingShowings',
        sc.upcoming,

        'activeJourneys',
        (
            SELECT count(*)
            FROM public.client_journeys j
            JOIN assigned a ON a.user_id = j.user_id
            WHERE j.completed_milestones < 5
        ),

        'documents',
        (
            SELECT count(*)
            FROM public.client_documents d
            JOIN assigned a ON a.user_id = d.user_id
        ),

        'appointments',
        (
            SELECT coalesce(
                jsonb_agg(
                    to_jsonb(ap)
                    ORDER BY ap.confirmed_at, ap.id
                ),
                '[]'::jsonb
            )
            FROM appointments ap
        )
    )
    INTO v_result
    FROM profile_counts pc
    CROSS JOIN showing_counts sc;

    RETURN v_result;
END;
$function$;

REVOKE ALL
ON FUNCTION public.agent_dashboard_assignment_summary()
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE
ON FUNCTION public.agent_dashboard_assignment_summary()
TO authenticated;

COMMIT;