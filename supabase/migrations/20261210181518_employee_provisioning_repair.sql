BEGIN;

CREATE OR REPLACE FUNCTION private.handle_employee_metadata_assignment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    employee_slug text;
BEGIN
    employee_slug :=
        NEW.raw_app_meta_data ->> 'sandstone_employee_slug';

    IF employee_slug IS NULL THEN
        RETURN NEW;
    END IF;

    IF OLD.raw_app_meta_data ->> 'sandstone_employee_slug'
        IS NOT NULL THEN
        RETURN NEW;
    END IF;

    -- Restrict provisioning to a role record created
    -- in the current transaction.
    IF NOT EXISTS (
        SELECT 1
        FROM public.user_roles r
        WHERE r.user_id = NEW.id
          AND r.role = 'client'
          AND r.xmin::text::bigint =
              mod(txid_current(), 4294967296)
    ) THEN
        RAISE EXCEPTION
            'Employee provisioning requires a new account';
    END IF;

    IF employee_slug NOT IN (
        'alejandro-gamboa',
        'jorge-gamboa-jr',
        'jorge-gamboa',
        'begona-gomez',
        'abril-hernandez'
    ) THEN
        RAISE EXCEPTION 'Invalid employee profile';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.owner_administrators
        WHERE user_id = NEW.id
    ) THEN
        RAISE EXCEPTION
            'Owner cannot be provisioned as employee';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.agent_accounts
        WHERE agent_slug = employee_slug
           OR user_id = NEW.id
    ) THEN
        RAISE EXCEPTION 'Employee account already exists';
    END IF;

    UPDATE public.user_roles
    SET role = 'agent'
    WHERE user_id = NEW.id
      AND role = 'client';

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Invalid employee provisioning state';
    END IF;

    INSERT INTO public.agent_accounts (
        agent_slug,
        user_id,
        active,
        must_change_password
    )
    VALUES (
        employee_slug,
        NEW.id,
        false,
        true
    );

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION
    private.handle_employee_metadata_assignment()
FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS
    on_employee_metadata_assignment ON auth.users;

CREATE TRIGGER on_employee_metadata_assignment
AFTER UPDATE OF raw_app_meta_data ON auth.users
FOR EACH ROW
WHEN (
    (OLD.raw_app_meta_data ->> 'sandstone_employee_slug')
        IS NULL
    AND
    (NEW.raw_app_meta_data ->> 'sandstone_employee_slug')
        IS NOT NULL
)
EXECUTE FUNCTION
    private.handle_employee_metadata_assignment();

-- Minimum permission required by owner employee management.
GRANT SELECT ON TABLE public.user_roles TO service_role;

COMMIT;
