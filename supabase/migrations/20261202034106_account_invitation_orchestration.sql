BEGIN;

-- Internal credential issuance.
-- Requires an authorized owner and explicit activation.

CREATE FUNCTION private.issue_account_invitation(
    p_invitation_id uuid,
    p_token_hash text
)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    invitation public.account_invitations%ROWTYPE;
    expiration timestamptz;
BEGIN
    IF NOT private.is_owner_administrator() THEN
        RAISE EXCEPTION 'Unauthorized'
            USING ERRCODE = '42501';
    END IF;

    PERFORM 1
    FROM private.account_invitation_controls
    WHERE singleton = true
      AND token_issuance_enabled = true
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Invitation issuance disabled'
            USING ERRCODE = '42501';
    END IF;

    IF p_token_hash IS NULL
       OR p_token_hash !~ '^[a-f0-9]{64}$'
    THEN
        RAISE EXCEPTION 'Invalid credential';
    END IF;

    SELECT *
    INTO invitation
    FROM public.account_invitations
    WHERE id = p_invitation_id
    FOR UPDATE;

    IF NOT FOUND
       OR invitation.status <> 'draft'
       OR invitation.expires_at <= clock_timestamp()
    THEN
        RAISE EXCEPTION 'Invitation unavailable';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM private.account_invitation_provisioning
        WHERE invitation_id = p_invitation_id
    ) THEN
        RAISE EXCEPTION 'Invitation already accepted';
    END IF;

    expiration := least(
        invitation.expires_at,
        clock_timestamp() + interval '24 hours'
    );

    INSERT INTO private.account_invitation_credentials (
        invitation_id,
        token_hash,
        issued_at,
        expires_at
    )
    VALUES (
        p_invitation_id,
        p_token_hash,
        clock_timestamp(),
        expiration
    )
    ON CONFLICT (invitation_id)
    DO UPDATE SET
        token_hash = EXCLUDED.token_hash,
        issued_at = EXCLUDED.issued_at,
        expires_at = EXCLUDED.expires_at,
        revoked_at = NULL
    WHERE
        private.account_invitation_credentials.consumed_at
        IS NULL;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Credential already consumed';
    END IF;

    INSERT INTO public.owner_audit_log (
        actor_id,
        action,
        details
    )
    VALUES (
        auth.uid(),
        'account_invitation_credential_issued',
        jsonb_build_object(
            'invitation_id', p_invitation_id,
            'expires_at', expiration
        )
    );

    RETURN expiration;
END;
$$;

REVOKE ALL ON FUNCTION
private.issue_account_invitation(uuid, text)
FROM PUBLIC, anon, authenticated, service_role;


-- Atomic acceptance.
-- This version accepts existing verified client identities only.
-- Employee provisioning requires a separate trusted workflow.

CREATE FUNCTION private.consume_account_invitation(
    p_invitation_id uuid,
    p_token_hash text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    invitation public.account_invitations%ROWTYPE;
    recipient_id uuid;
    operation uuid;
BEGIN
    recipient_id := auth.uid();

    IF recipient_id IS NULL
       OR NOT private.account_access_allowed()
    THEN
        RAISE EXCEPTION 'Unauthorized'
            USING ERRCODE = '42501';
    END IF;

    PERFORM 1
    FROM private.account_invitation_controls
    WHERE singleton = true
      AND acceptance_enabled = true
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Invitation acceptance disabled'
            USING ERRCODE = '42501';
    END IF;

    IF p_token_hash IS NULL
       OR p_token_hash !~ '^[a-f0-9]{64}$'
    THEN
        RAISE EXCEPTION 'Invitation unavailable';
    END IF;

    -- Lock invitation before credential and provisioning rows.
    -- Cancellation follows the same lock ordering.

    SELECT *
    INTO invitation
    FROM public.account_invitations
    WHERE id = p_invitation_id
    FOR UPDATE;

    IF NOT FOUND
       OR invitation.status <> 'draft'
       OR invitation.account_type <> 'client'
       OR invitation.expires_at <= clock_timestamp()
    THEN
        RAISE EXCEPTION 'Invitation unavailable';
    END IF;

    PERFORM 1
    FROM auth.users
    WHERE id = recipient_id
      AND lower(email) = invitation.email
      AND email_confirmed_at IS NOT NULL
      AND NOT coalesce(is_anonymous, false)
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Invitation unavailable';
    END IF;

    PERFORM 1
    FROM public.user_roles
    WHERE user_id = recipient_id
      AND role = 'client'
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Invitation unavailable';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.owner_administrators
        WHERE user_id = recipient_id
    ) OR EXISTS (
        SELECT 1
        FROM public.agent_accounts
        WHERE user_id = recipient_id
    ) THEN
        RAISE EXCEPTION 'Invitation unavailable';
    END IF;

    IF NOT private.invitation_recipient_eligible(
        p_invitation_id,
        p_token_hash
    ) THEN
        RAISE EXCEPTION 'Invitation unavailable';
    END IF;

    UPDATE private.account_invitation_credentials
    SET consumed_at = clock_timestamp(),
        consumed_by = recipient_id
    WHERE invitation_id = p_invitation_id
      AND token_hash = p_token_hash
      AND consumed_at IS NULL
      AND revoked_at IS NULL
      AND expires_at > clock_timestamp()
      AND invitation.expires_at > clock_timestamp();

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Invitation unavailable';
    END IF;

    INSERT INTO private.account_invitation_provisioning (
        invitation_id,
        auth_user_id,
        status
    )
    VALUES (
        p_invitation_id,
        recipient_id,
        'pending'
    )
    RETURNING operation_id INTO operation;

    RETURN operation;
END;
$$;

REVOKE ALL ON FUNCTION
private.consume_account_invitation(uuid, text)
FROM PUBLIC, anon, authenticated, service_role;


-- Administrative cancellation must not invalidate
-- an invitation that has already been accepted.

CREATE OR REPLACE FUNCTION private.cancel_account_invitation(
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

    PERFORM 1
    FROM public.account_invitations
    WHERE id = p_invitation_id
      AND status = 'draft'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Invitation unavailable'
            USING ERRCODE = '40001';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM private.account_invitation_credentials
        WHERE invitation_id = p_invitation_id
          AND consumed_at IS NOT NULL
    ) OR EXISTS (
        SELECT 1
        FROM private.account_invitation_provisioning
        WHERE invitation_id = p_invitation_id
    ) THEN
        RAISE EXCEPTION 'Invitation already accepted'
            USING ERRCODE = '40001';
    END IF;

    UPDATE public.account_invitations
    SET status = 'cancelled',
        cancelled_at = clock_timestamp(),
        cancelled_by = auth.uid()
    WHERE id = p_invitation_id;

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


-- Keep all execution paths disabled.
-- No public issuance or acceptance RPC is created.
-- No Auth users are created or modified.
-- No employee roles are assigned.

COMMIT;