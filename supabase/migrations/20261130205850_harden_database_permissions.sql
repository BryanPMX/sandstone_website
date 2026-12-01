-- Sandstone Real Estate Group
-- SEC.7: Database permission hardening
-- Addresses DB-001, DB-002 and DB-004.

-- Remove unnecessary execution privileges.
-- Preserve the automatic RLS event trigger.

REVOKE EXECUTE
ON FUNCTION public.rls_auto_enable()
FROM PUBLIC, anon, authenticated, service_role;

-- Remove excessive default permissions on future
-- public tables created by postgres.

ALTER DEFAULT PRIVILEGES
FOR ROLE postgres
IN SCHEMA public
REVOKE REFERENCES, TRIGGER, TRUNCATE, MAINTAIN
ON TABLES
FROM anon, authenticated;

-- Verify function execution restrictions.

DO $security$
BEGIN
    IF has_function_privilege(
        'anon',
        'public.rls_auto_enable()',
        'EXECUTE'
    ) THEN
        RAISE EXCEPTION 'Anonymous execution privilege remains';
    END IF;

    IF has_function_privilege(
        'authenticated',
        'public.rls_auto_enable()',
        'EXECUTE'
    ) THEN
        RAISE EXCEPTION 'Authenticated execution privilege remains';
    END IF;

    IF has_function_privilege(
        'service_role',
        'public.rls_auto_enable()',
        'EXECUTE'
    ) THEN
        RAISE EXCEPTION 'Service role execution privilege remains';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_event_trigger
        WHERE evtname = 'ensure_rls'
          AND evtenabled = 'O'
          AND evtfoid = 'public.rls_auto_enable()'::regprocedure
    ) THEN
        RAISE EXCEPTION 'Automatic RLS event trigger is missing or disabled';
    END IF;
END;
$security$;