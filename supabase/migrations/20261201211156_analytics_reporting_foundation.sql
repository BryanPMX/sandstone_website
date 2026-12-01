BEGIN;

CREATE INDEX IF NOT EXISTS analytics_contacts_created_idx
    ON public.crm_contacts (created_at);

CREATE INDEX IF NOT EXISTS analytics_contacts_agent_created_idx
    ON public.crm_contacts (assigned_agent_id, created_at);

CREATE INDEX IF NOT EXISTS analytics_leads_created_idx
    ON public.crm_leads (created_at);

CREATE INDEX IF NOT EXISTS analytics_opportunities_created_idx
    ON public.crm_opportunities (created_at);

CREATE INDEX IF NOT EXISTS analytics_transactions_closed_idx
    ON public.crm_transactions (actual_close_date);

CREATE INDEX IF NOT EXISTS analytics_tasks_agent_created_idx
    ON public.agent_tasks (agent_id, created_at);

CREATE INDEX IF NOT EXISTS analytics_communications_created_idx
    ON public.communication_records (created_at, channel);

CREATE INDEX IF NOT EXISTS analytics_enrollments_date_idx
    ON public.automation_enrollments (enrolled_at);

CREATE INDEX IF NOT EXISTS analytics_activities_date_idx
    ON public.crm_activities (occurred_at);

CREATE OR REPLACE FUNCTION private.analytics_validate_period(
    p_start date,
    p_end date
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
    IF p_start IS NULL
        OR p_end IS NULL
        OR p_end < p_start
        OR p_end - p_start > 366
    THEN
        RAISE EXCEPTION 'Invalid reporting period'
            USING ERRCODE = '22023';
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION private.analytics_validate_period(date,date)
FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.analytics_overview(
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
    v_owner boolean;
    v_agent uuid;
    v_start timestamptz;
    v_end timestamptz;
    v_result jsonb;
    v_financial jsonb;
    v_automation jsonb;
BEGIN
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Unauthorized'
            USING ERRCODE = '42501';
    END IF;

    PERFORM private.analytics_validate_period(p_start, p_end);

    v_owner := COALESCE(
        private.is_owner_administrator(), false
    );

    IF p_scope = 'owner' THEN
        IF NOT v_owner THEN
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
            AND p_agent_id <> v_user
        THEN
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
        SELECT
            c.id,
            c.client_user_id,
            c.created_at,
            c.assigned_agent_id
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
        SELECT
            l.id,
            l.status,
            l.source,
            l.created_at,
            l.next_follow_up_at
        FROM public.crm_leads l
        JOIN contacts c ON c.id = l.contact_id
    ),
    opportunities AS MATERIALIZED (
        SELECT
            o.id,
            o.status,
            o.pipeline_id,
            o.stage_id,
            o.created_at
        FROM public.crm_opportunities o
        JOIN contacts c ON c.id = o.contact_id
    ),
    tasks AS MATERIALIZED (
        SELECT t.id, t.status, t.created_at,
               t.completed_at, t.due_at
        FROM public.agent_tasks t
        WHERE (v_agent IS NULL OR t.agent_id = v_agent)
          AND (
              p_scope = 'owner'
              OR t.client_id IS NULL
              OR private.agent_can_access_client(t.client_id)
          )
    ),
    communications AS MATERIALIZED (
        SELECT
            r.id,
            r.channel,
            r.direction,
            r.status,
            r.created_at,
            r.sent_at,
            r.delivered_at
        FROM public.communication_records r
        WHERE (
            p_scope = 'owner' AND v_agent IS NULL
        ) OR (
            EXISTS (
                SELECT 1 FROM contacts c
                WHERE c.id = r.contact_id
            )
            AND (
                p_scope = 'owner'
                OR (
                    r.created_by = v_user
                    AND private.communication_can_access_contact(
                        r.contact_id
                    )
                )
            )
        )
    )
    SELECT jsonb_build_object(
        'scope', p_scope,
        'start', p_start,
        'end', p_end,
        'generatedAt', now(),
        'contacts', jsonb_build_object(
            'total', (SELECT count(*) FROM contacts),
            'new', (
                SELECT count(*) FROM contacts
                WHERE created_at >= v_start
                  AND created_at < v_end
            ),
            'linkedClients', (
                SELECT count(DISTINCT client_user_id)
                FROM contacts
            )
        ),
        'leads', jsonb_build_object(
            'total', (SELECT count(*) FROM leads),
            'new', (
                SELECT count(*) FROM leads
                WHERE created_at >= v_start
                  AND created_at < v_end
            ),
            'followUpsDue', (
                SELECT count(*) FROM leads
                WHERE next_follow_up_at >= v_start
                  AND next_follow_up_at < v_end
            ),
            'statuses', (
                SELECT COALESCE(jsonb_agg(to_jsonb(s)), '[]'::jsonb)
                FROM (
                    SELECT status AS label, count(*) AS value
                    FROM leads
                    GROUP BY status
                    ORDER BY value DESC
                ) s
            ),
            'sources', (
                SELECT COALESCE(jsonb_agg(to_jsonb(s)), '[]'::jsonb)
                FROM (
                    SELECT
                        COALESCE(NULLIF(source,''),'Unspecified') AS label,
                        count(*) AS value
                    FROM leads
                    WHERE created_at >= v_start
                      AND created_at < v_end
                    GROUP BY 1
                    ORDER BY value DESC
                ) s
            )
        ),
        'opportunities', jsonb_build_object(
            'total', (SELECT count(*) FROM opportunities),
            'new', (
                SELECT count(*) FROM opportunities
                WHERE created_at >= v_start
                  AND created_at < v_end
            ),
            'statuses', (
                SELECT COALESCE(jsonb_agg(to_jsonb(s)), '[]'::jsonb)
                FROM (
                    SELECT status AS label, count(*) AS value
                    FROM opportunities
                    GROUP BY status
                    ORDER BY value DESC
                ) s
            ),
            'pipeline', (
                SELECT COALESCE(jsonb_agg(to_jsonb(s)), '[]'::jsonb)
                FROM (
                    SELECT
                        p.name || ' / ' || st.name AS label,
                        count(*) AS value
                    FROM opportunities o
                    JOIN public.crm_pipelines p
                        ON p.id = o.pipeline_id
                    JOIN public.crm_pipeline_stages st
                        ON st.id = o.stage_id
                    GROUP BY p.name, st.name
                    ORDER BY p.name, st.name
                ) s
            )
        ),
        'tasks', jsonb_build_object(
            'created', (
                SELECT count(*) FROM tasks
                WHERE created_at >= v_start
                  AND created_at < v_end
            ),
            'completed', (
                SELECT count(*) FROM tasks
                WHERE completed_at >= v_start
                  AND completed_at < v_end
            ),
            'cohortCompletionRate', (
                SELECT round(
                    100.0 * count(*) FILTER (
                        WHERE completed_at IS NOT NULL
                          AND completed_at < v_end
                    ) / NULLIF(count(*), 0), 2
                )
                FROM tasks
                WHERE created_at >= v_start
                  AND created_at < v_end
            ),
            'statuses', (
                SELECT COALESCE(jsonb_agg(to_jsonb(s)), '[]'::jsonb)
                FROM (
                    SELECT status AS label, count(*) AS value
                    FROM tasks
                    GROUP BY status
                ) s
            )
        ),
        'communications', jsonb_build_object(
            'channels', (
                SELECT COALESCE(jsonb_agg(to_jsonb(s)), '[]'::jsonb)
                FROM (
                    SELECT
                        channel AS label,
                        count(*) AS value,
                        count(*) FILTER (
                            WHERE sent_at IS NOT NULL
                        ) AS sent,
                        count(*) FILTER (
                            WHERE delivered_at IS NOT NULL
                        ) AS delivered
                    FROM communications
                    WHERE direction = 'outbound'
                      AND created_at >= v_start
                      AND created_at < v_end
                    GROUP BY channel
                ) s
            ),
            'statuses', (
                SELECT COALESCE(jsonb_agg(to_jsonb(s)), '[]'::jsonb)
                FROM (
                    SELECT status AS label, count(*) AS value
                    FROM communications
                    WHERE created_at >= v_start
                      AND created_at < v_end
                    GROUP BY status
                ) s
            )
        ),
        'contactGrowth', (
            SELECT COALESCE(jsonb_agg(to_jsonb(s)), '[]'::jsonb)
            FROM (
                SELECT
                    to_char(d.day, 'YYYY-MM-DD') AS label,
                    COALESCE(c.total, 0) AS value
                FROM generate_series(
                    p_start::timestamp,
                    p_end::timestamp,
                    interval '1 day'
                ) AS d(day)
                LEFT JOIN (
                    SELECT
                        (created_at AT TIME ZONE 'America/Denver')::date AS day,
                        count(*) AS total
                    FROM contacts
                    WHERE created_at >= v_start
                      AND created_at < v_end
                    GROUP BY 1
                ) c ON c.day = d.day::date
                ORDER BY d.day
            ) s
        )
    )
    INTO v_result;

    IF p_scope = 'owner' THEN

        SELECT jsonb_build_object(
            'closedTransactions', count(*),
            'reportedSalePrices', count(t.final_sale_price),
            'transactionVolume', sum(t.final_sale_price),
            'reportedCommissions', count(t.gross_commission),
            'grossCommission', sum(t.gross_commission)
        )
        INTO v_financial
        FROM public.crm_transactions t
        JOIN public.crm_opportunities o
            ON o.id = t.opportunity_id
        JOIN public.crm_contacts c
            ON c.id = o.contact_id
        WHERE t.actual_close_date BETWEEN p_start AND p_end
          AND (v_agent IS NULL OR c.assigned_agent_id = v_agent);

        SELECT jsonb_build_object(
            'enrollments', count(*),
            'completed', count(*) FILTER (
                WHERE e.completed_at IS NOT NULL
                  AND e.completed_at < v_end
            ),
            'completionRate', round(
                100.0 * count(*) FILTER (
                    WHERE e.completed_at IS NOT NULL
                      AND e.completed_at < v_end
                ) / NULLIF(count(*), 0), 2
            )
        )
        INTO v_automation
        FROM public.automation_enrollments e
        JOIN public.crm_contacts c ON c.id = e.contact_id
        WHERE e.enrolled_at >= v_start
          AND e.enrolled_at < v_end
          AND (v_agent IS NULL OR c.assigned_agent_id = v_agent);

        v_result := v_result || jsonb_build_object(
            'financial', v_financial,
            'automation', v_automation
        );
    END IF;

    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION private.analytics_overview(date,date,text,uuid)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION private.analytics_overview(date,date,text,uuid)
TO authenticated;

CREATE OR REPLACE FUNCTION public.analytics_overview(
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
    SELECT private.analytics_overview(
        p_start, p_end, p_scope, p_agent_id
    );
$$;

REVOKE ALL ON FUNCTION public.analytics_overview(date,date,text,uuid)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.analytics_overview(date,date,text,uuid)
TO authenticated;

COMMIT;