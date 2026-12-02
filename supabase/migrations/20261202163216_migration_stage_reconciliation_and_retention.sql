BEGIN;

-- =====================================================
-- 1. EXISTING PIPELINE STAGE RECONCILIATION
-- =====================================================

DO $patch$
DECLARE
    v_definition text;
    v_original text;
BEGIN
    v_definition := pg_get_functiondef(
        'private.migration_execute_remaining_entity(uuid,uuid)'
        ::regprocedure
    );

    v_original := v_definition;

    v_definition := replace(
        v_definition,
        $old$
                      AND slug = d ->> 'stage_slug'
                      AND active
$old$,
        $new$
                      AND slug = d ->> 'stage_slug'
                      AND name = d ->> 'stage_name'
                      AND sort_order = (d ->> 'stage_order')::integer
                      AND probability = (d ->> 'stage_probability')::integer
                      AND stage_type = d ->> 'stage_type'
                      AND active
$new$
    );

    IF v_definition = v_original THEN
        RAISE EXCEPTION 'Stage reconciliation anchor not found';
    END IF;

    EXECUTE v_definition;
END;
$patch$;


-- =====================================================
-- 2. RETENTION ASSESSMENT
-- =====================================================

CREATE FUNCTION private.migration_retention_assessment(
    p_batch_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    b public.migration_batches%ROWTYPE;
    v_rows bigint;
    v_raw_bytes bigint;
    v_normalized_bytes bigint;
    v_unresolved bigint;
    v_changes bigint;
    v_links bigint;
    v_review_after timestamptz;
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
    INTO STRICT b
    FROM public.migration_batches
    WHERE id = p_batch_id;

    SELECT
        count(*),
        coalesce(sum(octet_length(raw_data::text)), 0),
        coalesce(sum(octet_length(normalized_data::text)), 0),
        count(*) FILTER (
            WHERE status IN (
                'pending',
                'invalid',
                'duplicate',
                'failed',
                'rollback_conflict'
            )
            OR resolution = 'unresolved'
        )
    INTO
        v_rows,
        v_raw_bytes,
        v_normalized_bytes,
        v_unresolved
    FROM public.migration_rows
    WHERE batch_id = p_batch_id;

    SELECT count(*)
    INTO v_changes
    FROM public.migration_changes
    WHERE batch_id = p_batch_id;

    SELECT count(*)
    INTO v_links
    FROM public.migration_entity_links
    WHERE batch_id = p_batch_id
      AND revoked_at IS NULL;

    v_review_after :=
        b.updated_at + interval '90 days';

    RETURN jsonb_build_object(
        'batchId', b.id,
        'status', b.status,
        'revision', b.revision::text,
        'rowCount', v_rows,
        'rawBytes', v_raw_bytes,
        'normalizedBytes', v_normalized_bytes,
        'unresolvedRows', v_unresolved,
        'changeRecords', v_changes,
        'activeExternalLinks', v_links,
        'reviewAfter', v_review_after,
        'reviewDue', now() >= v_review_after,
        'purgeEnabled', false,
        'requiresReconciliation',
            v_unresolved > 0
            OR v_changes > 0
            OR v_links > 0,
        'automaticDeletion', false
    );
END;
$function$;

CREATE FUNCTION public.migration_retention_assessment(
    p_batch_id uuid
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.migration_retention_assessment(
        p_batch_id
    );
$function$;

REVOKE ALL ON FUNCTION
    private.migration_retention_assessment(uuid),
    public.migration_retention_assessment(uuid)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    private.migration_retention_assessment(uuid),
    public.migration_retention_assessment(uuid)
TO authenticated;

COMMIT;