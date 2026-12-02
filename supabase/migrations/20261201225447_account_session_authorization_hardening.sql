BEGIN;

-- Require an existing, non-expired authentication session
-- in addition to the account suspension and ban checks.

CREATE OR REPLACE FUNCTION private.account_access_allowed()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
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
        WHERE u.id = auth.uid()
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
    );
$$;

-- Preserve existing verified-user requirements.

CREATE OR REPLACE FUNCTION private.portal_verified_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT private.account_access_allowed()

    AND EXISTS (
        SELECT 1
        FROM auth.users AS u
        WHERE u.id = auth.uid()
          AND u.email_confirmed_at IS NOT NULL
          AND NOT coalesce(u.is_anonymous, false)
          AND (
              u.banned_until IS NULL
              OR u.banned_until <= now()
          )
    )

    AND coalesce(
        auth.jwt() ->> 'is_anonymous',
        'true'
    ) = 'false';
$$;

-- Apply the same session restrictions to privileged
-- owner administration and downstream owner RPCs.

CREATE OR REPLACE FUNCTION private.is_owner_administrator()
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

-- Retain a persistent session cutoff after suspension
-- records are removed during reactivation.

CREATE TABLE private.client_session_cutoffs (
    user_id uuid PRIMARY KEY
        REFERENCES auth.users(id) ON DELETE CASCADE,
    sessions_valid_after timestamptz NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE private.client_session_cutoffs
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE private.client_session_cutoffs
FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.account_access_allowed()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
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
$$;

-- Advance the cutoff on both suspension and reactivation.
-- Previously issued sessions cannot regain portal access
-- merely because an administrator restores the account.

CREATE FUNCTION private.advance_client_session_cutoff()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    target_user uuid;
BEGIN
    IF TG_OP = 'DELETE' THEN
        target_user := OLD.user_id;
    ELSE
        target_user := NEW.user_id;
    END IF;

    INSERT INTO private.client_session_cutoffs (
        user_id,
        sessions_valid_after,
        updated_at
    )
    VALUES (
        target_user,
        clock_timestamp(),
        clock_timestamp()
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
$$;

REVOKE ALL ON FUNCTION
    private.advance_client_session_cutoff()
FROM PUBLIC, anon, authenticated;

CREATE TRIGGER advance_client_session_cutoff
AFTER INSERT OR DELETE
ON public.client_account_suspensions
FOR EACH ROW
EXECUTE FUNCTION private.advance_client_session_cutoff();

-- Account lifecycle execution remains disabled.
-- Existing employee session authorization is preserved.

COMMIT;