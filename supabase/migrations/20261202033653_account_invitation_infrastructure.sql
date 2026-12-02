BEGIN;

CREATE TABLE public.account_invitations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email text NOT NULL,
    account_type text NOT NULL
        CHECK (account_type IN ('client', 'agent')),
    agent_slug text,
    status text NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'cancelled')),
    created_by uuid NOT NULL
        REFERENCES auth.users(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    cancelled_at timestamptz,
    cancelled_by uuid REFERENCES auth.users(id),

    CHECK (
        email = lower(btrim(email))
        AND char_length(email) BETWEEN 3 AND 254
    ),

    CHECK (
        (account_type = 'client' AND agent_slug IS NULL)
        OR
        (account_type = 'agent'
         AND agent_slug IS NOT NULL
         AND char_length(agent_slug) BETWEEN 1 AND 100)
    ),

    CHECK (expires_at > created_at),

    CHECK (
        (status = 'draft'
         AND cancelled_at IS NULL
         AND cancelled_by IS NULL)
        OR
        (status = 'cancelled'
         AND cancelled_at IS NOT NULL
         AND cancelled_by IS NOT NULL)
    )
);

CREATE UNIQUE INDEX account_invitations_draft_email
ON public.account_invitations (email)
WHERE status = 'draft';

CREATE UNIQUE INDEX account_invitations_draft_agent
ON public.account_invitations (agent_slug)
WHERE status = 'draft' AND account_type = 'agent';

CREATE INDEX account_invitations_created_at
ON public.account_invitations (created_at DESC);

ALTER TABLE public.account_invitations
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.account_invitations
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.account_invitations
TO authenticated;

CREATE POLICY account_invitations_owner_read
ON public.account_invitations
FOR SELECT TO authenticated
USING ((SELECT private.is_owner_administrator()));

CREATE POLICY account_access_enforcement
ON public.account_invitations
AS RESTRICTIVE
FOR ALL TO authenticated
USING ((SELECT private.account_access_allowed()))
WITH CHECK ((SELECT private.account_access_allowed()));

CREATE FUNCTION private.prepare_account_invitation(
    p_email text,
    p_account_type text,
    p_agent_slug text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    invitation_id uuid;
    normalized_email text;
BEGIN
    IF NOT private.is_owner_administrator() THEN
        RAISE EXCEPTION 'Unauthorized'
            USING ERRCODE = '42501';
    END IF;

    normalized_email := lower(btrim(p_email));

    IF normalized_email IS NULL
       OR char_length(normalized_email) > 254
       OR normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
       OR p_account_type IS NULL
       OR p_account_type NOT IN ('client', 'agent')
    THEN
        RAISE EXCEPTION 'Invalid invitation';
    END IF;

    IF p_account_type = 'agent' THEN
        IF p_agent_slug IS NULL
           OR p_agent_slug !~ '^[a-z0-9][a-z0-9-]{0,99}$'
        THEN
            RAISE EXCEPTION 'Invalid employee profile';
        END IF;

        IF EXISTS (
            SELECT 1
            FROM public.agent_accounts
            WHERE agent_slug = p_agent_slug
        ) THEN
            RAISE EXCEPTION 'Employee account already exists';
        END IF;
    ELSIF p_agent_slug IS NOT NULL THEN
        RAISE EXCEPTION 'Invalid client invitation';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM auth.users
        WHERE lower(email) = normalized_email
    ) THEN
        RAISE EXCEPTION 'Account already exists';
    END IF;

    INSERT INTO public.account_invitations (
        email,
        account_type,
        agent_slug,
        created_by,
        expires_at
    )
    VALUES (
        normalized_email,
        p_account_type,
        p_agent_slug,
        auth.uid(),
        now() + interval '7 days'
    )
    RETURNING id INTO invitation_id;

    INSERT INTO public.owner_audit_log (
        actor_id,
        action,
        details
    )
    VALUES (
        auth.uid(),
        'account_invitation_prepared',
        jsonb_build_object(
            'invitation_id', invitation_id,
            'account_type', p_account_type,
            'agent_slug', p_agent_slug
        )
    );

    RETURN invitation_id;
END;
$$;

REVOKE ALL ON FUNCTION
private.prepare_account_invitation(text, text, text)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
private.prepare_account_invitation(text, text, text)
TO authenticated;

CREATE FUNCTION public.prepare_account_invitation(
    p_email text,
    p_account_type text,
    p_agent_slug text DEFAULT NULL
)
RETURNS uuid
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT private.prepare_account_invitation(
        p_email, p_account_type, p_agent_slug
    );
$$;

REVOKE ALL ON FUNCTION
public.prepare_account_invitation(text, text, text)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.prepare_account_invitation(text, text, text)
TO authenticated;

CREATE FUNCTION private.cancel_account_invitation(
    p_invitation_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT private.is_owner_administrator() THEN
        RAISE EXCEPTION 'Unauthorized'
            USING ERRCODE = '42501';
    END IF;

    UPDATE public.account_invitations
    SET status = 'cancelled',
        cancelled_at = clock_timestamp(),
        cancelled_by = auth.uid()
    WHERE id = p_invitation_id
      AND status = 'draft';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Invitation unavailable'
            USING ERRCODE = '40001';
    END IF;

    INSERT INTO public.owner_audit_log (
        actor_id,
        action,
        details
    )
    VALUES (
        auth.uid(),
        'account_invitation_cancelled',
        jsonb_build_object(
            'invitation_id', p_invitation_id
        )
    );
END;
$$;

REVOKE ALL ON FUNCTION
private.cancel_account_invitation(uuid)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
private.cancel_account_invitation(uuid)
TO authenticated;

CREATE FUNCTION public.cancel_account_invitation(
    p_invitation_id uuid
)
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT private.cancel_account_invitation(p_invitation_id);
$$;

REVOKE ALL ON FUNCTION
public.cancel_account_invitation(uuid)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.cancel_account_invitation(uuid)
TO authenticated;

COMMIT;