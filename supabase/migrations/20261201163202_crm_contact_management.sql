BEGIN;

-- =====================================================
-- CONTACT VALIDATION
-- =====================================================

ALTER TABLE public.crm_contacts
    ADD CONSTRAINT crm_contact_first_name_length
        CHECK (char_length(first_name) <= 100),
    ADD CONSTRAINT crm_contact_last_name_length
        CHECK (char_length(last_name) <= 100),
    ADD CONSTRAINT crm_contact_email_length
        CHECK (email IS NULL OR char_length(email) <= 320),
    ADD CONSTRAINT crm_contact_phone_length
        CHECK (phone IS NULL OR char_length(phone) <= 50),
    ADD CONSTRAINT crm_contact_company_length
        CHECK (company IS NULL OR char_length(company) <= 200),
    ADD CONSTRAINT crm_contact_notes_length
        CHECK (notes IS NULL OR char_length(notes) <= 20000),
    ADD CONSTRAINT crm_contact_archive_consistency
        CHECK (
            (status = 'archived' AND archived_at IS NOT NULL)
            OR
            (status <> 'archived' AND archived_at IS NULL)
        );

-- =====================================================
-- SECURE CONTACT MANAGEMENT
-- =====================================================

CREATE FUNCTION private.crm_manage_contact(
    p_operation text,
    p_contact_id uuid,
    p_expected_updated_at timestamptz,
    p_data jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_contact public.crm_contacts%ROWTYPE;
    v_client uuid;
    v_agent uuid;
    v_agent_slug text;
    v_current_slug text;
    v_tag uuid;
    v_id uuid;
    v_first_name text;
    v_last_name text;
    v_email text;
    v_phone text;
    v_company text;
    v_type text;
    v_notes text;
    v_source text;
    v_activity text;
    v_title text;
BEGIN
    IF v_actor IS NULL
        OR private.is_owner_administrator() IS DISTINCT FROM true
    THEN
        RAISE EXCEPTION 'Owner authorization required'
            USING ERRCODE = '42501';
    END IF;

    IF p_operation IS NULL OR p_operation NOT IN (
        'create', 'edit', 'assign', 'link_client',
        'archive', 'restore', 'add_tag',
        'remove_tag', 'add_note'
    ) THEN
        RAISE EXCEPTION 'Invalid contact operation'
            USING ERRCODE = '22023';
    END IF;

    IF p_data IS NULL
        OR jsonb_typeof(p_data) <> 'object'
        OR octet_length(p_data::text) > 100000
    THEN
        RAISE EXCEPTION 'Invalid contact data'
            USING ERRCODE = '22023';
    END IF;

    -- Lock linked profiles before contact records.
    -- This follows the existing portal assignment lock order.

    IF p_operation = 'link_client' THEN
        v_client := NULLIF(p_data->>'client_user_id', '')::uuid;
    ELSIF p_contact_id IS NOT NULL THEN
        SELECT client_user_id INTO v_client
        FROM public.crm_contacts
        WHERE id = p_contact_id;
    END IF;

    IF v_client IS NOT NULL THEN
        PERFORM 1
        FROM public.profiles
        WHERE id = v_client
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Client profile not found';
        END IF;
    END IF;

    IF p_operation <> 'create' THEN
        SELECT *
        INTO v_contact
        FROM public.crm_contacts
        WHERE id = p_contact_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Contact not found'
                USING ERRCODE = 'P0002';
        END IF;

        IF v_contact.updated_at
            IS DISTINCT FROM p_expected_updated_at
        THEN
            RAISE EXCEPTION 'Contact has changed'
                USING ERRCODE = '40001';
        END IF;

        IF v_contact.status = 'archived'
            AND p_operation <> 'restore'
        THEN
            RAISE EXCEPTION 'Restore archived contact first';
        END IF;

        v_id := v_contact.id;
    END IF;

    -- =================================================
    -- CREATE OR EDIT CONTACT
    -- =================================================

    IF p_operation IN ('create', 'edit') THEN

        v_first_name := trim(COALESCE(
            p_data->>'first_name', ''
        ));

        v_last_name := trim(COALESCE(
            p_data->>'last_name', ''
        ));

        v_email := NULLIF(
            lower(trim(p_data->>'email')), ''
        );

        v_phone := NULLIF(
            trim(p_data->>'phone'), ''
        );

        v_company := NULLIF(
            trim(p_data->>'company'), ''
        );

        v_notes := NULLIF(
            trim(p_data->>'notes'), ''
        );

        v_type := COALESCE(
            NULLIF(p_data->>'contact_type', ''),
            'prospect'
        );

        v_source := COALESCE(
            NULLIF(trim(p_data->>'source'), ''),
            'manual'
        );

        IF v_first_name = '' AND v_last_name = ''
            AND v_email IS NULL
            AND v_phone IS NULL
            AND v_company IS NULL
        THEN
            RAISE EXCEPTION
                'Provide a name, email, phone or company';
        END IF;

        IF v_email IS NOT NULL
            AND v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
        THEN
            RAISE EXCEPTION 'Invalid email address';
        END IF;

        IF char_length(v_source) > 100 THEN
            RAISE EXCEPTION 'Contact source is too long';
        END IF;

        IF p_operation = 'create' THEN

            INSERT INTO public.crm_contacts (
                first_name,
                last_name,
                email,
                phone,
                company,
                contact_type,
                source,
                notes,
                created_by
            )
            VALUES (
                v_first_name,
                v_last_name,
                v_email,
                v_phone,
                v_company,
                v_type,
                v_source,
                v_notes,
                v_actor
            )
            RETURNING id INTO v_id;

            v_title := 'Contact created';

        ELSE

            UPDATE public.crm_contacts
            SET
                first_name = v_first_name,
                last_name = v_last_name,
                email = v_email,
                phone = v_phone,
                company = v_company,
                contact_type = v_type,
                source = v_source,
                notes = v_notes
            WHERE id = v_id;

            v_title := 'Contact details updated';

        END IF;

        v_activity := 'system';

    -- =================================================
    -- LINK EXISTING REGISTERED CLIENT
    -- =================================================

    ELSIF p_operation = 'link_client' THEN

        IF v_contact.client_user_id IS NOT NULL THEN
            RAISE EXCEPTION 'Contact already linked';
        END IF;

        IF v_client IS NULL THEN
            RAISE EXCEPTION 'Client ID required';
        END IF;

        PERFORM 1
        FROM public.user_roles
        WHERE user_id = v_client
          AND role = 'client'
        FOR SHARE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Registered client required';
        END IF;

        IF EXISTS (
            SELECT 1
            FROM public.crm_contacts
            WHERE client_user_id = v_client
              AND id <> v_id
        ) THEN
            RAISE EXCEPTION 'Client already linked'
                USING ERRCODE = '23505';
        END IF;

        SELECT a.user_id
        INTO v_agent
        FROM public.client_agent_assignments ca
        JOIN public.agent_accounts a
          ON a.agent_slug = ca.agent_slug
        WHERE ca.user_id = v_client;

        UPDATE public.crm_contacts
        SET
            client_user_id = v_client,
            assigned_agent_id = v_agent
        WHERE id = v_id;

        v_activity := 'system';
        v_title := 'Registered client linked';

    -- =================================================
    -- ASSIGN OR REASSIGN AGENT
    -- =================================================

    ELSIF p_operation = 'assign' THEN

        v_agent := NULLIF(
            p_data->>'agent_id', ''
        )::uuid;

        IF v_agent IS NOT NULL THEN

            SELECT agent_slug
            INTO v_agent_slug
            FROM public.agent_accounts
            WHERE user_id = v_agent
              AND active = true
              AND removed_at IS NULL
              AND must_change_password = false
            FOR SHARE;

            IF NOT FOUND THEN
                RAISE EXCEPTION 'Active agent required';
            END IF;

            PERFORM 1
            FROM public.user_roles
            WHERE user_id = v_agent
              AND role = 'agent'
            FOR SHARE;

            IF NOT FOUND THEN
                RAISE EXCEPTION 'Agent role required';
            END IF;

        END IF;

        IF v_contact.client_user_id IS NOT NULL THEN

            SELECT agent_slug
            INTO v_current_slug
            FROM public.client_agent_assignments
            WHERE user_id = v_contact.client_user_id;

            PERFORM private.owner_set_client_assignment(
                v_contact.client_user_id,
                v_agent_slug,
                v_current_slug
            );

        END IF;

        UPDATE public.crm_contacts
        SET assigned_agent_id = v_agent
        WHERE id = v_id;

        v_activity := 'assignment';

        v_title := CASE
            WHEN v_agent IS NULL THEN 'Agent unassigned'
            ELSE 'Agent assignment updated'
        END;

    -- =================================================
    -- ARCHIVE AND RESTORE
    -- =================================================

    ELSIF p_operation = 'archive' THEN

        UPDATE public.crm_contacts
        SET
            status = 'archived',
            archived_at = now()
        WHERE id = v_id;

        v_activity := 'status_change';
        v_title := 'Contact archived';

    ELSIF p_operation = 'restore' THEN

        IF v_contact.status <> 'archived' THEN
            RAISE EXCEPTION 'Contact is not archived';
        END IF;

        UPDATE public.crm_contacts
        SET
            status = 'active',
            archived_at = NULL
        WHERE id = v_id;

        v_activity := 'status_change';
        v_title := 'Contact restored';

    -- =================================================
    -- CONTACT TAGS
    -- =================================================

    ELSIF p_operation IN ('add_tag', 'remove_tag') THEN

        v_tag := NULLIF(p_data->>'tag_id', '')::uuid;

        IF NOT EXISTS (
            SELECT 1
            FROM public.crm_tags
            WHERE id = v_tag
        ) THEN
            RAISE EXCEPTION 'Tag not found';
        END IF;

        IF p_operation = 'add_tag' THEN

            INSERT INTO public.crm_contact_tags (
                contact_id, tag_id
            )
            VALUES (v_id, v_tag)
            ON CONFLICT DO NOTHING;

            v_title := 'Contact tag added';

        ELSE

            DELETE FROM public.crm_contact_tags
            WHERE contact_id = v_id
              AND tag_id = v_tag;

            v_title := 'Contact tag removed';

        END IF;

        UPDATE public.crm_contacts
        SET updated_at = clock_timestamp()
        WHERE id = v_id;

        v_activity := 'system';

    -- =================================================
    -- CONTACT NOTES
    -- =================================================

    ELSIF p_operation = 'add_note' THEN

        v_notes := NULLIF(
            trim(p_data->>'note'), ''
        );

        IF v_notes IS NULL
            OR char_length(v_notes) > 10000
        THEN
            RAISE EXCEPTION 'Invalid note';
        END IF;

        UPDATE public.crm_contacts
        SET updated_at = clock_timestamp()
        WHERE id = v_id;

        v_activity := 'note';
        v_title := 'Contact note added';

    END IF;

    -- =================================================
    -- ACTIVITY TIMELINE
    -- =================================================

    INSERT INTO public.crm_activities (
        contact_id,
        activity_type,
        title,
        description,
        performed_by
    )
    VALUES (
        v_id,
        v_activity,
        v_title,
        CASE
            WHEN p_operation = 'add_note'
                THEN v_notes
            ELSE NULL
        END,
        v_actor
    );

    RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION private.crm_manage_contact(
    text, uuid, timestamptz, jsonb
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION private.crm_manage_contact(
    text, uuid, timestamptz, jsonb
)
TO authenticated;

-- =====================================================
-- PUBLIC SECURITY-INVOKER RPC
-- =====================================================

CREATE FUNCTION public.crm_manage_contact(
    p_operation text,
    p_contact_id uuid DEFAULT NULL,
    p_expected_updated_at timestamptz DEFAULT NULL,
    p_data jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT private.crm_manage_contact(
        p_operation,
        p_contact_id,
        p_expected_updated_at,
        p_data
    );
$$;

REVOKE ALL ON FUNCTION public.crm_manage_contact(
    text, uuid, timestamptz, jsonb
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.crm_manage_contact(
    text, uuid, timestamptz, jsonb
)
TO authenticated;

-- =====================================================
-- PORTAL ASSIGNMENT SYNCHRONIZATION
-- =====================================================

CREATE FUNCTION private.crm_sync_portal_assignment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_client uuid;
    v_agent uuid;
    v_contact uuid;
BEGIN
    IF TG_OP = 'DELETE' THEN

        v_client := OLD.user_id;
        v_agent := NULL;

    ELSE

        v_client := NEW.user_id;

        SELECT user_id
        INTO v_agent
        FROM public.agent_accounts
        WHERE agent_slug = NEW.agent_slug;

    END IF;

    UPDATE public.crm_contacts
    SET assigned_agent_id = v_agent
    WHERE client_user_id = v_client
      AND assigned_agent_id IS DISTINCT FROM v_agent
    RETURNING id INTO v_contact;

    IF v_contact IS NOT NULL THEN

        INSERT INTO public.crm_activities (
            contact_id,
            activity_type,
            title,
            performed_by
        )
        VALUES (
            v_contact,
            'assignment',
            'Portal assignment synchronized',
            auth.uid()
        );

    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.crm_sync_portal_assignment()
FROM PUBLIC, anon, authenticated;

CREATE TRIGGER crm_sync_portal_assignment
AFTER INSERT OR UPDATE OR DELETE
ON public.client_agent_assignments
FOR EACH ROW
EXECUTE FUNCTION private.crm_sync_portal_assignment();

COMMIT;