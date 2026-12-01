BEGIN;

-- Owner-only visibility across client records.

DO $$
DECLARE
    target_table text;
BEGIN
    FOREACH target_table IN ARRAY ARRAY[
        'profiles',
        'user_roles',
        'client_agent_assignments',
        'saved_properties',
        'showing_requests',
        'client_journeys',
        'client_documents',
        'client_preferences',
        'client_notifications',
        'conversations',
        'conversation_participants',
        'messages',
        'message_receipts',
        'agent_notifications'
    ]
    LOOP
        EXECUTE format(
            'CREATE POLICY %I ON public.%I
             FOR SELECT TO authenticated
             USING ((SELECT private.is_owner_administrator()))',
            'Owner oversight: ' || target_table,
            target_table
        );

        EXECUTE format(
            'GRANT SELECT ON public.%I TO authenticated',
            target_table
        );
    END LOOP;
END;
$$;

-- Record assignment changes in the existing owner audit log.

CREATE FUNCTION private.audit_owner_client_assignment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    previous_agent text;
    next_agent text;
    client_id uuid;
    event_action text;
BEGIN
    IF NOT private.is_owner_administrator() THEN
        RETURN NULL;
    END IF;

    IF TG_OP = 'INSERT' THEN
        client_id := NEW.user_id;
        next_agent := NEW.agent_slug;
        event_action := 'client_assigned';

    ELSIF TG_OP = 'UPDATE' THEN
        IF OLD.agent_slug IS NOT DISTINCT FROM NEW.agent_slug THEN
            RETURN NULL;
        END IF;

        client_id := NEW.user_id;
        previous_agent := OLD.agent_slug;
        next_agent := NEW.agent_slug;
        event_action := 'client_reassigned';

    ELSE
        client_id := OLD.user_id;
        previous_agent := OLD.agent_slug;
        event_action := 'client_unassigned';
    END IF;

    INSERT INTO public.owner_audit_log (
        actor_id,
        target_user_id,
        action,
        details
    )
    VALUES (
        auth.uid(),
        client_id,
        event_action,
        jsonb_build_object(
            'previous_agent_slug', previous_agent,
            'new_agent_slug', next_agent
        )
    );

    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION
    private.audit_owner_client_assignment()
FROM PUBLIC, anon, authenticated;

CREATE TRIGGER audit_owner_client_assignment
AFTER INSERT OR UPDATE OR DELETE
ON public.client_agent_assignments
FOR EACH ROW
EXECUTE FUNCTION private.audit_owner_client_assignment();

-- Keep privileged assignment logic in the private schema.

CREATE FUNCTION private.owner_set_client_assignment(
    p_client_id uuid,
    p_agent_slug text,
    p_expected_agent_slug text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    current_agent text;
BEGIN
    IF auth.uid() IS NULL
       OR NOT private.is_owner_administrator()
    THEN
        RAISE EXCEPTION 'Owner authorization required'
            USING ERRCODE = '42501';
    END IF;

    -- Serialize assignment changes for the same client.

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

    SELECT ca.agent_slug
    INTO current_agent
    FROM public.client_agent_assignments ca
    WHERE ca.user_id = p_client_id
    FOR UPDATE;

    -- Prevent stale forms from overwriting newer assignments.

    IF current_agent IS DISTINCT FROM p_expected_agent_slug THEN
        RAISE EXCEPTION
            'Assignment changed. Refresh the client record.'
            USING ERRCODE = '40001';
    END IF;

    IF current_agent IS NOT DISTINCT FROM p_agent_slug THEN
        RETURN;
    END IF;

    IF p_agent_slug IS NULL THEN
        DELETE FROM public.client_agent_assignments
        WHERE user_id = p_client_id;

        RETURN;
    END IF;

    -- Only provisioned, active employee accounts are assignable.

    PERFORM 1
    FROM public.agent_accounts a
    JOIN public.user_roles r
      ON r.user_id = a.user_id
    WHERE a.agent_slug = p_agent_slug
      AND a.active = true
      AND a.removed_at IS NULL
      AND a.must_change_password = false
      AND r.role = 'agent'
    FOR SHARE OF a, r;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Agent is not eligible for assignment';
    END IF;

    INSERT INTO public.client_agent_assignments (
        user_id,
        agent_slug,
        assigned_at
    )
    VALUES (
        p_client_id,
        p_agent_slug,
        now()
    )
    ON CONFLICT (user_id)
    DO UPDATE SET
        agent_slug = EXCLUDED.agent_slug,
        assigned_at = now();

END;
$$;

REVOKE ALL ON FUNCTION
    private.owner_set_client_assignment(uuid, text, text)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    private.owner_set_client_assignment(uuid, text, text)
TO authenticated;

-- Public RPC wrapper; privileged logic remains private.

CREATE FUNCTION public.owner_set_client_assignment(
    p_client_id uuid,
    p_agent_slug text,
    p_expected_agent_slug text
)
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT private.owner_set_client_assignment(
        p_client_id,
        p_agent_slug,
        p_expected_agent_slug
    );
$$;

REVOKE ALL ON FUNCTION
    public.owner_set_client_assignment(uuid, text, text)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.owner_set_client_assignment(uuid, text, text)
TO authenticated;

COMMIT;