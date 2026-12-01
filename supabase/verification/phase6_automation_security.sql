BEGIN READ ONLY;

DO $check$
DECLARE
    v_table record;
    v_function record;
    v_role text;
BEGIN
    FOR v_table IN
        SELECT
            n.nspname AS schema_name,
            c.relname AS table_name,
            c.oid,
            c.relrowsecurity
        FROM pg_class c
        JOIN pg_namespace n
            ON n.oid = c.relnamespace
        WHERE n.nspname IN ('public','private')
          AND c.relkind IN ('r','p')
          AND (
              c.relname LIKE 'automation_%'
              OR c.relname LIKE 'communication_%'
          )
    LOOP
        IF NOT v_table.relrowsecurity THEN
            RAISE EXCEPTION
                'RLS disabled: %.%',
                v_table.schema_name,
                v_table.table_name;
        END IF;

        IF has_table_privilege(
            'anon',v_table.oid,'SELECT'
        ) OR has_any_column_privilege(
            'anon',v_table.oid,'SELECT'
        ) THEN
            RAISE EXCEPTION
                'Anonymous read access: %.%',
                v_table.schema_name,
                v_table.table_name;
        END IF;

        FOREACH v_role IN ARRAY
            ARRAY['anon','authenticated','service_role']
        LOOP
            IF has_table_privilege(
                v_role,v_table.oid,'INSERT'
            ) OR has_table_privilege(
                v_role,v_table.oid,'UPDATE'
            ) OR has_table_privilege(
                v_role,v_table.oid,'DELETE'
            ) OR has_table_privilege(
                v_role,v_table.oid,'TRUNCATE'
            ) OR has_any_column_privilege(
                v_role,v_table.oid,'INSERT'
            ) OR has_any_column_privilege(
                v_role,v_table.oid,'UPDATE'
            ) THEN
                RAISE EXCEPTION
                    'Unexpected direct write: % on %.%',
                    v_role,
                    v_table.schema_name,
                    v_table.table_name;
            END IF;
        END LOOP;

        IF v_table.schema_name = 'private'
           AND (
               has_table_privilege(
                   'authenticated',v_table.oid,'SELECT'
               )
               OR has_any_column_privilege(
                   'authenticated',v_table.oid,'SELECT'
               )
               OR has_table_privilege(
                   'service_role',v_table.oid,'SELECT'
               )
               OR has_any_column_privilege(
                   'service_role',v_table.oid,'SELECT'
               )
           )
        THEN
            RAISE EXCEPTION
                'Private table exposed: %',
                v_table.table_name;
        END IF;
    END LOOP;

    RAISE NOTICE 'RLS and direct table permissions passed';

    FOR v_function IN
        SELECT
            n.nspname AS schema_name,
            p.proname AS function_name,
            p.oid,
            p.prosecdef
        FROM pg_proc p
        JOIN pg_namespace n
            ON n.oid = p.pronamespace
        WHERE n.nspname IN ('public','private')
          AND (
              p.proname LIKE 'automation_%'
              OR p.proname LIKE 'communication_%'
          )
    LOOP
        IF has_function_privilege(
            'anon',v_function.oid,'EXECUTE'
        ) THEN
            RAISE EXCEPTION
                'Anonymous function access: %.%',
                v_function.schema_name,
                v_function.function_name;
        END IF;

        IF v_function.schema_name = 'public'
           AND v_function.prosecdef
        THEN
            RAISE EXCEPTION
                'Public security definer: %',
                v_function.function_name;
        END IF;

        IF v_function.function_name LIKE 'automation_worker_%'
           OR v_function.function_name LIKE 'communication_worker_%'
        THEN
            IF has_function_privilege(
                'authenticated',v_function.oid,'EXECUTE'
            ) THEN
                RAISE EXCEPTION
                    'Staff can invoke worker: %.%',
                    v_function.schema_name,
                    v_function.function_name;
            END IF;

            IF v_function.function_name = 'communication_worker_claim'
               AND has_function_privilege(
                   'service_role',v_function.oid,'EXECUTE'
               )
            THEN
                RAISE EXCEPTION
                    'Retired worker remains executable: %.%',
                    v_function.schema_name,
                    v_function.function_name;
            END IF;

            IF v_function.schema_name = 'public'
               AND v_function.function_name <> 'communication_worker_claim'
               AND NOT has_function_privilege(
                   'service_role',v_function.oid,'EXECUTE'
               )
            THEN
                RAISE EXCEPTION
                    'Service worker permission missing: %',
                    v_function.function_name;
            END IF;
        END IF;
    END LOOP;

    RAISE NOTICE 'RPC exposure and worker isolation passed';

    IF NOT EXISTS (
        SELECT 1
        FROM public.automation_settings
        WHERE id = 1
          AND NOT execution_enabled
          AND NOT marketing_enabled
          AND NOT communication_release_enabled
          AND development_mode
    ) THEN
        RAISE EXCEPTION 'Unsafe automation settings';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.communication_settings
        WHERE id = 1
          AND NOT outbound_enabled
          AND NOT email_enabled
          AND NOT sms_enabled
          AND NOT marketing_enabled
          AND development_mode
    ) THEN
        RAISE EXCEPTION 'Unsafe communication settings';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.communication_channels
        WHERE enabled
    ) THEN
        RAISE EXCEPTION 'Communication channel enabled';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.communication_queue
    ) THEN
        RAISE EXCEPTION 'Unexpected communication queue records';
    END IF;

    RAISE NOTICE 'Execution and delivery safeguards passed';

    IF has_column_privilege(
        'authenticated',
        'public.automation_events',
        'payload',
        'SELECT'
    ) THEN
        RAISE EXCEPTION 'Automation event payload exposed';
    END IF;

    IF has_column_privilege(
        'authenticated',
        'public.automation_executions',
        'result',
        'SELECT'
    ) THEN
        RAISE EXCEPTION 'Execution result payload exposed';
    END IF;

    IF has_column_privilege(
        'authenticated',
        'public.automation_jobs',
        'lock_token',
        'SELECT'
    ) THEN
        RAISE EXCEPTION 'Worker lock token exposed';
    END IF;

    IF has_column_privilege(
        'authenticated',
        'public.communication_consents',
        'evidence',
        'SELECT'
    ) THEN
        RAISE EXCEPTION 'Consent evidence exposed';
    END IF;

    RAISE NOTICE 'Sensitive column restrictions passed';
END;
$check$;

SELECT
    n.nspname AS schema_name,
    count(*) AS protected_tables
FROM pg_class c
JOIN pg_namespace n
    ON n.oid = c.relnamespace
WHERE n.nspname IN ('public','private')
  AND c.relkind IN ('r','p')
  AND (
      c.relname LIKE 'automation_%'
      OR c.relname LIKE 'communication_%'
  )
GROUP BY n.nspname
ORDER BY n.nspname;

SELECT
    n.nspname AS schema_name,
    count(*) AS functions
FROM pg_proc p
JOIN pg_namespace n
    ON n.oid = p.pronamespace
WHERE n.nspname IN ('public','private')
  AND (
      p.proname LIKE 'automation_%'
      OR p.proname LIKE 'communication_%'
  )
GROUP BY n.nspname
ORDER BY n.nspname;

SELECT
    tablename,
    policyname,
    roles,
    cmd,
    qual
FROM pg_policies
WHERE schemaname = 'public'
  AND (
      tablename LIKE 'automation_%'
      OR tablename LIKE 'communication_%'
  )
ORDER BY tablename,policyname;

SELECT
    p.proname AS rpc,
    pg_get_function_identity_arguments(p.oid) AS arguments,
    has_function_privilege(
        'authenticated',p.oid,'EXECUTE'
    ) AS staff_execute,
    has_function_privilege(
        'service_role',p.oid,'EXECUTE'
    ) AS service_execute
FROM pg_proc p
JOIN pg_namespace n
    ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND (
      p.proname LIKE 'automation_%'
      OR p.proname LIKE 'communication_%'
  )
ORDER BY p.proname;

SELECT
    c.relname AS table_name,
    t.tgname AS trigger_name,
    t.tgenabled AS enabled
FROM pg_trigger t
JOIN pg_class c
    ON c.oid = t.tgrelid
WHERE NOT t.tgisinternal
  AND (
      t.tgname LIKE '%automation%'
      OR t.tgname LIKE '%communication%'
  )
ORDER BY c.relname,t.tgname;

SELECT
    execution_enabled,
    marketing_enabled,
    communication_release_enabled,
    development_mode,
    max_jobs_per_run,
    hourly_execution_limit
FROM public.automation_settings;

SELECT
    outbound_enabled,
    email_enabled,
    sms_enabled,
    marketing_enabled,
    development_mode
FROM public.communication_settings;

SELECT 'workflows' AS entity,count(*) AS records
FROM public.automation_workflows
UNION ALL
SELECT 'versions',count(*)
FROM public.automation_workflow_versions
UNION ALL
SELECT 'enrollments',count(*)
FROM public.automation_enrollments
UNION ALL
SELECT 'jobs',count(*)
FROM public.automation_jobs
UNION ALL
SELECT 'executions',count(*)
FROM public.automation_executions
UNION ALL
SELECT 'events',count(*)
FROM public.automation_events
UNION ALL
SELECT 'segments',count(*)
FROM public.automation_segments
UNION ALL
SELECT 'campaigns',count(*)
FROM public.automation_campaigns
UNION ALL
SELECT 'campaign snapshots',count(*)
FROM public.automation_campaign_snapshots
UNION ALL
SELECT 'campaign recipients',count(*)
FROM public.automation_campaign_recipients
UNION ALL
SELECT 'communications',count(*)
FROM public.communication_records
UNION ALL
SELECT 'communication queue',count(*)
FROM public.communication_queue;

ROLLBACK;