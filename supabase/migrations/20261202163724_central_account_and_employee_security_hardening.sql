BEGIN;

-- =====================================================
-- 1. CENTRAL ACCOUNT AUTHORIZATION
-- =====================================================

CREATE OR REPLACE FUNCTION private.account_access_allowed()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
    SELECT auth.uid() IS NOT NULL

    AND NOT EXISTS (
        SELECT 1
        FROM public.client_account_suspensions suspension
        WHERE suspension.user_id = auth.uid()
    )

    AND EXISTS (
        SELECT 1
        FROM auth.users u

        JOIN auth.sessions s
          ON s.user_id = u.id

        LEFT JOIN private.client_session_cutoffs cutoff
          ON cutoff.user_id = u.id

        WHERE u.id = auth.uid()

          AND u.email_confirmed_at IS NOT NULL

          AND NOT coalesce(u.is_anonymous, false)

          AND (
              u.banned_until IS NULL
              OR u.banned_until <= now()
          )

          AND s.id::text = auth.jwt() ->> 'session_id'

          AND (
              s.not_after IS NULL
              OR s.not_after > now()
          )

          AND (
              cutoff.user_id IS NULL
              OR s.created_at >= cutoff.sessions_valid_after
          )
    );
$function$;

REVOKE EXECUTE ON FUNCTION
    private.account_access_allowed()
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
    private.account_access_allowed()
TO authenticated, service_role;


-- =====================================================
-- 2. CLIENT SESSION CUTOFF CLEANUP
-- =====================================================

CREATE OR REPLACE FUNCTION private.advance_client_session_cutoff()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    target_user uuid;
    v_cutoff timestamptz;
BEGIN
    IF TG_OP = 'DELETE' THEN
        target_user := OLD.user_id;
    ELSE
        target_user := NEW.user_id;
    END IF;

    -- Do not recreate dependent records during a
    -- cascading deletion of the underlying Auth user.

    IF NOT EXISTS (
        SELECT 1
        FROM auth.users
        WHERE id = target_user
        FOR KEY SHARE
    ) THEN
        IF TG_OP = 'DELETE' THEN
            RETURN OLD;
        END IF;

        RAISE EXCEPTION 'Account no longer exists'
            USING ERRCODE = '23503';
    END IF;

    v_cutoff := clock_timestamp();

    INSERT INTO private.client_session_cutoffs (
        user_id,
        sessions_valid_after,
        updated_at
    )
    VALUES (
        target_user,
        v_cutoff,
        v_cutoff
    )
    ON CONFLICT (user_id)
    DO UPDATE SET
        sessions_valid_after = greatest(
            private.client_session_cutoffs.sessions_valid_after,
            EXCLUDED.sessions_valid_after
        ),
        updated_at = EXCLUDED.updated_at;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION
    private.advance_client_session_cutoff()
FROM PUBLIC, anon, authenticated, service_role;


-- =====================================================
-- 3. EMPLOYEE AUTHORIZATION
-- =====================================================

CREATE OR REPLACE FUNCTION private.employee_session_valid()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
    SELECT private.account_access_allowed()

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

REVOKE EXECUTE ON FUNCTION
    private.employee_session_valid()
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
    private.employee_session_valid()
TO authenticated;


-- =====================================================
-- 4. PROTECT PRIVATE SESSION RECORDS
-- =====================================================

REVOKE ALL ON TABLE
    private.client_session_cutoffs
FROM PUBLIC, anon, authenticated;

ALTER TABLE private.client_session_cutoffs
    ENABLE ROW LEVEL SECURITY;


-- =====================================================
-- 5. PROTECT INVITATION CREDENTIALS
-- =====================================================

REVOKE ALL ON TABLE
    private.account_invitation_credentials,
    private.account_invitation_provisioning,
    private.account_invitation_controls
FROM PUBLIC, anon, authenticated;

ALTER TABLE private.account_invitation_credentials
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE private.account_invitation_provisioning
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE private.account_invitation_controls
    ENABLE ROW LEVEL SECURITY;

COMMIT;