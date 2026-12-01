-- Sandstone Real Estate Group
-- SEC.7: Application database baseline
-- Captured from the development database on 2026-11-30.
-- Subsequent security fixes belong in separate migrations.

CREATE SCHEMA IF NOT EXISTS private;

ALTER SCHEMA private OWNER TO postgres;

REVOKE ALL ON SCHEMA private
FROM PUBLIC, anon, authenticated, service_role, supabase_auth_admin;

-- Application table defaults.

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
REVOKE ALL ON TABLES FROM anon, authenticated, service_role;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
GRANT REFERENCES, TRIGGER, TRUNCATE, MAINTAIN ON TABLES
TO anon, authenticated, service_role;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
REVOKE ALL ON SEQUENCES FROM anon, authenticated, service_role;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
REVOKE ALL ON FUNCTIONS FROM anon, authenticated, service_role;

-- Client profiles.

CREATE TABLE public.profiles (
    id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    first_name text NOT NULL,
    last_name text NOT NULL,
    interest text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT profiles_first_name_check
        CHECK (char_length(trim(first_name)) BETWEEN 1 AND 100),

    CONSTRAINT profiles_last_name_check
        CHECK (char_length(trim(last_name)) BETWEEN 1 AND 100),

    CONSTRAINT profiles_interest_check
        CHECK (interest IN ('buying', 'selling', 'both', 'browsing'))
);

ALTER TABLE public.profiles OWNER TO postgres;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- User authorization roles.

CREATE TABLE public.user_roles (
    user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    role text NOT NULL DEFAULT 'client',
    created_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT user_roles_role_check
        CHECK (role IN ('client', 'agent', 'admin'))
);

ALTER TABLE public.user_roles OWNER TO postgres;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

-- Explicit table permissions.

REVOKE ALL ON TABLE public.profiles
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON TABLE public.user_roles
FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON TABLE public.profiles TO authenticated;

GRANT INSERT (id, first_name, last_name, interest)
ON TABLE public.profiles TO authenticated;

GRANT UPDATE (first_name, last_name, interest)
ON TABLE public.profiles TO authenticated;

GRANT SELECT ON TABLE public.user_roles TO authenticated;

GRANT REFERENCES, TRIGGER, TRUNCATE, MAINTAIN
ON TABLE public.profiles, public.user_roles TO service_role;

-- Ownership-based row-level security.

CREATE POLICY "Users can create own profile"
ON public.profiles
FOR INSERT TO authenticated
WITH CHECK ((SELECT auth.uid()) = id);

CREATE POLICY "Users can update own profile"
ON public.profiles
FOR UPDATE TO authenticated
USING ((SELECT auth.uid()) = id)
WITH CHECK ((SELECT auth.uid()) = id);

CREATE POLICY "Users can view own profile"
ON public.profiles
FOR SELECT TO authenticated
USING ((SELECT auth.uid()) = id);

CREATE POLICY "Users can view own role"
ON public.user_roles
FOR SELECT TO authenticated
USING ((SELECT auth.uid()) = user_id);

-- Registration function.

CREATE OR REPLACE FUNCTION private.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    INSERT INTO public.profiles (
        id,
        first_name,
        last_name,
        interest
    )
    VALUES (
        NEW.id,
        coalesce(
            nullif(left(trim(NEW.raw_user_meta_data ->> 'first_name'), 100), ''),
            'New'
        ),
        coalesce(
            nullif(left(trim(NEW.raw_user_meta_data ->> 'last_name'), 100), ''),
            'Client'
        ),
        CASE
            WHEN NEW.raw_user_meta_data ->> 'interest'
                IN ('buying', 'selling', 'both', 'browsing')
            THEN NEW.raw_user_meta_data ->> 'interest'
            ELSE 'browsing'
        END
    );

    INSERT INTO public.user_roles (
        user_id,
        role
    )
    VALUES (
        NEW.id,
        'client'
    );

    RETURN NEW;
END;
$$;

ALTER FUNCTION private.handle_new_user() OWNER TO postgres;

REVOKE ALL ON FUNCTION private.handle_new_user()
FROM PUBLIC, anon, authenticated, service_role, supabase_auth_admin;

CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW
EXECUTE FUNCTION private.handle_new_user();

-- Existing automatic RLS event trigger.

CREATE OR REPLACE FUNCTION public.rls_auto_enable()
RETURNS event_trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog'
AS $$
DECLARE
    cmd record;
    tbl name;
BEGIN
    FOR cmd IN
        SELECT *
        FROM pg_event_trigger_ddl_commands()
        WHERE command_tag IN (
            'CREATE TABLE',
            'CREATE TABLE AS',
            'SELECT INTO'
        )
        AND object_type IN ('table', 'partitioned table')
    LOOP
        IF cmd.schema_name IS NOT NULL
            AND cmd.schema_name IN ('public')
            AND cmd.schema_name NOT IN ('pg_catalog', 'information_schema')
            AND cmd.schema_name NOT LIKE 'pg_toast%'
            AND cmd.schema_name NOT LIKE 'pg_temp%'
        THEN
            BEGIN
                SELECT c.relname INTO tbl
                FROM pg_catalog.pg_class c
                WHERE c.oid = cmd.objid;

                EXECUTE format(
                    'alter table if exists %I.%I enable row level security',
                    cmd.schema_name,
                    tbl
                );

                RAISE LOG 'rls_auto_enable: enabled RLS on %',
                    cmd.object_identity;
            EXCEPTION
                WHEN OTHERS THEN
                    RAISE LOG 'rls_auto_enable: failed to enable RLS on %',
                        cmd.object_identity;
            END;
        ELSE
            RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)',
                cmd.object_identity,
                cmd.schema_name;
        END IF;
    END LOOP;
END;
$$;

ALTER FUNCTION public.rls_auto_enable() OWNER TO postgres;

-- Preserve existing function access for baseline parity.
-- These permissions will be removed in the hardening migration.

REVOKE ALL ON FUNCTION public.rls_auto_enable()
FROM anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.rls_auto_enable() TO PUBLIC;

DO $baseline$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_event_trigger
        WHERE evtname = 'ensure_rls'
    ) THEN
        CREATE EVENT TRIGGER ensure_rls
        ON ddl_command_end
        WHEN TAG IN (
            'CREATE TABLE',
            'CREATE TABLE AS',
            'SELECT INTO'
        )
        EXECUTE FUNCTION public.rls_auto_enable();
    END IF;
END;
$baseline$;
