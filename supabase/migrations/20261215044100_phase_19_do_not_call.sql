-- Phase 19: Company-wide Do Not Call register.
-- Independent of email and SMS consent.

CREATE TABLE public.phone_call_preferences (
    user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    phone_normalized text,
    preference text NOT NULL DEFAULT 'unspecified'
        CHECK (preference IN ('unspecified', 'allow', 'deny')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (
        phone_normalized IS NULL
        OR phone_normalized ~ '^[+][1-9][0-9]{7,14}$'
    )
);

CREATE TABLE public.do_not_call_entries (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    phone_normalized text NOT NULL
        CHECK (phone_normalized ~ '^[+][1-9][0-9]{7,14}$'),
    contact_name text,
    client_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    source text NOT NULL
        CHECK (source IN (
            'client_preference',
            'website_submission',
            'staff_manual',
            'compliance'
        )),
    reason text NOT NULL
        CHECK (char_length(btrim(reason)) BETWEEN 1 AND 1000),
    created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    released_at timestamptz,
    released_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    release_reason text,
    CHECK (
        (
            released_at IS NULL
            AND released_by IS NULL
            AND release_reason IS NULL
        )
        OR (
            released_at IS NOT NULL
            AND release_reason IS NOT NULL
            AND char_length(btrim(release_reason))
                BETWEEN 1 AND 1000
        )
    )
);

CREATE INDEX do_not_call_active_phone_idx
ON public.do_not_call_entries (phone_normalized)
WHERE released_at IS NULL;

CREATE INDEX do_not_call_client_idx
ON public.do_not_call_entries (client_user_id);

CREATE UNIQUE INDEX do_not_call_client_active_unique
ON public.do_not_call_entries (
    client_user_id,
    phone_normalized
)
WHERE released_at IS NULL
AND source = 'client_preference'
AND client_user_id IS NOT NULL;

CREATE TABLE public.phone_call_audit_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_user_id uuid,
    client_user_id uuid,
    entry_id uuid,
    action text NOT NULL CHECK (
        action IN (
            'preference_created',
            'preference_updated',
            'restriction_added',
            'restriction_released'
        )
    ),
    previous_values jsonb,
    new_values jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX phone_call_audit_created_idx
ON public.phone_call_audit_logs (created_at DESC);

-- Explicit privileges and row-level security.

ALTER TABLE public.phone_call_preferences
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.do_not_call_entries
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.phone_call_audit_logs
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
    public.phone_call_preferences,
    public.do_not_call_entries,
    public.phone_call_audit_logs
FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON TABLE
    public.phone_call_preferences,
    public.do_not_call_entries,
    public.phone_call_audit_logs
TO authenticated;

CREATE POLICY phone_call_preferences_read
ON public.phone_call_preferences
FOR SELECT TO authenticated
USING (
    (SELECT private.is_owner_administrator())
    OR (
        user_id = (SELECT auth.uid())
        AND (SELECT private.portal_verified_user())
        AND EXISTS (
            SELECT 1
            FROM public.user_roles r
            WHERE r.user_id = (SELECT auth.uid())
            AND r.role = 'client'
        )
    )
);

CREATE POLICY do_not_call_staff_read
ON public.do_not_call_entries
FOR SELECT TO authenticated
USING (
    (SELECT private.is_owner_administrator())
);

CREATE POLICY phone_call_audit_staff_read
ON public.phone_call_audit_logs
FOR SELECT TO authenticated
USING (
    (SELECT private.is_owner_administrator())
);

-- Reuse existing normalization and validate its output.

CREATE FUNCTION private.dnc_normalize_phone(p_phone text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $function$
DECLARE
    v_phone text;
BEGIN
    v_phone := private.communication_try_phone(p_phone);

    IF v_phone IS NULL
       OR v_phone !~ '^[+][1-9][0-9]{7,14}$'
    THEN
        RETURN NULL;
    END IF;

    RETURN v_phone;
END;
$function$;

REVOKE ALL ON FUNCTION
private.dnc_normalize_phone(text)
FROM PUBLIC, anon, authenticated, service_role;

-- Internal audit trigger.

CREATE FUNCTION private.dnc_audit_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
    IF TG_TABLE_NAME = 'phone_call_preferences' THEN
        INSERT INTO public.phone_call_audit_logs (
            actor_user_id,
            client_user_id,
            action,
            previous_values,
            new_values
        )
        VALUES (
            auth.uid(),
            NEW.user_id,
            CASE
                WHEN TG_OP = 'INSERT'
                    THEN 'preference_created'
                ELSE 'preference_updated'
            END,
            CASE
                WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD)
                ELSE NULL
            END,
            to_jsonb(NEW)
        );

    ELSIF TG_TABLE_NAME = 'do_not_call_entries' THEN
        IF TG_OP = 'INSERT' THEN
            INSERT INTO public.phone_call_audit_logs (
                actor_user_id,
                client_user_id,
                entry_id,
                action,
                new_values
            )
            VALUES (
                auth.uid(),
                NEW.client_user_id,
                NEW.id,
                'restriction_added',
                to_jsonb(NEW)
            );

        ELSIF OLD.released_at IS NULL
              AND NEW.released_at IS NOT NULL THEN
            INSERT INTO public.phone_call_audit_logs (
                actor_user_id,
                client_user_id,
                entry_id,
                action,
                previous_values,
                new_values
            )
            VALUES (
                auth.uid(),
                NEW.client_user_id,
                NEW.id,
                'restriction_released',
                to_jsonb(OLD),
                to_jsonb(NEW)
            );
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.dnc_audit_change()
FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER phone_call_preferences_audit
AFTER INSERT OR UPDATE
ON public.phone_call_preferences
FOR EACH ROW
EXECUTE FUNCTION private.dnc_audit_change();

CREATE TRIGGER do_not_call_entries_audit
AFTER INSERT OR UPDATE
ON public.do_not_call_entries
FOR EACH ROW
EXECUTE FUNCTION private.dnc_audit_change();

-- Automatically register a client's explicit opt-out.

CREATE FUNCTION private.dnc_sync_client_preference()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_name text;
BEGIN
    IF NEW.preference <> 'deny'
       OR NEW.phone_normalized IS NULL
    THEN
        RETURN NEW;
    END IF;

    SELECT btrim(concat_ws(' ', p.first_name, p.last_name))
    INTO v_name
    FROM public.profiles p
    WHERE p.id = NEW.user_id;

    INSERT INTO public.do_not_call_entries (
        phone_normalized,
        contact_name,
        client_user_id,
        source,
        reason,
        created_by
    )
    VALUES (
        NEW.phone_normalized,
        v_name,
        NEW.user_id,
        'client_preference',
        'Client requested not to receive phone calls.',
        auth.uid()
    )
    ON CONFLICT DO NOTHING;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.dnc_sync_client_preference()
FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER phone_call_preferences_sync
AFTER INSERT OR UPDATE
ON public.phone_call_preferences
FOR EACH ROW
EXECUTE FUNCTION private.dnc_sync_client_preference();

-- Internal number-based restriction lookup.

CREATE FUNCTION private.dnc_phone_is_blocked(p_phone text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
    SELECT
        private.dnc_normalize_phone(p_phone) IS NULL
        OR EXISTS (
            SELECT 1
            FROM public.do_not_call_entries d
            WHERE d.phone_normalized =
                private.dnc_normalize_phone(p_phone)
            AND d.released_at IS NULL
        );
$function$;

REVOKE ALL ON FUNCTION private.dnc_phone_is_blocked(text)
FROM PUBLIC, anon, authenticated, service_role;

-- Phase 19: Controlled database operations.

CREATE FUNCTION private.dnc_set_client_preference(
    p_phone text,
    p_preference text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_user uuid := auth.uid();
    v_phone text;
BEGIN
    IF v_user IS NULL
       OR private.portal_verified_user() IS NOT TRUE
       OR NOT EXISTS (
           SELECT 1
           FROM public.user_roles
           WHERE user_id = v_user
           AND role = 'client'
       )
    THEN
        RAISE EXCEPTION 'Unauthorized'
            USING ERRCODE = '42501';
    END IF;

    IF p_preference IS NULL
       OR p_preference NOT IN ('allow', 'deny')
    THEN
        RAISE EXCEPTION 'Invalid calling preference.';
    END IF;

    v_phone := private.dnc_normalize_phone(p_phone);

    IF v_phone IS NULL THEN
        RAISE EXCEPTION 'A valid phone number is required.';
    END IF;

    INSERT INTO public.phone_call_preferences (
        user_id,
        phone_normalized,
        preference
    )
    VALUES (
        v_user,
        v_phone,
        p_preference
    )
    ON CONFLICT (user_id)
    DO UPDATE SET
        phone_normalized = EXCLUDED.phone_normalized,
        preference = EXCLUDED.preference,
        updated_at = now();

    -- Preserve restrictions for linked CRM numbers.
    IF p_preference = 'deny' THEN
        INSERT INTO public.do_not_call_entries (
            phone_normalized,
            contact_name,
            client_user_id,
            source,
            reason,
            created_by
        )
        SELECT
            private.dnc_normalize_phone(c.phone),
            btrim(concat_ws(' ', c.first_name, c.last_name)),
            v_user,
            'client_preference',
            'Client requested not to receive phone calls.',
            v_user
        FROM public.crm_contacts c
        WHERE c.client_user_id = v_user
        AND private.dnc_normalize_phone(c.phone) IS NOT NULL
        ON CONFLICT DO NOTHING;
    END IF;
END;
$function$;

CREATE FUNCTION private.dnc_add_manual(
    p_phone text,
    p_contact_name text,
    p_reason text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_phone text;
    v_id uuid;
BEGIN
    IF auth.uid() IS NULL
       OR private.is_owner_administrator() IS NOT TRUE
    THEN
        RAISE EXCEPTION 'Unauthorized'
            USING ERRCODE = '42501';
    END IF;

    v_phone := private.dnc_normalize_phone(p_phone);

    IF v_phone IS NULL THEN
        RAISE EXCEPTION 'Invalid phone number.';
    END IF;

    IF p_reason IS NULL
       OR char_length(btrim(p_reason)) NOT BETWEEN 1 AND 1000
    THEN
        RAISE EXCEPTION 'A valid reason is required.';
    END IF;

    IF char_length(coalesce(p_contact_name, '')) > 200 THEN
        RAISE EXCEPTION 'Contact name is too long.';
    END IF;

    INSERT INTO public.do_not_call_entries (
        phone_normalized,
        contact_name,
        source,
        reason,
        created_by
    )
    VALUES (
        v_phone,
        nullif(btrim(p_contact_name), ''),
        'staff_manual',
        btrim(p_reason),
        auth.uid()
    )
    RETURNING id INTO v_id;

    RETURN v_id;
END;
$function$;

CREATE FUNCTION private.dnc_release_manual(
    p_entry_id uuid,
    p_reason text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
    IF auth.uid() IS NULL
       OR private.is_owner_administrator() IS NOT TRUE
    THEN
        RAISE EXCEPTION 'Unauthorized'
            USING ERRCODE = '42501';
    END IF;

    IF p_reason IS NULL
       OR char_length(btrim(p_reason)) NOT BETWEEN 1 AND 1000
    THEN
        RAISE EXCEPTION 'A release reason is required.';
    END IF;

    UPDATE public.do_not_call_entries
    SET
        released_at = now(),
        released_by = auth.uid(),
        release_reason = btrim(p_reason)
    WHERE id = p_entry_id
    AND released_at IS NULL
    AND source = 'staff_manual';

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Restriction not found or cannot be released.';
    END IF;
END;
$function$;

CREATE FUNCTION private.dnc_check_contact(
    p_contact_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_phone text;
    v_client uuid;
BEGIN
    IF auth.uid() IS NULL
       OR private.is_owner_administrator() IS NOT TRUE
    THEN
        RAISE EXCEPTION 'Unauthorized'
            USING ERRCODE = '42501';
    END IF;

    SELECT phone, client_user_id
    INTO v_phone, v_client
    FROM public.crm_contacts
    WHERE id = p_contact_id;

    IF NOT FOUND THEN
        RETURN true;
    END IF;

    RETURN private.dnc_phone_is_blocked(v_phone)
    OR EXISTS (
        SELECT 1
        FROM public.phone_call_preferences p
        WHERE p.user_id = v_client
        AND p.preference = 'deny'
    );
END;
$function$;

-- Public RPC wrappers.
-- Authorization remains inside the private functions.

CREATE FUNCTION public.dnc_set_client_preference(
    p_phone text,
    p_preference text
)
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.dnc_set_client_preference(
        p_phone, p_preference
    );
$function$;

CREATE FUNCTION public.dnc_add_manual(
    p_phone text,
    p_contact_name text,
    p_reason text
)
RETURNS uuid
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.dnc_add_manual(
        p_phone, p_contact_name, p_reason
    );
$function$;

CREATE FUNCTION public.dnc_release_manual(
    p_entry_id uuid,
    p_reason text
)
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.dnc_release_manual(
        p_entry_id, p_reason
    );
$function$;

CREATE FUNCTION public.dnc_check_contact(
    p_contact_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.dnc_check_contact(p_contact_id);
$function$;

REVOKE ALL ON FUNCTION
    private.dnc_set_client_preference(text, text),
    private.dnc_add_manual(text, text, text),
    private.dnc_release_manual(uuid, text),
    private.dnc_check_contact(uuid),
    public.dnc_set_client_preference(text, text),
    public.dnc_add_manual(text, text, text),
    public.dnc_release_manual(uuid, text),
    public.dnc_check_contact(uuid)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    private.dnc_set_client_preference(text, text),
    private.dnc_add_manual(text, text, text),
    private.dnc_release_manual(uuid, text),
    private.dnc_check_contact(uuid),
    public.dnc_set_client_preference(text, text),
    public.dnc_add_manual(text, text, text),
    public.dnc_release_manual(uuid, text),
    public.dnc_check_contact(uuid)
TO authenticated;
