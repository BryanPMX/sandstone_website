BEGIN;

-- =====================================================
-- 1. COMMUNICATION DEPENDENCY DETECTION
-- =====================================================

CREATE FUNCTION private.migration_contact_communication_dependency(
    p_contact_id uuid
)
RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
BEGIN
    IF p_contact_id IS NULL THEN
        RETURN 'Contact identity unavailable';
    END IF;

    PERFORM 1
    FROM public.crm_contacts
    WHERE id = p_contact_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.communication_opt_outs
        WHERE contact_id = p_contact_id
    ) THEN
        RETURN 'Contact has communication opt-out history';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.communication_consents
        WHERE contact_id = p_contact_id
    ) THEN
        RETURN 'Contact has communication consent history';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.communication_preferences
        WHERE contact_id = p_contact_id
    ) THEN
        RETURN 'Contact has communication preference history';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.communication_records
        WHERE contact_id = p_contact_id
    ) THEN
        RETURN 'Contact has communication activity history';
    END IF;

    RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION
    private.migration_contact_communication_dependency(uuid)
FROM PUBLIC, anon, authenticated, service_role;


-- =====================================================
-- 2. EXTEND EXISTING ROLLBACK DEPENDENCY CHECKS
-- =====================================================

ALTER FUNCTION private.migration_rollback_dependency_reason(
    uuid, uuid
)
RENAME TO migration_rollback_dependency_reason_base;

REVOKE ALL ON FUNCTION
    private.migration_rollback_dependency_reason_base(
        uuid, uuid
    )
FROM PUBLIC, anon, authenticated, service_role;


CREATE FUNCTION private.migration_rollback_dependency_reason(
    p_batch_id uuid,
    p_change_id uuid
)
RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
    v_change public.migration_changes%ROWTYPE;
    v_reason text;
BEGIN
    PERFORM private.migration_require_owner();

    IF NOT coalesce(
        private.account_access_allowed(),
        false
    ) THEN
        RAISE EXCEPTION 'Account access required'
            USING ERRCODE = '42501';
    END IF;

    SELECT *
    INTO STRICT v_change
    FROM public.migration_changes
    WHERE id = p_change_id
      AND batch_id = p_batch_id
    FOR UPDATE;

    -- Retain all previously implemented cross-batch
    -- and cross-workspace dependency checks.

    v_reason :=
        private.migration_rollback_dependency_reason_base(
            p_batch_id,
            p_change_id
        );

    IF v_reason IS NOT NULL THEN
        RETURN v_reason;
    END IF;

    -- Communication restrictions and consent records
    -- are never automatically reversed by this wrapper.

    IF v_change.target_table IN (
        'communication_consents',
        'communication_preferences',
        'communication_suppressions'
    ) THEN
        RETURN 'Communication safety record requires preservation';
    END IF;

    -- Prevent cascading removal of communication
    -- history when deleting an imported contact.

    IF v_change.target_table = 'crm_contacts'
        AND v_change.operation = 'insert'
    THEN

        v_reason :=
            private.migration_contact_communication_dependency(
                v_change.target_id
            );

        IF v_reason IS NOT NULL THEN
            RETURN v_reason;
        END IF;

    END IF;

    -- Contact updates that change communication
    -- destinations require independent reconciliation.

    IF v_change.target_table = 'crm_contacts'
        AND v_change.operation = 'update'
    THEN

        IF (
            v_change.before_data ->> 'email'
            IS DISTINCT FROM
            v_change.after_data ->> 'email'
        )
        OR (
            v_change.before_data ->> 'phone'
            IS DISTINCT FROM
            v_change.after_data ->> 'phone'
        )
        THEN
            RETURN 'Contact destination change requires reconciliation';
        END IF;

    END IF;

    RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION
    private.migration_rollback_dependency_reason(uuid, uuid)
FROM PUBLIC, anon, authenticated, service_role;


-- =====================================================
-- 3. REFRESH PROTECTED ROLLBACK FUNCTION
-- =====================================================

DO $block$
DECLARE
    v_definition text;
BEGIN
    SELECT pg_get_functiondef(
        'private.migration_rollback_change(uuid,uuid)'
        ::regprocedure
    )
    INTO v_definition;

    IF strpos(
        v_definition,
        'private.migration_rollback_dependency_reason('
    ) = 0 THEN
        RAISE EXCEPTION
            'Unexpected rollback dependency contract';
    END IF;

    EXECUTE v_definition;
END;
$block$;


-- =====================================================
-- 4. PRESERVATION INDEXES
-- =====================================================

CREATE INDEX IF NOT EXISTS
    migration_contact_opt_out_dependency_idx
ON public.communication_opt_outs(contact_id);

CREATE INDEX IF NOT EXISTS
    migration_contact_consent_dependency_idx
ON public.communication_consents(contact_id);

CREATE INDEX IF NOT EXISTS
    migration_contact_record_dependency_idx
ON public.communication_records(contact_id);

COMMIT;