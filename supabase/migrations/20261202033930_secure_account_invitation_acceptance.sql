BEGIN;

-- Invitation secrets are deliberately separated from
-- the owner-facing invitation directory.

CREATE TABLE private.account_invitation_credentials (
    invitation_id uuid PRIMARY KEY
        REFERENCES public.account_invitations(id)
        ON DELETE CASCADE,

    token_hash text NOT NULL UNIQUE
        CHECK (token_hash ~ '^[a-f0-9]{64}$'),

    issued_at timestamptz NOT NULL DEFAULT now(),

    expires_at timestamptz NOT NULL,

    consumed_at timestamptz,

    consumed_by uuid
        REFERENCES auth.users(id),

    revoked_at timestamptz,

    CHECK (expires_at > issued_at),

    CHECK (
        (consumed_at IS NULL AND consumed_by IS NULL)
        OR
        (consumed_at IS NOT NULL AND consumed_by IS NOT NULL)
    ),

    CHECK (
        consumed_at IS NULL OR revoked_at IS NULL
    )
);

ALTER TABLE private.account_invitation_credentials
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON private.account_invitation_credentials
FROM PUBLIC, anon, authenticated, service_role;

-- Persist future provisioning operations independently
-- from invitation delivery and Auth account creation.

CREATE TABLE private.account_invitation_provisioning (
    invitation_id uuid PRIMARY KEY
        REFERENCES public.account_invitations(id)
        ON DELETE CASCADE,

    operation_id uuid NOT NULL UNIQUE
        DEFAULT gen_random_uuid(),

    status text NOT NULL DEFAULT 'pending'
        CHECK (
            status IN (
                'pending',
                'processing',
                'completed',
                'failed',
                'cancelled'
            )
        ),

    auth_user_id uuid UNIQUE
        REFERENCES auth.users(id),

    attempt_count integer NOT NULL DEFAULT 0
        CHECK (attempt_count >= 0),

    created_at timestamptz NOT NULL DEFAULT now(),

    updated_at timestamptz NOT NULL DEFAULT now(),

    completed_at timestamptz,

    CHECK (
        status <> 'completed'
        OR (
            auth_user_id IS NOT NULL
            AND completed_at IS NOT NULL
        )
    )
);

ALTER TABLE private.account_invitation_provisioning
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON private.account_invitation_provisioning
FROM PUBLIC, anon, authenticated, service_role;

-- Disabled-by-default invitation execution controls.
-- No browser-facing mutation permissions are granted.

CREATE TABLE private.account_invitation_controls (
    singleton boolean PRIMARY KEY DEFAULT true
        CHECK (singleton),

    token_issuance_enabled boolean NOT NULL DEFAULT false,

    delivery_enabled boolean NOT NULL DEFAULT false,

    acceptance_enabled boolean NOT NULL DEFAULT false,

    provisioning_enabled boolean NOT NULL DEFAULT false,

    updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO private.account_invitation_controls (
    singleton
)
VALUES (true);

ALTER TABLE private.account_invitation_controls
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON private.account_invitation_controls
FROM PUBLIC, anon, authenticated, service_role;

-- Cancellation invalidates any future credentials
-- and pending provisioning work.

CREATE FUNCTION private.revoke_cancelled_invitation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NEW.status = 'cancelled'
       AND OLD.status IS DISTINCT FROM NEW.status
    THEN
        UPDATE private.account_invitation_credentials
        SET revoked_at = clock_timestamp()
        WHERE invitation_id = NEW.id
          AND consumed_at IS NULL
          AND revoked_at IS NULL;

        UPDATE private.account_invitation_provisioning
        SET status = 'cancelled',
            updated_at = clock_timestamp()
        WHERE invitation_id = NEW.id
          AND status = 'pending';
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION
private.revoke_cancelled_invitation()
FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER revoke_cancelled_invitation
AFTER UPDATE OF status
ON public.account_invitations
FOR EACH ROW
EXECUTE FUNCTION private.revoke_cancelled_invitation();

-- Internal acceptance eligibility predicate.
-- Requires an authenticated, verified recipient.
-- This function does not consume tokens, create users,
-- change roles or grant portal access.

CREATE FUNCTION private.invitation_recipient_eligible(
    p_invitation_id uuid,
    p_token_hash text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT
        auth.uid() IS NOT NULL

        AND private.account_access_allowed()

        AND EXISTS (
            SELECT 1
            FROM private.account_invitation_controls
            WHERE singleton = true
              AND acceptance_enabled = true
        )

        AND EXISTS (
            SELECT 1
            FROM public.account_invitations invitation

            JOIN private.account_invitation_credentials credential
              ON credential.invitation_id = invitation.id

            JOIN auth.users recipient
              ON recipient.id = auth.uid()

            WHERE invitation.id = p_invitation_id

              AND invitation.status = 'draft'

              AND invitation.expires_at > now()

              AND credential.expires_at > now()

              AND credential.token_hash = p_token_hash

              AND credential.consumed_at IS NULL

              AND credential.revoked_at IS NULL

              AND recipient.email_confirmed_at IS NOT NULL

              AND NOT coalesce(recipient.is_anonymous, false)

              AND lower(recipient.email) = invitation.email
        );
$$;

REVOKE ALL ON FUNCTION
private.invitation_recipient_eligible(uuid, text)
FROM PUBLIC, anon, authenticated, service_role;

-- No public acceptance endpoint.
-- No token issuance endpoint.
-- No account provisioning endpoint.
-- No invitation execution permissions.

COMMIT;