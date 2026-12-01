BEGIN;

CREATE OR REPLACE FUNCTION private.analytics_advanced(
    p_start date,
    p_end date,
    p_scope text,
    p_agent_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user uuid := auth.uid();
    v_agent uuid;
    v_start timestamptz;
    v_end timestamptz;
    v_result jsonb;
    v_owner_data jsonb;
BEGIN
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Unauthorized'
            USING ERRCODE = '42501';
    END IF;

    PERFORM private.analytics_validate_period(
        p_start, p_end
    );

    IF p_scope = 'owner' THEN
        IF NOT COALESCE(
            private.is_owner_administrator(), false
        ) THEN
            RAISE EXCEPTION 'Owner access required'
                USING ERRCODE = '42501';
        END IF;

        v_agent := p_agent_id;

    ELSIF p_scope = 'agent' THEN
        IF NOT COALESCE(
            public.agent_session_authorized(), false
        ) THEN
            RAISE EXCEPTION 'Agent access required'
                USING ERRCODE = '42501';
        END IF;

        IF p_agent_id IS NOT NULL
           AND p_agent_id <> v_user THEN
            RAISE EXCEPTION 'Invalid agent scope'
                USING ERRCODE = '42501';
        END IF;

        v_agent := v_user;

    ELSE
        RAISE EXCEPTION 'Invalid reporting scope'
            USING ERRCODE = '22023';
    END IF;

    v_start := p_start::timestamp
        AT TIME ZONE 'America/Denver';

    v_end := (p_end + 1)::timestamp
        AT TIME ZONE 'America/Denver';

    WITH contacts AS MATERIALIZED (
        SELECT c.id
        FROM public.crm_contacts c
        WHERE c.archived_at IS NULL
          AND (
              v_agent IS NULL
              OR c.assigned_agent_id = v_agent
          )
          AND (
              p_scope = 'owner'
              OR private.crm_agent_can_access_contact(c.id)
          )
    ),
    leads AS MATERIALIZED (
        SELECT l.id, l.source, l.status, l.created_at
        FROM public.crm_leads l
        JOIN contacts c ON c.id = l.contact_id
    ),
    opportunities AS MATERIALIZED (
        SELECT o.id, o.status, o.closed_at,
               o.pipeline_id, o.created_at
        FROM public.crm_opportunities o
        JOIN contacts c ON c.id = o.contact_id
    ),
    activities AS MATERIALIZED (
        SELECT a.activity_type, a.occurred_at
        FROM public.crm_activities a
        JOIN contacts c ON c.id = a.contact_id
        WHERE a.occurred_at >= v_start
          AND a.occurred_at < v_end
    )
    SELECT jsonb_build_object(
        'scope', p_scope,
        'start', p_start,
        'end', p_end,

        'leadSources', (
            SELECT COALESCE(
                jsonb_agg(to_jsonb(s)), '[]'::jsonb
            )
            FROM (
                SELECT
                    COALESCE(
                        NULLIF(source, ''),
                        'Unspecified'
                    ) AS label,
                    count(*) AS total,
                    count(*) FILTER (
                        WHERE status = 'converted'
                    ) AS converted,
                    round(
                        100.0 * count(*) FILTER (
                            WHERE status = 'converted'
                        ) / NULLIF(count(*), 0), 2
                    ) AS rate
                FROM leads
                WHERE created_at >= v_start
                  AND created_at < v_end
                GROUP BY 1
                ORDER BY total DESC, label
            ) s
        ),

        'opportunityOutcomes', (
            SELECT jsonb_build_object(
                'won', count(*) FILTER (
                    WHERE status = 'won'
                ),
                'lost', count(*) FILTER (
                    WHERE status = 'lost'
                ),
                'winRate', round(
                    100.0 * count(*) FILTER (
                        WHERE status = 'won'
                    ) / NULLIF(count(*), 0), 2
                )
            )
            FROM opportunities
            WHERE closed_at >= v_start
              AND closed_at < v_end
              AND status IN ('won', 'lost')
        ),

        'pipelineOutcomes', (
            SELECT COALESCE(
                jsonb_agg(to_jsonb(s)), '[]'::jsonb
            )
            FROM (
                SELECT
                    p.name AS label,
                    count(*) AS total,
                    count(*) FILTER (
                        WHERE o.status = 'won'
                    ) AS won,
                    count(*) FILTER (
                        WHERE o.status = 'lost'
                    ) AS lost,
                    round(
                        100.0 * count(*) FILTER (
                            WHERE o.status = 'won'
                        ) / NULLIF(count(*), 0), 2
                    ) AS rate
                FROM opportunities o
                JOIN public.crm_pipelines p
                    ON p.id = o.pipeline_id
                WHERE o.closed_at >= v_start
                  AND o.closed_at < v_end
                  AND o.status IN ('won', 'lost')
                GROUP BY p.id, p.name
                ORDER BY p.name
            ) s
        ),

        'activities', (
            SELECT COALESCE(
                jsonb_agg(to_jsonb(s)), '[]'::jsonb
            )
            FROM (
                SELECT
                    activity_type AS label,
                    count(*) AS value
                FROM activities
                GROUP BY activity_type
                ORDER BY value DESC
            ) s
        )
    )
    INTO v_result;

    IF p_scope = 'owner' THEN

        SELECT jsonb_build_object(

            'transactionStatuses', (
                SELECT COALESCE(
                    jsonb_agg(to_jsonb(s)), '[]'::jsonb
                )
                FROM (
                    SELECT
                        t.status AS label,
                        count(*) AS value
                    FROM public.crm_transactions t
                    JOIN public.crm_opportunities o
                        ON o.id = t.opportunity_id
                    JOIN public.crm_contacts c
                        ON c.id = o.contact_id
                    WHERE v_agent IS NULL
                       OR c.assigned_agent_id = v_agent
                    GROUP BY t.status
                    ORDER BY t.status
                ) s
            ),

            'transactionTrend', (
                SELECT COALESCE(
                    jsonb_agg(to_jsonb(s)), '[]'::jsonb
                )
                FROM (
                    SELECT
                        to_char(
                            date_trunc(
                                'month',
                                t.actual_close_date::timestamp
                            ),
                            'YYYY-MM'
                        ) AS label,
                        count(*) AS closed,
                        sum(t.final_sale_price) AS volume,
                        sum(t.gross_commission) AS commission
                    FROM public.crm_transactions t
                    JOIN public.crm_opportunities o
                        ON o.id = t.opportunity_id
                    JOIN public.crm_contacts c
                        ON c.id = o.contact_id
                    WHERE t.status = 'closed'
                      AND t.actual_close_date
                          BETWEEN p_start AND p_end
                      AND (
                          v_agent IS NULL
                          OR c.assigned_agent_id = v_agent
                      )
                    GROUP BY 1
                    ORDER BY 1
                ) s
            ),

            'agentPerformance', (
                SELECT COALESCE(
                    jsonb_agg(to_jsonb(s)), '[]'::jsonb
                )
                FROM (
                    SELECT
                        a.agent_slug AS label,
                        a.active,

                        (
                            SELECT count(*)
                            FROM public.crm_contacts c
                            WHERE c.assigned_agent_id = a.user_id
                              AND c.archived_at IS NULL
                        ) AS contacts,

                        (
                            SELECT count(*)
                            FROM public.crm_leads l
                            JOIN public.crm_contacts c
                                ON c.id = l.contact_id
                            WHERE c.assigned_agent_id = a.user_id
                              AND c.archived_at IS NULL
                              AND l.created_at >= v_start
                              AND l.created_at < v_end
                        ) AS leads,

                        (
                            SELECT count(*)
                            FROM public.crm_opportunities o
                            JOIN public.crm_contacts c
                                ON c.id = o.contact_id
                            WHERE c.assigned_agent_id = a.user_id
                              AND o.status = 'won'
                              AND o.closed_at >= v_start
                              AND o.closed_at < v_end
                        ) AS won,

                        (
                            SELECT count(*)
                            FROM public.agent_tasks t
                            WHERE t.agent_id = a.user_id
                              AND t.completed_at >= v_start
                              AND t.completed_at < v_end
                        ) AS tasks,

                        (
                            SELECT count(*)
                            FROM public.crm_transactions t
                            JOIN public.crm_opportunities o
                                ON o.id = t.opportunity_id
                            JOIN public.crm_contacts c
                                ON c.id = o.contact_id
                            WHERE c.assigned_agent_id = a.user_id
                              AND t.status = 'closed'
                              AND t.actual_close_date
                                  BETWEEN p_start AND p_end
                        ) AS closed

                    FROM public.agent_accounts a
                    WHERE a.removed_at IS NULL
                      AND (
                          v_agent IS NULL
                          OR a.user_id = v_agent
                      )
                    ORDER BY a.agent_slug
                ) s
            ),

            'campaigns', (
                SELECT COALESCE(
                    jsonb_agg(to_jsonb(s)), '[]'::jsonb
                )
                FROM (
                    SELECT
                        c.status AS label,
                        count(*) AS value
                    FROM public.automation_campaigns c
                    WHERE c.created_at >= v_start
                      AND c.created_at < v_end
                    GROUP BY c.status
                    ORDER BY c.status
                ) s
            ),

            'campaignAudience', (
                SELECT jsonb_build_object(
                    'snapshots', count(*),
                    'matched', COALESCE(
                        sum(s.matched_count), 0
                    ),
                    'eligible', COALESCE(
                        sum(s.eligible_count), 0
                    )
                )
                FROM public.automation_campaign_snapshots s
                WHERE s.created_at >= v_start
                  AND s.created_at < v_end
            ),

            'audienceGrowth', (
                SELECT COALESCE(
                    jsonb_agg(to_jsonb(s)), '[]'::jsonb
                )
                FROM (
                    SELECT
                        to_char(
                            date_trunc(
                                'month',
                                c.created_at AT TIME ZONE
                                    'America/Denver'
                            ),
                            'YYYY-MM'
                        ) AS label,
                        count(*) AS value
                    FROM public.crm_contacts c
                    WHERE c.created_at >= v_start
                      AND c.created_at < v_end
                      AND c.archived_at IS NULL
                    GROUP BY 1
                    ORDER BY 1
                ) s
            )
        )
        INTO v_owner_data;

        v_result := v_result ||
            jsonb_build_object(
                'owner', v_owner_data
            );

    END IF;

    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION
    private.analytics_advanced(date,date,text,uuid)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    private.analytics_advanced(date,date,text,uuid)
TO authenticated;

CREATE OR REPLACE FUNCTION public.analytics_advanced(
    p_start date,
    p_end date,
    p_scope text,
    p_agent_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT private.analytics_advanced(
        p_start,
        p_end,
        p_scope,
        p_agent_id
    );
$$;

REVOKE ALL ON FUNCTION
    public.analytics_advanced(date,date,text,uuid)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.analytics_advanced(date,date,text,uuid)
TO authenticated;

CREATE INDEX IF NOT EXISTS
    analytics_opportunities_outcomes_idx
ON public.crm_opportunities (closed_at, status)
WHERE closed_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS
    analytics_tasks_completed_idx
ON public.agent_tasks (agent_id, completed_at)
WHERE completed_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS
    analytics_campaign_snapshots_date_idx
ON public.automation_campaign_snapshots (created_at);

COMMIT;