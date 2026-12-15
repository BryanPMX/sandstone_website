CREATE OR REPLACE FUNCTION private.dnc_capture_website_preference()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_preference text;
    v_phone text;
    v_name text;
BEGIN
    v_preference := coalesce(
        NEW.payload->>'phoneCallPreference',
        'unspecified'
    );

    IF v_preference NOT IN (
        'allow',
        'deny',
        'unspecified'
    ) THEN
        RAISE EXCEPTION 'Invalid phone call preference';
    END IF;

    IF v_preference <> 'deny' THEN
        RETURN NEW;
    END IF;

    v_phone := private.dnc_normalize_phone(
        NEW.payload->>'phone'
    );

    IF v_phone IS NULL THEN
        RAISE EXCEPTION
            'A valid phone number is required for calling restrictions';
    END IF;

    v_name := left(
        btrim(
            concat_ws(
                ' ',
                NEW.payload->>'firstName',
                NEW.payload->>'lastName'
            )
        ),
        200
    );

    INSERT INTO public.do_not_call_entries (
        phone_normalized,
        contact_name,
        source,
        reason,
        created_by
    )
    VALUES (
        v_phone,
        nullif(v_name, ''),
        'website_submission',
        'Website visitor requested no phone calls. Submission: '
            || NEW.id::text,
        NULL
    );

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION
    private.dnc_capture_website_preference()
FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER dnc_capture_website_preference
AFTER INSERT ON private.website_lead_submissions
FOR EACH ROW
EXECUTE FUNCTION private.dnc_capture_website_preference();