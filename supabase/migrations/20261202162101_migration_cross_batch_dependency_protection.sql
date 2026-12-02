BEGIN;

-- =====================================================
-- 1. CROSS-BATCH DEPENDENCY LOOKUP INDEXES
-- =====================================================

CREATE INDEX migration_active_target_dependency_idx
ON public.migration_entity_links (
    entity_type,
    target_id,
    batch_id
)
WHERE revoked_at IS NULL;

CREATE INDEX migration_imported_target_dependency_idx
ON public.migration_rows (
    target_id,
    batch_id
)
WHERE status IN ('valid', 'imported', 'rollback_conflict');

CREATE INDEX migration_change_target_dependency_idx
ON public.migration_changes (
    target_table,
    target_id,
    batch_id
);


-- =====================================================
-- 2. CROSS-BATCH ROLLBACK DEPENDENCY DETECTION
-- =====================================================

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
    v_entity text;
BEGIN
    PERFORM private.migration_require_owner();

    SELECT *
    INTO STRICT v_change
    FROM public.migration_changes
    WHERE id = p_change_id
      AND batch_id = p_batch_id
    FOR UPDATE;

    IF v_change.operation <> 'insert' THEN
        RETURN NULL;
    END IF;

    -- Communication restrictions are handled by the
    -- existing preservation logic.

    IF v_change.target_table IN (
        'communication_consents',
        'communication_preferences',
        'communication_suppressions'
    ) THEN
        RETURN NULL;
    END IF;

    v_entity := CASE v_change.target_table
        WHEN 'crm_contacts' THEN 'contacts'
        WHEN 'crm_leads' THEN 'leads'
        WHEN 'crm_opportunities' THEN 'opportunities'
        WHEN 'crm_pipelines' THEN 'pipelines'
        WHEN 'crm_pipeline_stages' THEN 'stages'
        WHEN 'crm_tags' THEN 'tags'
        WHEN 'migration_custom_fields' THEN 'custom_fields'
        ELSE NULL
    END;

    -- Protect active external links across all workspaces.

    IF v_entity IS NOT NULL AND EXISTS (
        SELECT 1
        FROM public.migration_entity_links l
        WHERE l.entity_type = v_entity
          AND l.target_id = v_change.target_id
          AND l.batch_id <> p_batch_id
          AND l.revoked_at IS NULL
    ) THEN
        RETURN 'Active external link in another migration batch';
    END IF;

    -- Protect records referenced by another batch,
    -- including unresolved rollback conflicts.

    IF v_entity IS NOT NULL AND EXISTS (
        SELECT 1
        FROM public.migration_rows r
        JOIN public.migration_batches b
          ON b.id = r.batch_id
        WHERE r.batch_id <> p_batch_id
          AND r.target_id = v_change.target_id
          AND r.status IN (
              'valid',
              'imported',
              'rollback_conflict'
          )
          AND b.entity_type = v_entity
          AND b.status NOT IN (
              'cancelled',
              'rolled_back'
          )
    ) THEN
        RETURN 'Destination referenced by another migration row';
    END IF;

    -- Protect destination changes recorded by another
    -- batch, even if the original source differs.

    IF v_entity IS NOT NULL AND EXISTS (
        SELECT 1
        FROM public.migration_changes c
        JOIN public.migration_batches b
          ON b.id = c.batch_id
        WHERE c.batch_id <> p_batch_id
          AND c.target_table = v_change.target_table
          AND c.target_id = v_change.target_id
          AND c.rollback_status <> 'reverted'
          AND b.status NOT IN (
              'cancelled',
              'rolled_back'
          )
    ) THEN
        RETURN 'Destination has another migration change record';
    END IF;

    -- Protect dependent external identifiers within
    -- each linked source workspace.

    IF v_entity IS NOT NULL AND EXISTS (
        SELECT 1
        FROM public.migration_entity_links l
        JOIN public.migration_batches b
          ON b.source_workspace = l.source_workspace
        JOIN public.migration_rows r
          ON r.batch_id = b.id
        WHERE l.entity_type = v_entity
          AND l.target_id = v_change.target_id
          AND l.revoked_at IS NULL
          AND b.id <> p_batch_id
          AND b.status NOT IN (
              'cancelled',
              'rolled_back'
          )
          AND r.status IN (
              'valid',
              'imported',
              'rollback_conflict'
          )
          AND (
              (
                  v_entity = 'contacts'
                  AND r.normalized_data ->> 'contact_external_id'
                      = l.external_id
              )
              OR (
                  v_entity = 'leads'
                  AND r.normalized_data ->> 'lead_external_id'
                      = l.external_id
              )
              OR (
                  v_entity = 'pipelines'
                  AND r.normalized_data ->> 'pipeline_external_id'
                      = l.external_id
              )
              OR (
                  v_entity = 'stages'
                  AND r.normalized_data ->> 'stage_external_id'
                      = l.external_id
              )
              OR (
                  v_entity = 'tags'
                  AND r.normalized_data ->> 'tag_external_id'
                      = l.external_id
              )
          )
    ) THEN
        RETURN 'Dependent external identifier in another batch';
    END IF;

    -- Contact-tag relationships use composite identity,
    -- not a standalone destination identifier.

    IF v_change.target_table = 'crm_contact_tags' THEN

        IF v_change.after_data ->> 'contact_id' IS NULL
            OR v_change.after_data ->> 'tag_id' IS NULL
        THEN
            RETURN 'Contact-tag relationship identity unavailable';
        END IF;

        IF EXISTS (
            SELECT 1
            FROM public.migration_changes c
            JOIN public.migration_batches b
              ON b.id = c.batch_id
            WHERE c.batch_id <> p_batch_id
              AND c.target_table = 'crm_contact_tags'
              AND c.rollback_status <> 'reverted'
              AND b.status NOT IN (
                  'cancelled',
                  'rolled_back'
              )
              AND c.after_data ->> 'contact_id'
                  = v_change.after_data ->> 'contact_id'
              AND c.after_data ->> 'tag_id'
                  = v_change.after_data ->> 'tag_id'
        ) THEN
            RETURN 'Contact-tag relationship shared by another batch';
        END IF;

        -- Reused relationships may not have their own
        -- insertion change record. Resolve both links.

        IF EXISTS (
            SELECT 1
            FROM public.migration_rows r
            JOIN public.migration_batches b
              ON b.id = r.batch_id
            JOIN public.migration_entity_links cl
              ON cl.source_workspace = b.source_workspace
             AND cl.entity_type = 'contacts'
             AND cl.external_id =
                 r.normalized_data ->> 'contact_external_id'
             AND cl.revoked_at IS NULL
            JOIN public.migration_entity_links tl
              ON tl.source_workspace = b.source_workspace
             AND tl.entity_type = 'tags'
             AND tl.external_id =
                 r.normalized_data ->> 'tag_external_id'
             AND tl.revoked_at IS NULL
            WHERE r.batch_id <> p_batch_id
              AND r.status IN (
                  'valid',
                  'imported',
                  'rollback_conflict'
              )
              AND b.status NOT IN (
                  'cancelled',
                  'rolled_back'
              )
              AND cl.target_id::text =
                  v_change.after_data ->> 'contact_id'
              AND tl.target_id::text =
                  v_change.after_data ->> 'tag_id'
        ) THEN
            RETURN 'Contact-tag relationship reused by another batch';
        END IF;

    END IF;

    RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION
    private.migration_rollback_dependency_reason(uuid, uuid)
FROM PUBLIC, anon, authenticated, service_role;


-- =====================================================
-- 3. PRESERVE THE EXISTING ROLLBACK IMPLEMENTATION
-- =====================================================

ALTER FUNCTION private.migration_rollback_change(uuid, uuid)
RENAME TO migration_rollback_change_original;

REVOKE ALL ON FUNCTION
    private.migration_rollback_change_original(uuid, uuid)
FROM PUBLIC, anon, authenticated, service_role;


-- =====================================================
-- 4. PROTECTED ROLLBACK ENTRY POINT
-- =====================================================

CREATE FUNCTION private.migration_rollback_change(
    p_batch_id uuid,
    p_change_id uuid
)
RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
    v_actor uuid;
    v_change public.migration_changes%ROWTYPE;
    v_reason text;
BEGIN
    v_actor := private.migration_require_owner();

    IF NOT coalesce(private.account_access_allowed(), false) THEN
        RAISE EXCEPTION 'Account access required'
            USING ERRCODE = '42501';
    END IF;

    PERFORM pg_advisory_xact_lock(
        hashtextextended('ghl_migration_execution', 0)
    );

    PERFORM 1
    FROM public.migration_batches
    WHERE id = p_batch_id
      AND status = 'rolling_back'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Rollback context required';
    END IF;

    SELECT *
    INTO STRICT v_change
    FROM public.migration_changes
    WHERE id = p_change_id
      AND batch_id = p_batch_id
    FOR UPDATE;

    IF v_change.rollback_status <> 'pending' THEN
        RETURN v_change.rollback_status;
    END IF;

    v_reason :=
        private.migration_rollback_dependency_reason(
            p_batch_id,
            p_change_id
        );

    IF v_reason IS NOT NULL THEN

        UPDATE public.migration_changes
        SET rollback_status = 'conflict',
            rollback_reason = v_reason,
            rolled_back_at = now()
        WHERE id = p_change_id;

        INSERT INTO public.migration_audit_events (
            batch_id,
            row_id,
            actor_id,
            action,
            details
        )
        VALUES (
            p_batch_id,
            v_change.row_id,
            v_actor,
            'rollback_change_processed',
            jsonb_build_object(
                'change_id', p_change_id,
                'target_table', v_change.target_table,
                'status', 'conflict',
                'reason', v_reason
            )
        );

        RETURN 'conflict';

    END IF;

    RETURN private.migration_rollback_change_original(
        p_batch_id,
        p_change_id
    );
END;
$function$;

REVOKE ALL ON FUNCTION
    private.migration_rollback_change(uuid, uuid)
FROM PUBLIC, anon, authenticated, service_role;


-- =====================================================
-- 5. ENSURE BATCH ROLLBACK USES THE PROTECTED FUNCTION
-- =====================================================

DO $block$
DECLARE
    v_definition text;
BEGIN
    SELECT pg_get_functiondef(
        'private.migration_rollback_batch(uuid,bigint,text)'
        ::regprocedure
    )
    INTO v_definition;

    IF strpos(
        v_definition,
        'private.migration_rollback_change('
    ) = 0 THEN
        RAISE EXCEPTION 'Unexpected rollback batch contract';
    END IF;

    -- Recreate the existing definition to bind subsequent
    -- calls to the protected rollback entry point.

    EXECUTE v_definition;
END;
$block$;

COMMIT;