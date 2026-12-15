BEGIN;

-- Preserve the original registered-owner authorization.

CREATE FUNCTION private.is_registered_owner()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT private.account_access_allowed()
    AND EXISTS (
        SELECT 1
        FROM public.owner_administrators o
        JOIN public.user_roles r
          ON r.user_id = o.user_id
        JOIN auth.users u
          ON u.id = o.user_id
        WHERE o.user_id = auth.uid()
          AND r.role = 'admin'
          AND u.email_confirmed_at IS NOT NULL
          AND coalesce(u.is_anonymous, false) = false
    );
$$;

REVOKE ALL ON FUNCTION private.is_registered_owner()
FROM PUBLIC, anon, authenticated;

-- Shared administrative authorization.
-- Retain the existing function name for compatibility
-- with existing administrative policies and RPCs.

CREATE OR REPLACE FUNCTION private.is_owner_administrator()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT auth.uid() IS NOT NULL
    AND (
        private.is_registered_owner()
        OR private.employee_session_valid()
    );
$$;

REVOKE ALL ON FUNCTION private.is_owner_administrator()
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION private.is_owner_administrator()
TO authenticated;

-- Application-facing authorization check.
-- Uses the current authenticated user's session.

CREATE FUNCTION public.business_admin_authorized()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT private.is_owner_administrator();
$$;

REVOKE ALL ON FUNCTION public.business_admin_authorized()
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.business_admin_authorized()
TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;