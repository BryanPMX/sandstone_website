BEGIN;

ALTER TABLE public.crm_leads
    ADD COLUMN deleted_at timestamptz,
    ADD COLUMN deleted_by uuid,
    ADD COLUMN deletion_reason text;

ALTER TABLE public.crm_leads
    ADD CONSTRAINT crm_leads_deletion_consistency
    CHECK (
        (
            deleted_at IS NULL
            AND deleted_by IS NULL
            AND deletion_reason IS NULL
        )
        OR
        (
            deleted_at IS NOT NULL
            AND deleted_by IS NOT NULL
        )
    ),
    ADD CONSTRAINT crm_leads_deletion_reason_length
    CHECK (
        deletion_reason IS NULL
        OR char_length(deletion_reason) <= 1000
    );

CREATE INDEX crm_leads_deleted_at_idx
    ON public.crm_leads (deleted_at DESC)
    WHERE deleted_at IS NOT NULL;

CREATE INDEX crm_leads_visible_created_at_idx
    ON public.crm_leads (created_at DESC)
    WHERE deleted_at IS NULL;



CREATE FUNCTION private.crm_set_lead_deleted(
    p_lead_id uuid,
    p_expected_updated_at timestamptz,
    p_deleted boolean,
    p_reason text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_actor uuid := auth.uid();
    v_lead public.crm_leads%ROWTYPE;
    v_contact_id uuid;
    v_reason text;
BEGIN
    IF v_actor IS NULL
       OR private.is_owner_administrator() IS NOT TRUE
       OR private.account_access_allowed() IS NOT TRUE
    THEN
        RAISE EXCEPTION 'Business administrator authorization required'
            USING ERRCODE = '42501';
    END IF;

    IF p_lead_id IS NULL
       OR p_expected_updated_at IS NULL
       OR p_deleted IS NULL
    THEN
        RAISE EXCEPTION 'Invalid deletion request'
            USING ERRCODE = '22023';
    END IF;

    v_reason := NULLIF(btrim(p_reason), '');

    IF char_length(v_reason) > 1000 THEN
        RAISE EXCEPTION 'Deletion reason is too long'
            USING ERRCODE = '22023';
    END IF;

    SELECT contact_id
    INTO v_contact_id
    FROM public.crm_leads
    WHERE id = p_lead_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Lead not found'
            USING ERRCODE = 'P0002';
    END IF;

    PERFORM 1
    FROM public.crm_contacts
    WHERE id = v_contact_id
    FOR UPDATE;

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

    IF v_lead.updated_at IS DISTINCT FROM p_expected_updated_at THEN
        RAISE EXCEPTION 'Lead has changed. Refresh and try again.'
            USING ERRCODE = '40001';
    END IF;

    IF p_deleted = (v_lead.deleted_at IS NOT NULL) THEN
        RETURN v_lead.id;
    END IF;

    IF private.is_owner_administrator() IS NOT TRUE
       OR private.account_access_allowed() IS NOT TRUE
    THEN
        RAISE EXCEPTION 'Authorization changed'
            USING ERRCODE = '42501';
    END IF;

    UPDATE public.crm_leads
    SET
        deleted_at = CASE
            WHEN p_deleted THEN clock_timestamp()
            ELSE NULL
        END,
        deleted_by = CASE
            WHEN p_deleted THEN v_actor
            ELSE NULL
        END,
        deletion_reason = CASE
            WHEN p_deleted THEN v_reason
            ELSE NULL
        END
    WHERE id = v_lead.id;

    INSERT INTO public.owner_audit_log (
        actor_id,
        action,
        details
    )
    VALUES (
        v_actor,
        CASE
            WHEN p_deleted THEN 'crm_lead_deleted'
            ELSE 'crm_lead_restored'
        END,
        jsonb_build_object(
            'lead_id', v_lead.id,
            'contact_id', v_lead.contact_id,
            'previous_status', v_lead.status,
            'reason', CASE
                WHEN p_deleted THEN v_reason
                ELSE v_lead.deletion_reason
            END,
            'previous_deleted_at', v_lead.deleted_at,
            'previous_deleted_by', v_lead.deleted_by
        )
    );

    RETURN v_lead.id;
END;
$function$;

REVOKE ALL ON FUNCTION private.crm_set_lead_deleted(
    uuid, timestamptz, boolean, text
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION private.crm_set_lead_deleted(
    uuid, timestamptz, boolean, text
) TO authenticated;

CREATE FUNCTION public.crm_set_lead_deleted(
    p_lead_id uuid,
    p_expected_updated_at timestamptz,
    p_deleted boolean,
    p_reason text DEFAULT NULL
)
RETURNS uuid
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.crm_set_lead_deleted(
        p_lead_id,
        p_expected_updated_at,
        p_deleted,
        p_reason
    );
$function$;

REVOKE ALL ON FUNCTION public.crm_set_lead_deleted(
    uuid, timestamptz, boolean, text
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.crm_set_lead_deleted(
    uuid, timestamptz, boolean, text
) TO authenticated;

NOTIFY pgrst, 'reload schema';



CREATE FUNCTION private.crm_guard_deleted_lead()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
    IF OLD.deleted_at IS NOT NULL THEN
        IF NEW.deleted_at IS NOT NULL THEN
            RAISE EXCEPTION 'Restore this lead before editing it'
                USING ERRCODE = '55000';
        END IF;

        IF (
            to_jsonb(NEW)
            - ARRAY[
                'deleted_at',
                'deleted_by',
                'deletion_reason',
                'updated_at'
            ]
        ) IS DISTINCT FROM (
            to_jsonb(OLD)
            - ARRAY[
                'deleted_at',
                'deleted_by',
                'deletion_reason',
                'updated_at'
            ]
        ) THEN
            RAISE EXCEPTION 'Restoration cannot modify lead information'
                USING ERRCODE = '55000';
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.crm_guard_deleted_lead()
FROM PUBLIC, anon, authenticated;

CREATE TRIGGER crm_guard_deleted_lead
BEFORE UPDATE ON public.crm_leads
FOR EACH ROW
EXECUTE FUNCTION private.crm_guard_deleted_lead();


CREATE FUNCTION private.crm_guard_deleted_lead_reference()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_deleted_at timestamptz;
BEGIN
    IF NEW.lead_id IS NULL THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF NEW.lead_id IS NOT DISTINCT FROM OLD.lead_id
           AND NEW.contact_id IS NOT DISTINCT FROM OLD.contact_id
        THEN
            RETURN NEW;
        END IF;
    END IF;

    SELECT deleted_at
    INTO v_deleted_at
    FROM public.crm_leads
    WHERE id = NEW.lead_id
    FOR SHARE;

    IF v_deleted_at IS NOT NULL THEN
        RAISE EXCEPTION 'Cannot reference a deleted lead'
            USING ERRCODE = '55000';
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.crm_guard_deleted_lead_reference()
FROM PUBLIC, anon, authenticated;

CREATE TRIGGER crm_guard_deleted_lead_opportunity
BEFORE INSERT OR UPDATE OF lead_id, contact_id
ON public.crm_opportunities
FOR EACH ROW
EXECUTE FUNCTION private.crm_guard_deleted_lead_reference();

CREATE TRIGGER crm_guard_deleted_lead_activity
BEFORE INSERT OR UPDATE OF lead_id, contact_id
ON public.crm_activities
FOR EACH ROW
EXECUTE FUNCTION private.crm_guard_deleted_lead_reference();



-- Exclude deleted leads from active analytics.

CREATE OR REPLACE FUNCTION private.analytics_overview(p_start date, p_end date, p_scope text, p_agent_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
        JOIN contacts c ON c.id = l.contact_id WHERE l.deleted_at IS NULL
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
        WHERE t.status = 'closed' AND t.actual_close_date BETWEEN p_start AND p_end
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
$function$;

CREATE OR REPLACE FUNCTION private.analytics_advanced(p_start date, p_end date, p_scope text, p_agent_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
        JOIN contacts c ON c.id = l.contact_id WHERE l.deleted_at IS NULL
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
                            WHERE l.deleted_at IS NULL AND c.assigned_agent_id = a.user_id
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
$function$;

CREATE OR REPLACE FUNCTION private.crm_website_source_analytics()
 RETURNS TABLE(dimension text, source_value text, submission_count bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
    IF auth.uid() IS NULL
       OR private.is_owner_administrator() IS NOT TRUE
       OR private.account_access_allowed() IS NOT TRUE
    THEN
        RAISE EXCEPTION 'Owner authorization required.'
            USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    WITH original_sources AS (
        SELECT DISTINCT ON (s.lead_id)
            s.lead_id,
            s.form_type,
            NULLIF(
                s.payload #>> '{sourceTracking,pagePath}',
                ''
            ) AS page_path
        FROM private.website_lead_submissions AS s
        JOIN public.crm_leads AS l ON l.id = s.lead_id WHERE l.deleted_at IS NULL
        ORDER BY s.lead_id, s.created_at, s.id
    )
    SELECT
        'form'::text,
        s.form_type,
        count(*)
    FROM original_sources AS s
    GROUP BY s.form_type

    UNION ALL

    SELECT
        'page'::text,
        s.page_path,
        count(*)
    FROM original_sources AS s
    GROUP BY s.page_path;
END;
$function$;


-- Preserve automation history while retiring pending lead events.

CREATE FUNCTION private.crm_retire_deleted_lead_events()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
    IF OLD.deleted_at IS NULL
       AND NEW.deleted_at IS NOT NULL
    THEN
        UPDATE public.automation_events
        SET status = 'ignored',
            processed_at = clock_timestamp(),
            error_code = 'lead_deleted'
        WHERE source_entity_type = 'lead'
          AND source_entity_id = NEW.id
          AND status = 'pending';
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION
    private.crm_retire_deleted_lead_events()
FROM PUBLIC, anon, authenticated;

CREATE TRIGGER crm_retire_deleted_lead_events
AFTER UPDATE OF deleted_at ON public.crm_leads
FOR EACH ROW
EXECUTE FUNCTION private.crm_retire_deleted_lead_events();

-- Prevent the dispatcher from processing deleted lead events.

DO $patch$
DECLARE
    v_definition text;
    v_anchor text := 'IF v_event.contact_id IS NULL THEN';
    v_replacement text;
BEGIN
    SELECT pg_get_functiondef(
        'private.automation_dispatch_events(integer)'::regprocedure
    )
    INTO v_definition;

    IF strpos(v_definition, v_anchor) = 0 THEN
        RAISE EXCEPTION 'Unexpected automation dispatcher structure';
    END IF;

    v_replacement := $code$
IF v_event.source_entity_type = 'lead'
   AND NOT EXISTS (
       SELECT 1
       FROM public.crm_leads
       WHERE id = v_event.source_entity_id
         AND deleted_at IS NULL
   )
THEN
    UPDATE public.automation_events
    SET status = 'ignored',
        processed_at = now(),
        error_code = 'lead_deleted'
    WHERE id = v_event.id;

    v_ignored := v_ignored + 1;
    CONTINUE;
END IF;

IF v_event.contact_id IS NULL THEN
$code$;

    EXECUTE replace(
        v_definition,
        v_anchor,
        v_replacement
    );
END;
$patch$;

-- Prevent new enrollments from deleted or retired lead events.

DO $patch$
DECLARE
    v_definition text;
    v_anchor text := 'v_event_type := v_event.event_type;';
    v_replacement text;
BEGIN
    SELECT pg_get_functiondef(
        'private.automation_enroll_contact(uuid,uuid,uuid,uuid)'::regprocedure
    )
    INTO v_definition;

    IF strpos(v_definition, v_anchor) = 0 THEN
        RAISE EXCEPTION 'Unexpected enrollment function structure';
    END IF;

    v_replacement := $code$
IF v_event.source_entity_type = 'lead'
   AND (
       v_event.error_code IS NOT DISTINCT FROM 'lead_deleted'
       OR NOT EXISTS (
           SELECT 1
           FROM public.crm_leads
           WHERE id = v_event.source_entity_id
             AND deleted_at IS NULL
       )
   )
THEN
    RETURN NULL;
END IF;

v_event_type := v_event.event_type;
$code$;

    EXECUTE replace(
        v_definition,
        v_anchor,
        v_replacement
    );
END;
$patch$;


CREATE FUNCTION private.crm_guard_lead_automation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
    IF OLD.deleted_at IS NULL
       AND NEW.deleted_at IS NOT NULL
    THEN
        IF EXISTS (
            SELECT 1
            FROM public.automation_enrollments e
            JOIN public.automation_events a
              ON a.id = e.trigger_event_id
            WHERE a.source_entity_type = 'lead'
              AND a.source_entity_id = OLD.id
              AND e.status IN (
                  'pending', 'running', 'waiting', 'paused'
              )
        ) THEN
            RAISE EXCEPTION
                'Cancel outstanding lead automation before deleting this lead'
                USING ERRCODE = '55000';
        END IF;

        IF EXISTS (
            SELECT 1
            FROM public.automation_events a
            JOIN public.automation_enrollments e
              ON e.trigger_event_id = a.id
            JOIN public.automation_jobs j
              ON j.enrollment_id = e.id
            WHERE a.source_entity_type = 'lead'
              AND a.source_entity_id = OLD.id
              AND j.status IN (
                  'pending', 'retry', 'blocked',
                  'processing', 'uncertain'
              )
        ) THEN
            RAISE EXCEPTION
                'Resolve outstanding automation jobs before deleting this lead'
                USING ERRCODE = '55000';
        END IF;

        IF EXISTS (
            SELECT 1
            FROM public.automation_events a
            JOIN public.automation_enrollments e
              ON e.trigger_event_id = a.id
            JOIN public.automation_jobs j
              ON j.enrollment_id = e.id
            JOIN private.automation_communication_receipts r
              ON r.job_id = j.id
            JOIN public.communication_records c
              ON c.id = r.communication_id
            WHERE a.source_entity_type = 'lead'
              AND a.source_entity_id = OLD.id
              AND c.status IN (
                  'draft', 'queued', 'processing'
              )
        ) THEN
            RAISE EXCEPTION
                'Resolve outstanding communications before deleting this lead'
                USING ERRCODE = '55000';
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION
    private.crm_guard_lead_automation()
FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER crm_guard_lead_automation
BEFORE UPDATE OF deleted_at ON public.crm_leads
FOR EACH ROW
EXECUTE FUNCTION private.crm_guard_lead_automation();

-- Additional protection for communication release.

DO $patch$
DECLARE
    v_definition text;
    v_anchor text := 'AND j.status = ''completed''';
BEGIN
    SELECT pg_get_functiondef(
        'private.automation_communication_release_allowed(uuid)'::regprocedure
    )
    INTO v_definition;

    IF (
        length(v_definition) -
        length(replace(v_definition, v_anchor, ''))
    ) / length(v_anchor) <> 1 THEN
        RAISE EXCEPTION 'Unexpected communication release structure';
    END IF;

    EXECUTE replace(
        v_definition,
        v_anchor,
        v_anchor || $code$

        AND NOT EXISTS (
            SELECT 1
            FROM public.automation_events ae
            JOIN public.crm_leads l
              ON l.id = ae.source_entity_id
            WHERE ae.id = e.trigger_event_id
              AND ae.source_entity_type = 'lead'
              AND l.deleted_at IS NOT NULL
        )
$code$
    );
END;
$patch$;

COMMIT;
