BEGIN;

-- =====================================================
-- 1. RECOVERY ASSESSMENT INDEXES
-- =====================================================

CREATE INDEX migration_failed_row_review_idx
ON public.migration_rows(batch_id, row_number)
WHERE status = 'failed';

CREATE INDEX migration_row_change_review_idx
ON public.migration_changes(batch_id, row_id);

-- =====================================================
-- 2. FAILED ROW AND LINKED CONTACT ASSESSMENT
-- =====================================================

CREATE FUNCTION private.migration_row_recovery_reason(
    p_batch_id uuid,
    p_row_id uuid
)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
    v_batch public.migration_batches%ROWTYPE;
    v_row public.migration_rows%ROWTYPE;
BEGIN
    SELECT *
    INTO STRICT v_batch
    FROM public.migration_batches
    WHERE id = p_batch_id;

    SELECT *
    INTO STRICT v_row
    FROM public.migration_rows
    WHERE id = p_row_id
      AND batch_id = p_batch_id;

    IF v_row.status <> 'failed' THEN
        RETURN 'not_failed';
    END IF;

    IF v_row.resolution NOT IN (
        'create',
        'link_existing'
    ) THEN
        RETURN 'resolution_required';
    END IF;

    -- A failed row with recorded destination changes
    -- must not be automatically retried.

    IF EXISTS (
        SELECT 1
        FROM public.migration_changes
        WHERE batch_id = p_batch_id
          AND row_id = p_row_id
    ) THEN
        RETURN 'existing_destination_changes';
    END IF;

    IF v_row.external_id IS NULL
        OR btrim(v_row.external_id) = ''
    THEN
        RETURN 'external_identity_required';
    END IF;

    -- Protect existing source identities across batches.

    IF EXISTS (
        SELECT 1
        FROM public.migration_entity_links l
        WHERE l.source_workspace = v_batch.source_workspace
          AND l.entity_type = v_batch.entity_type
          AND l.external_id = v_row.external_id
          AND l.revoked_at IS NULL
    ) THEN
        RETURN 'existing_external_link';
    END IF;

    IF v_row.resolution = 'create'
        AND v_row.target_id IS NOT NULL
    THEN
        RETURN 'unexpected_destination';
    END IF;

    IF v_row.resolution = 'link_existing' THEN

        IF v_row.target_id IS NULL THEN
            RETURN 'missing_linked_destination';
        END IF;

        IF v_batch.entity_type <> 'contacts' THEN
            RETURN 'linked_entity_review_required';
        END IF;

        IF NOT EXISTS (
            SELECT 1
            FROM public.crm_contacts c
            WHERE c.id = v_row.target_id
              AND c.status = 'active'
        ) THEN
            RETURN 'linked_contact_unavailable';
        END IF;

        -- Linked contacts require explicit reconciliation.
        -- Do not overwrite their identity, assignment,
        -- account relationship or communication consent.

        RETURN 'linked_contact_reconciliation_required';

    END IF;

    IF jsonb_array_length(v_row.duplicate_candidates) > 0 THEN
        RETURN 'duplicate_review_required';
    END IF;

    RETURN 'revalidation_required';
END;
$function$;

REVOKE ALL ON FUNCTION
    private.migration_row_recovery_reason(uuid, uuid)
FROM PUBLIC, anon, authenticated, service_role;


-- =====================================================
-- 3. OWNER RECOVERY ASSESSMENT REPORT
-- =====================================================

CREATE FUNCTION private.migration_recovery_assessment(
    p_batch_id uuid,
    p_page integer DEFAULT 1
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_batch public.migration_batches%ROWTYPE;
    v_page integer;
    v_total bigint;
    v_rows jsonb;
BEGIN
    PERFORM private.migration_require_owner();

    IF NOT coalesce(
        private.account_access_allowed(),
        false
    ) THEN
        RAISE EXCEPTION 'Account access required'
            USING ERRCODE = '42501';
    END IF;

    v_page := greatest(
        1,
        least(coalesce(p_page, 1), 100)
    );

    SELECT *
    INTO STRICT v_batch
    FROM public.migration_batches
    WHERE id = p_batch_id;

    SELECT count(*)
    INTO v_total
    FROM public.migration_rows
    WHERE batch_id = p_batch_id
      AND status = 'failed';

    v_page := least(
        v_page,
        greatest(1, ceil(v_total / 50.0)::integer)
    );

    SELECT coalesce(
        jsonb_agg(
            jsonb_build_object(
                'id', r.id,
                'rowNumber', r.row_number,
                'resolution', r.resolution,
                'targetId', r.target_id,
                'reason',
                    private.migration_row_recovery_reason(
                        p_batch_id,
                        r.id
                    )
            )
            ORDER BY r.row_number
        ),
        '[]'::jsonb
    )
    INTO v_rows
    FROM (
        SELECT id, row_number, resolution, target_id
        FROM public.migration_rows
        WHERE batch_id = p_batch_id
          AND status = 'failed'
        ORDER BY row_number
        LIMIT 50
        OFFSET ((v_page - 1) * 50)
    ) r;

    RETURN jsonb_build_object(
        'batchId', v_batch.id,
        'batchStatus', v_batch.status,
        'entityType', v_batch.entity_type,
        'revision', v_batch.revision::text,
        'page', v_page,
        'total', v_total,
        'pageSize', 50,
        'rows', v_rows
    );
END;
$function$;

CREATE FUNCTION public.migration_recovery_assessment(
    p_batch_id uuid,
    p_page integer DEFAULT 1
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.migration_recovery_assessment(
        p_batch_id,
        p_page
    );
$function$;

REVOKE ALL ON FUNCTION
    private.migration_recovery_assessment(uuid, integer),
    public.migration_recovery_assessment(uuid, integer)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    private.migration_recovery_assessment(uuid, integer),
    public.migration_recovery_assessment(uuid, integer)
TO authenticated;


-- =====================================================
-- 4. PREVENT UNSAFE FAILED ROW RESET
-- =====================================================

CREATE FUNCTION private.migration_guard_failed_row_reset()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_reason text;
BEGIN
    IF OLD.status = 'failed'
        AND NEW.status = 'valid'
    THEN
        v_reason :=
            private.migration_row_recovery_reason(
                OLD.batch_id,
                OLD.id
            );

        -- Only rows without known destination conflicts
        -- may proceed through the existing retry path.
        -- Existing validation requirements still apply.

        IF v_reason IS DISTINCT FROM 'revalidation_required' THEN
            RAISE EXCEPTION
                'Failed migration row requires reconciliation'
                USING ERRCODE = '23514';
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION
    private.migration_guard_failed_row_reset()
FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER migration_guard_failed_row_reset
BEFORE UPDATE OF status
ON public.migration_rows
FOR EACH ROW
WHEN (
    OLD.status = 'failed'
    AND NEW.status = 'valid'
)
EXECUTE FUNCTION private.migration_guard_failed_row_reset();

COMMIT;