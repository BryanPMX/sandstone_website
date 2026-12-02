BEGIN;

CREATE TABLE public.client_account_suspensions (
    user_id uuid PRIMARY KEY
        REFERENCES auth.users(id) ON DELETE CASCADE,
    suspended_at timestamptz NOT NULL DEFAULT now(),
    suspended_by uuid
        REFERENCES auth.users(id) ON DELETE SET NULL,
    reason text NOT NULL
        CHECK (char_length(reason) BETWEEN 1 AND 500)
);

ALTER TABLE public.client_account_suspensions
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.client_account_suspensions
    FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.client_account_suspensions
    TO authenticated;

GRANT ALL ON public.client_account_suspensions
    TO service_role;

CREATE POLICY client_suspensions_owner_read
ON public.client_account_suspensions
FOR SELECT
TO authenticated
USING (
    (SELECT private.is_owner_administrator())
);

CREATE FUNCTION private.account_access_allowed()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT
        auth.uid() IS NOT NULL
        AND NOT EXISTS (
            SELECT 1
            FROM public.client_account_suspensions s
            WHERE s.user_id = auth.uid()
        )
        AND EXISTS (
            SELECT 1
            FROM auth.users u
            WHERE u.id = auth.uid()
            AND (
                u.banned_until IS NULL
                OR u.banned_until <= now()
            )
        );
$$;

REVOKE ALL ON FUNCTION private.account_access_allowed()
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION private.account_access_allowed()
    TO authenticated, service_role;

DO $$
DECLARE
    target record;
BEGIN
    FOR target IN
        SELECT DISTINCT
            n.nspname AS schema_name,
            c.relname AS table_name
        FROM pg_class c
        JOIN pg_namespace n
            ON n.oid = c.relnamespace
        WHERE n.nspname IN ('public', 'storage')
          AND c.relkind IN ('r', 'p')
          AND c.relrowsecurity
          AND EXISTS (
              SELECT 1
              FROM pg_policy p
              WHERE p.polrelid = c.oid
                AND (
                    0::oid = ANY(p.polroles)
                    OR 'authenticated'::regrole::oid
                        = ANY(p.polroles)
                )
          )
    LOOP
        EXECUTE format(
            'CREATE POLICY account_access_enforcement
             ON %I.%I
             AS RESTRICTIVE
             FOR ALL
             TO authenticated
             USING (
                 (SELECT private.account_access_allowed())
             )
             WITH CHECK (
                 (SELECT private.account_access_allowed())
             )',
            target.schema_name,
            target.table_name
        );
    END LOOP;
END;
$$;

CREATE FUNCTION public.account_access_authorized()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT private.account_access_allowed();
$$;

REVOKE ALL ON FUNCTION public.account_access_authorized()
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.account_access_authorized()
    TO authenticated;

COMMIT;