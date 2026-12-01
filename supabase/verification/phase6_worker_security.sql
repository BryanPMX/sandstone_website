BEGIN;

DO $check$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
          AND p.proname = 'communication_worker_claim_channel'
          AND has_function_privilege(
              'service_role',p.oid,'EXECUTE'
          )
          AND NOT has_function_privilege(
              'authenticated',p.oid,'EXECUTE'
          )
          AND NOT has_function_privilege(
              'anon',p.oid,'EXECUTE'
          )
    ) THEN
        RAISE EXCEPTION 'Active channel worker permissions invalid';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname IN ('public','private')
          AND p.proname = 'communication_worker_claim'
          AND (
              has_function_privilege(
                  'service_role',p.oid,'EXECUTE'
              )
              OR has_function_privilege(
                  'authenticated',p.oid,'EXECUTE'
              )
              OR has_function_privilege(
                  'anon',p.oid,'EXECUTE'
              )
          )
    ) THEN
        RAISE EXCEPTION 'Retired worker is accessible';
    END IF;

    RAISE NOTICE 'Active and retired worker permissions passed';
END;
$check$;

SET LOCAL ROLE service_role;

SELECT set_config(
    'request.jwt.claims',
    '{"role":"service_role"}',
    true
);

DO $check$
DECLARE
    v_result jsonb;
BEGIN
    v_result :=
        public.automation_worker_dispatch_events(1);

    IF v_result->>'status' IS DISTINCT FROM 'disabled' THEN
        RAISE EXCEPTION
            'Unexpected dispatcher response: %',v_result;
    END IF;

    RAISE NOTICE 'Event dispatcher disabled: %',v_result;

    v_result :=
        public.automation_worker_process_jobs(1);

    IF v_result->>'status' IS DISTINCT FROM 'disabled' THEN
        RAISE EXCEPTION
            'Unexpected job processor response: %',v_result;
    END IF;

    RAISE NOTICE 'Job processor disabled: %',v_result;

    v_result :=
        public.automation_worker_release_communications(1);

    IF v_result->>'status' IS DISTINCT FROM 'disabled' THEN
        RAISE EXCEPTION
            'Unexpected release response: %',v_result;
    END IF;

    RAISE NOTICE 'Communication release disabled: %',v_result;
END;
$check$;

ROLLBACK;