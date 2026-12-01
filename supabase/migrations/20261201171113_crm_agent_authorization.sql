-- Sandstone CRM agent authorization.
-- Preserve existing owner access and direct-write restrictions.

CREATE FUNCTION private.crm_agent_can_access_contact(
    p_contact_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
    SELECT
        private.employee_session_valid()
        AND EXISTS (
            SELECT 1
            FROM public.crm_contacts c
            WHERE c.id = p_contact_id
              AND c.assigned_agent_id = auth.uid()
              AND c.status <> 'archived'
              AND (
                  c.client_user_id IS NULL
                  OR private.agent_can_access_client(
                      c.client_user_id
                  )
              )
        );
$function$;

CREATE FUNCTION private.crm_agent_can_access_opportunity(
    p_opportunity_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
    SELECT EXISTS (
        SELECT 1
        FROM public.crm_opportunities o
        WHERE o.id = p_opportunity_id
          AND private.crm_agent_can_access_contact(
              o.contact_id
          )
    );
$function$;

REVOKE ALL ON FUNCTION
    private.crm_agent_can_access_contact(uuid)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
    private.crm_agent_can_access_opportunity(uuid)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    private.crm_agent_can_access_contact(uuid)
TO authenticated;

GRANT EXECUTE ON FUNCTION
    private.crm_agent_can_access_opportunity(uuid)
TO authenticated;

-- Contacts: assignment is mandatory.

CREATE POLICY crm_agent_read
ON public.crm_contacts
FOR SELECT
TO authenticated
USING (
    assigned_agent_id = (SELECT auth.uid())
    AND private.crm_agent_can_access_contact(id)
);

-- Leads and opportunities inherit contact authorization.

CREATE POLICY crm_agent_read
ON public.crm_leads
FOR SELECT
TO authenticated
USING (
    private.crm_agent_can_access_contact(contact_id)
);

CREATE POLICY crm_agent_read
ON public.crm_opportunities
FOR SELECT
TO authenticated
USING (
    private.crm_agent_can_access_contact(contact_id)
);

-- Contact activity and tag associations.

CREATE POLICY crm_agent_read
ON public.crm_activities
FOR SELECT
TO authenticated
USING (
    private.crm_agent_can_access_contact(contact_id)
);

CREATE POLICY crm_agent_read
ON public.crm_contact_tags
FOR SELECT
TO authenticated
USING (
    private.crm_agent_can_access_contact(contact_id)
);

CREATE POLICY crm_agent_read
ON public.crm_tags
FOR SELECT
TO authenticated
USING (
    (SELECT private.employee_session_valid())
);

-- Pipeline configuration is readable but not editable.
-- Historical pipelines remain visible when an assigned
-- opportunity references them.

CREATE POLICY crm_agent_read
ON public.crm_pipelines
FOR SELECT
TO authenticated
USING (
    (SELECT private.employee_session_valid())
    AND (
        active
        OR EXISTS (
            SELECT 1
            FROM public.crm_opportunities o
            WHERE o.pipeline_id = crm_pipelines.id
              AND private.crm_agent_can_access_contact(
                  o.contact_id
              )
        )
    )
);

CREATE POLICY crm_agent_read
ON public.crm_pipeline_stages
FOR SELECT
TO authenticated
USING (
    (SELECT private.employee_session_valid())
    AND (
        (
            active
            AND EXISTS (
                SELECT 1
                FROM public.crm_pipelines p
                WHERE p.id = crm_pipeline_stages.pipeline_id
                  AND p.active
            )
        )
        OR EXISTS (
            SELECT 1
            FROM public.crm_opportunities o
            WHERE o.stage_id = crm_pipeline_stages.id
              AND private.crm_agent_can_access_contact(
                  o.contact_id
              )
        )
    )
);

-- Opportunity movement history.

CREATE POLICY crm_agent_read
ON public.crm_opportunity_history
FOR SELECT
TO authenticated
USING (
    private.crm_agent_can_access_opportunity(
        opportunity_id
    )
);

-- Assigned transactions are readable.
-- Financial modification and transaction audit remain owner-only.

CREATE POLICY crm_agent_read
ON public.crm_transactions
FOR SELECT
TO authenticated
USING (
    private.crm_agent_can_access_opportunity(
        opportunity_id
    )
);

-- Supporting indexes.

CREATE INDEX crm_contacts_agent_workspace_idx
ON public.crm_contacts (
    assigned_agent_id,
    updated_at DESC
)
WHERE status <> 'archived';

CREATE INDEX crm_opportunities_contact_workspace_idx
ON public.crm_opportunities (
    contact_id,
    updated_at DESC
);

-- Verify the intended privilege boundary during migration.

DO $verification$
DECLARE
    v_table text;
BEGIN
    FOREACH v_table IN ARRAY ARRAY[
        'crm_contacts',
        'crm_leads',
        'crm_opportunities',
        'crm_activities',
        'crm_contact_tags',
        'crm_tags',
        'crm_pipelines',
        'crm_pipeline_stages',
        'crm_opportunity_history',
        'crm_transactions',
        'crm_pipeline_audit',
        'crm_transaction_history'
    ]
    LOOP
        IF NOT EXISTS (
            SELECT 1
            FROM pg_catalog.pg_class c
            JOIN pg_catalog.pg_namespace n
              ON n.oid = c.relnamespace
            WHERE n.nspname = 'public'
              AND c.relname = v_table
              AND c.relrowsecurity
        ) THEN
            RAISE EXCEPTION
                'RLS missing on %', v_table;
        END IF;

        IF pg_catalog.has_table_privilege(
            'anon',
            'public.' || v_table,
            'SELECT'
        ) THEN
            RAISE EXCEPTION
                'Anonymous read access on %', v_table;
        END IF;

        IF pg_catalog.has_table_privilege(
            'authenticated',
            'public.' || v_table,
            'INSERT'
        )
        OR pg_catalog.has_table_privilege(
            'authenticated',
            'public.' || v_table,
            'UPDATE'
        )
        OR pg_catalog.has_table_privilege(
            'authenticated',
            'public.' || v_table,
            'DELETE'
        ) THEN
            RAISE EXCEPTION
                'Unexpected direct write access on %',
                v_table;
        END IF;
    END LOOP;
END;
$verification$;