BEGIN;

-- Administrative audit history remains owner-readable.
-- Preserve authorized service-side audit insertion.

REVOKE ALL ON TABLE
    public.owner_audit_log
FROM PUBLIC, anon;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE,
       REFERENCES, TRIGGER
ON TABLE public.owner_audit_log
FROM authenticated;

REVOKE UPDATE, DELETE, TRUNCATE,
       REFERENCES, TRIGGER
ON TABLE public.owner_audit_log
FROM service_role;

GRANT SELECT ON TABLE
    public.owner_audit_log
TO authenticated;

GRANT SELECT, INSERT ON TABLE
    public.owner_audit_log
TO service_role;

-- Protect automation audit history.

REVOKE ALL ON TABLE
    public.automation_audit_logs
FROM PUBLIC, anon;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE,
       REFERENCES, TRIGGER
ON TABLE public.automation_audit_logs
FROM authenticated, service_role;

-- Protect migration audit history.

REVOKE ALL ON TABLE
    public.migration_audit_events
FROM PUBLIC, anon;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE,
       REFERENCES, TRIGGER
ON TABLE public.migration_audit_events
FROM authenticated, service_role;

-- Sensitive migration staging records remain
-- accessible through existing authorized workflows.

REVOKE ALL ON TABLE
    public.migration_rows,
    public.migration_changes,
    public.migration_entity_links,
    public.migration_batches,
    public.migration_settings,
    public.migration_custom_fields
FROM PUBLIC, anon;

REVOKE TRUNCATE, REFERENCES, TRIGGER
ON TABLE
    public.migration_rows,
    public.migration_changes,
    public.migration_entity_links,
    public.migration_batches,
    public.migration_settings,
    public.migration_custom_fields
FROM authenticated, service_role;

-- Remove unnecessary anonymous access to financial
-- transaction records without changing agent RLS.

REVOKE ALL ON TABLE
    public.crm_transactions
FROM PUBLIC, anon;

REVOKE TRUNCATE, REFERENCES, TRIGGER
ON TABLE public.crm_transactions
FROM authenticated, service_role;

-- Protect account authorization tables.

REVOKE ALL ON TABLE
    public.owner_administrators,
    public.user_roles,
    public.agent_accounts,
    public.client_account_suspensions
FROM PUBLIC, anon;

REVOKE TRUNCATE, REFERENCES, TRIGGER
ON TABLE
    public.owner_administrators,
    public.user_roles,
    public.agent_accounts,
    public.client_account_suspensions
FROM authenticated, service_role;

-- Preserve existing row-level policies.

ALTER TABLE public.owner_audit_log
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.automation_audit_logs
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.migration_audit_events
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.crm_transactions
    ENABLE ROW LEVEL SECURITY;

COMMIT;