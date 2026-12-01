BEGIN;

ALTER TABLE public.agent_accounts
ADD COLUMN IF NOT EXISTS sessions_valid_after timestamptz
NOT NULL DEFAULT now();

CREATE OR REPLACE FUNCTION private.invalidate_employee_sessions()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
    IF OLD.active IS DISTINCT FROM NEW.active
       OR OLD.must_change_password IS DISTINCT FROM NEW.must_change_password
       OR OLD.password_reset_version IS DISTINCT FROM NEW.password_reset_version
       OR OLD.removed_at IS DISTINCT FROM NEW.removed_at
    THEN
        NEW.sessions_valid_after := clock_timestamp();
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.invalidate_employee_sessions()
FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS invalidate_employee_sessions
ON public.agent_accounts;

CREATE TRIGGER invalidate_employee_sessions
BEFORE UPDATE ON public.agent_accounts
FOR EACH ROW
EXECUTE FUNCTION private.invalidate_employee_sessions();

CREATE OR REPLACE FUNCTION private.employee_session_valid()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
    SELECT auth.uid() IS NOT NULL
    AND EXISTS (
        SELECT 1
        FROM public.agent_accounts aa
        JOIN public.user_roles r
          ON r.user_id = aa.user_id
        JOIN auth.users u
          ON u.id = aa.user_id
        JOIN auth.sessions s
          ON s.user_id = aa.user_id
        WHERE aa.user_id = auth.uid()
          AND r.role = 'agent'
          AND aa.active
          AND aa.removed_at IS NULL
          AND NOT aa.must_change_password
          AND u.email_confirmed_at IS NOT NULL
          AND NOT coalesce(u.is_anonymous, false)
          AND (
              u.banned_until IS NULL
              OR u.banned_until <= now()
          )
          AND s.id::text = auth.jwt() ->> 'session_id'
          AND s.created_at >= aa.sessions_valid_after
          AND (
              s.not_after IS NULL
              OR s.not_after > now()
          )
    );
$function$;

REVOKE ALL ON FUNCTION private.employee_session_valid()
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION private.employee_session_valid()
TO authenticated;

CREATE OR REPLACE FUNCTION private.agent_can_access_client(
    target_client uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
    SELECT private.employee_session_valid()
    AND EXISTS (
        SELECT 1
        FROM public.agent_accounts aa
        JOIN public.client_agent_assignments a
          ON a.agent_slug = aa.agent_slug
        WHERE aa.user_id = auth.uid()
          AND a.user_id = target_client
    );
$function$;

REVOKE ALL ON FUNCTION private.agent_can_access_client(uuid)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION private.agent_can_access_client(uuid)
TO authenticated;

COMMIT;