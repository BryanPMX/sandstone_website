BEGIN;

ALTER TABLE public.agent_accounts
ADD COLUMN IF NOT EXISTS removed_at timestamptz;

ALTER TABLE public.agent_accounts
ADD COLUMN IF NOT EXISTS password_reset_version bigint
NOT NULL DEFAULT 0;

ALTER TABLE public.agent_accounts
ADD CONSTRAINT agent_removed_account_inactive
CHECK (removed_at IS NULL OR active = false);

CREATE OR REPLACE FUNCTION private.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    employee_slug text;
    account_role text;
BEGIN
    employee_slug :=
        NEW.raw_app_meta_data ->> 'sandstone_employee_slug';

    account_role := CASE
        WHEN employee_slug IS NOT NULL THEN 'agent'
        ELSE 'client'
    END;

    INSERT INTO public.profiles (
        id,
        first_name,
        last_name,
        interest
    )
    VALUES (
        NEW.id,
        coalesce(
            nullif(left(trim(
                NEW.raw_user_meta_data ->> 'first_name'
            ), 100), ''),
            'New'
        ),
        coalesce(
            nullif(left(trim(
                NEW.raw_user_meta_data ->> 'last_name'
            ), 100), ''),
            CASE
                WHEN account_role = 'agent' THEN 'Agent'
                ELSE 'Client'
            END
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
        account_role
    );

    IF account_role = 'agent' THEN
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
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.handle_new_user()
FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.agent_can_access_client(
    target_client uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
    SELECT auth.uid() IS NOT NULL
    AND EXISTS (
        SELECT 1
        FROM public.agent_accounts aa
        JOIN public.user_roles r
          ON r.user_id = aa.user_id
        JOIN public.client_agent_assignments a
          ON a.agent_slug = aa.agent_slug
        JOIN auth.users u
          ON u.id = aa.user_id
        WHERE aa.user_id = auth.uid()
          AND r.role = 'agent'
          AND aa.active
          AND aa.removed_at IS NULL
          AND NOT aa.must_change_password
          AND a.user_id = target_client
          AND u.email_confirmed_at IS NOT NULL
          AND NOT coalesce(u.is_anonymous, false)
          AND (
              u.banned_until IS NULL
              OR u.banned_until <= now()
          )
    );
$function$;

REVOKE ALL ON FUNCTION private.agent_can_access_client(uuid)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION private.agent_can_access_client(uuid)
TO authenticated;

CREATE OR REPLACE FUNCTION private.portal_conversation_access(
    target_id uuid,
    require_active boolean DEFAULT false
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
    SELECT private.portal_verified_user()
    AND EXISTS (
        SELECT 1
        FROM public.conversations c
        JOIN public.conversation_participants p
          ON p.conversation_id = c.id
        JOIN public.user_roles r
          ON r.user_id = p.user_id
        WHERE c.id = target_id
          AND p.user_id = auth.uid()
          AND (
              NOT require_active
              OR c.status = 'active'
          )
          AND (
              (
                  p.participant_role = 'client'
                  AND r.role = 'client'
                  AND c.client_id = auth.uid()
                  AND (
                      NOT require_active
                      OR EXISTS (
                          SELECT 1
                          FROM public.client_agent_assignments a
                          JOIN public.agent_accounts aa
                            ON aa.agent_slug = a.agent_slug
                          JOIN public.user_roles ar
                            ON ar.user_id = aa.user_id
                          JOIN auth.users au
                            ON au.id = aa.user_id
                          JOIN public.conversation_participants ap
                            ON ap.conversation_id = c.id
                           AND ap.user_id = aa.user_id
                           AND ap.participant_role = 'agent'
                          WHERE a.user_id = c.client_id
                            AND a.agent_slug = c.agent_slug
                            AND aa.active
                            AND aa.removed_at IS NULL
                            AND NOT aa.must_change_password
                            AND ar.role = 'agent'
                            AND au.email_confirmed_at IS NOT NULL
                            AND NOT coalesce(au.is_anonymous, false)
                            AND (
                                au.banned_until IS NULL
                                OR au.banned_until <= now()
                            )
                      )
                  )
              )
              OR
              (
                  p.participant_role = 'agent'
                  AND r.role = 'agent'
                  AND c.status = 'active'
                  AND private.agent_can_access_client(c.client_id)
                  AND EXISTS (
                      SELECT 1
                      FROM public.agent_accounts aa
                      JOIN public.user_roles cr
                        ON cr.user_id = c.client_id
                      JOIN auth.users cu
                        ON cu.id = c.client_id
                      WHERE aa.user_id = auth.uid()
                        AND aa.agent_slug = c.agent_slug
                        AND cr.role = 'client'
                        AND cu.email_confirmed_at IS NOT NULL
                        AND NOT coalesce(cu.is_anonymous, false)
                        AND (
                            cu.banned_until IS NULL
                            OR cu.banned_until <= now()
                        )
                  )
              )
          )
    );
$function$;

REVOKE ALL ON FUNCTION
private.portal_conversation_access(uuid, boolean)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
private.portal_conversation_access(uuid, boolean)
TO authenticated;

GRANT SELECT, INSERT, UPDATE
ON public.agent_accounts
TO service_role;

GRANT SELECT, INSERT
ON public.owner_audit_log
TO service_role;

COMMIT;