CREATE OR REPLACE FUNCTION private.migration_cancel_batch(
    p_batch_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_actor uuid;
    v_batch public.migration_batches%ROWTYPE;
BEGIN
    v_actor := private.migration_require_owner();

    PERFORM pg_advisory_xact_lock(
        hashtextextended('ghl_migration_execution', 0)
    );

    SELECT *
    INTO STRICT v_batch
    FROM public.migration_batches
    WHERE id = p_batch_id
    FOR UPDATE;

    IF v_batch.status = 'cancelled' THEN
        RETURN;
    END IF;

    IF v_batch.status NOT IN (
        'draft', 'mapped', 'validated', 'ready'
    ) THEN
        RAISE EXCEPTION 'Batch cannot be cancelled in its current state';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.migration_rows
        WHERE batch_id = p_batch_id
          AND status IN (
              'imported', 'rolled_back', 'rollback_conflict'
          )
    ) OR EXISTS (
        SELECT 1
        FROM public.migration_changes
        WHERE batch_id = p_batch_id
    ) THEN
        RAISE EXCEPTION 'Processed batches require reconciliation';
    END IF;

    UPDATE public.migration_batches
    SET status = 'cancelled',
        revision = revision + 1,
        validated_revision = NULL,
        validated_at = NULL,
        approved_by = NULL,
        approved_at = NULL,
        updated_at = now()
    WHERE id = p_batch_id;

    INSERT INTO public.migration_audit_events (
        batch_id,
        actor_id,
        action,
        details
    )
    VALUES (
        p_batch_id,
        v_actor,
        'batch_cancelled',
        jsonb_build_object(
            'previous_status', v_batch.status,
            'revision', v_batch.revision + 1
        )
    );
END;
$function$;

REVOKE ALL ON FUNCTION private.migration_cancel_batch(uuid)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION private.migration_cancel_batch(uuid)
TO authenticated;

CREATE FUNCTION private.migration_assert_rollback_order(
    p_batch_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
    v_batch public.migration_batches%ROWTYPE;
BEGIN
    PERFORM private.migration_require_owner();

    SELECT *
    INTO STRICT v_batch
    FROM public.migration_batches
    WHERE id = p_batch_id;

    -- Conservatively protect records that may be shared
    -- by subsequently executed batches.

    IF EXISTS (
        SELECT 1
        FROM public.migration_batches other
        WHERE other.id <> p_batch_id
          AND other.source_workspace = v_batch.source_workspace
          AND other.started_at IS NOT NULL
          AND other.status NOT IN ('rolled_back', 'cancelled')
          AND (
              v_batch.started_at IS NULL
              OR other.started_at >= v_batch.started_at
          )
          AND EXISTS (
              SELECT 1
              FROM public.migration_rows r
              WHERE r.batch_id = other.id
                AND r.status IN (
                    'imported', 'rollback_conflict'
                )
          )
    ) THEN
        RAISE EXCEPTION
            'Reconcile subsequent workspace imports before rollback';
    END IF;
END;
$function$;

REVOKE ALL ON FUNCTION
    private.migration_assert_rollback_order(uuid)
FROM PUBLIC, anon, authenticated, service_role;

DO $patch$
DECLARE
    v_definition text;
    v_anchor text;
    v_replacement text;
BEGIN
    SELECT pg_get_functiondef(
        'private.migration_rollback_batch(uuid,bigint,text)'::regprocedure
    )
    INTO v_definition;

    v_anchor :=
        'hashtextextended(''ghl_migration_execution'', 0)';

    IF strpos(v_definition, v_anchor) = 0 THEN
        RAISE EXCEPTION 'Rollback serialization lock missing';
    END IF;

    -- Add the order check immediately after the existing
    -- transaction-level execution lock.

    v_anchor := v_anchor || E'\n    );';

    IF strpos(v_definition, v_anchor) = 0 THEN
        RAISE EXCEPTION 'Unexpected rollback lock formatting';
    END IF;

    v_replacement := v_anchor
        || E'\n\n    PERFORM private.migration_assert_rollback_order(p_batch_id);';

    EXECUTE replace(
        v_definition,
        v_anchor,
        v_replacement
    );
END;
$patch$;

DO $patch$
DECLARE
    v_definition text;
    v_anchor text;
BEGIN
    SELECT pg_get_functiondef(
        'private.migration_execute_chunk(uuid,bigint)'::regprocedure
    )
    INTO v_definition;

    v_anchor :=
        'hashtextextended(''ghl_migration_execution'', 0)'
        || E'\n    );';

    IF strpos(v_definition, v_anchor) = 0 THEN
        RAISE EXCEPTION 'Unexpected execution lock formatting';
    END IF;

    EXECUTE replace(
        v_definition,
        v_anchor,
        v_anchor || E'

    IF EXISTS (
        SELECT 1
        FROM public.migration_batches
        WHERE status = ''rolling_back''
    ) THEN
        RAISE EXCEPTION
            ''Complete active rollback before importing another batch'';
    END IF;
'
    );
END;
$patch$;