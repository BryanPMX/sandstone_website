BEGIN;

CREATE FUNCTION private.owner_update_client_access(
    p_client_id uuid,
    p_suspend boolean,
    p_reason text,
    p_expected_suspended_at timestamptz
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    current_suspension timestamptz;
    event_action text;
BEGIN
    IF auth.uid() IS NULL
       OR NOT private.account_access_allowed()
       OR NOT private.is_owner_administrator()
    THEN
        RAISE EXCEPTION 'Owner authorization required'
            USING ERRCODE = '42501';
    END IF;

    IF p_client_id IS NULL
       OR p_client_id = auth.uid()
       OR p_suspend IS NULL
       OR p_reason IS NULL
       OR char_length(btrim(p_reason)) NOT BETWEEN 3 AND 500
    THEN
        RAISE EXCEPTION 'Invalid account access request'
            USING ERRCODE = '22023';
    END IF;

    PERFORM 1
    FROM public.profiles p
    JOIN public.user_roles r
      ON r.user_id = p.id
    WHERE p.id = p_client_id
      AND r.role = 'client'
    FOR UPDATE OF p, r;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Client account unavailable';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.owner_administrators
        WHERE user_id = p_client_id
    ) OR EXISTS (
        SELECT 1
        FROM public.agent_accounts
        WHERE user_id = p_client_id
    ) THEN
        RAISE EXCEPTION 'Protected employee account'
            USING ERRCODE = '42501';
    END IF;

    SELECT suspended_at
    INTO current_suspension
    FROM public.client_account_suspensions
    WHERE user_id = p_client_id
    FOR UPDATE;

    IF current_suspension
       IS DISTINCT FROM p_expected_suspended_at
    THEN
        RAISE EXCEPTION 'Account status changed'
            USING ERRCODE = '40001';
    END IF;

    IF p_suspend THEN
        IF current_suspension IS NOT NULL THEN
            RETURN;
        END IF;

        INSERT INTO public.client_account_suspensions (
            user_id,
            suspended_by,
            reason
        )
        VALUES (
            p_client_id,
            auth.uid(),
            btrim(p_reason)
        );

        event_action := 'client_account_suspended';
    ELSE
        IF current_suspension IS NULL THEN
            RETURN;
        END IF;

        DELETE FROM public.client_account_suspensions
        WHERE user_id = p_client_id;

        event_action := 'client_account_reactivated';
    END IF;

    INSERT INTO public.owner_audit_log (
        actor_id,
        target_user_id,
        action,
        details
    )
    VALUES (
        auth.uid(),
        p_client_id,
        event_action,
        jsonb_build_object(
            'reason', btrim(p_reason),
            'previous_suspended_at', current_suspension,
            'portal_access_suspended', p_suspend
        )
    );
END;
$$;

REVOKE ALL ON FUNCTION
    private.owner_update_client_access(
        uuid, boolean, text, timestamptz
    )
FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.owner_update_client_access(
    p_client_id uuid,
    p_suspend boolean,
    p_reason text,
    p_expected_suspended_at timestamptz
)
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT private.owner_update_client_access(
        p_client_id,
        p_suspend,
        p_reason,
        p_expected_suspended_at
    );
$$;

REVOKE ALL ON FUNCTION
    public.owner_update_client_access(
        uuid, boolean, text, timestamptz
    )
FROM PUBLIC, anon, authenticated;

-- Execution remains disabled until privileged
-- client authorization enforcement is completed.

COMMIT;