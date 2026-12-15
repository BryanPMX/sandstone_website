-- Preserve client restrictions when CRM phone numbers change.

CREATE FUNCTION private.dnc_sync_crm_contact()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_phone text;
BEGIN
    IF NEW.client_user_id IS NULL THEN
        RETURN NEW;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.phone_call_preferences p
        WHERE p.user_id = NEW.client_user_id
        AND p.preference = 'deny'
    ) THEN
        RETURN NEW;
    END IF;

    v_phone := private.dnc_normalize_phone(NEW.phone);

    IF v_phone IS NULL THEN
        RETURN NEW;
    END IF;

    INSERT INTO public.do_not_call_entries (
        phone_normalized,
        contact_name,
        client_user_id,
        source,
        reason,
        created_by
    )
    VALUES (
        v_phone,
        btrim(concat_ws(' ', NEW.first_name, NEW.last_name)),
        NEW.client_user_id,
        'client_preference',
        'Linked CRM contact has an active client calling opt-out.',
        auth.uid()
    )
    ON CONFLICT DO NOTHING;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.dnc_sync_crm_contact()
FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER dnc_crm_contact_sync
AFTER INSERT OR UPDATE OF phone, client_user_id
ON public.crm_contacts
FOR EACH ROW
EXECUTE FUNCTION private.dnc_sync_crm_contact();

-- Staff-only lookup by normalized phone number.

CREATE FUNCTION private.dnc_check_phone(p_phone text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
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

    RETURN private.dnc_phone_is_blocked(p_phone);
END;
$function$;

CREATE FUNCTION public.dnc_check_phone(p_phone text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.dnc_check_phone(p_phone);
$function$;

REVOKE ALL ON FUNCTION
    private.dnc_check_phone(text),
    public.dnc_check_phone(text)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    private.dnc_check_phone(text),
    public.dnc_check_phone(text)
TO authenticated;