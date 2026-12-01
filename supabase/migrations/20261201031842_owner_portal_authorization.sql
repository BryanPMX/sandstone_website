BEGIN;

CREATE UNIQUE INDEX IF NOT EXISTS
    owner_administrators_single_owner
ON public.owner_administrators ((true));

ALTER TABLE public.owner_administrators
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.owner_administrators
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.owner_administrators
TO authenticated;

DROP POLICY IF EXISTS "Owner views own authorization"
ON public.owner_administrators;

CREATE POLICY "Owner views own authorization"
ON public.owner_administrators
FOR SELECT TO authenticated
USING (
    user_id = (SELECT auth.uid())
    AND (SELECT private.is_owner_administrator())
);

DROP POLICY IF EXISTS "Owner views agent accounts"
ON public.agent_accounts;

CREATE POLICY "Owner views agent accounts"
ON public.agent_accounts
FOR SELECT TO authenticated
USING (
    (SELECT private.is_owner_administrator())
);

CREATE TABLE IF NOT EXISTS public.owner_audit_log (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id uuid NOT NULL,
    target_user_id uuid,
    action text NOT NULL,
    details jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.owner_audit_log
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.owner_audit_log
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.owner_audit_log
TO authenticated;

CREATE POLICY "Owner views administrative audit"
ON public.owner_audit_log
FOR SELECT TO authenticated
USING (
    (SELECT private.is_owner_administrator())
);

CREATE INDEX IF NOT EXISTS owner_audit_log_created_at_idx
ON public.owner_audit_log (created_at DESC);

COMMIT;