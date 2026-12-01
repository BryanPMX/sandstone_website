CREATE FUNCTION private.migration_execution_progress(
    p_batch_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    b public.migration_batches%ROWTYPE;
    s jsonb;
BEGIN
    PERFORM private.migration_require_owner();

    SELECT * INTO STRICT b
    FROM public.migration_batches
    WHERE id = p_batch_id;

    SELECT jsonb_build_object(
        'total', count(*),
        'imported', count(*) FILTER (
            WHERE status = 'imported'
        ),
        'remaining', count(*) FILTER (
            WHERE status = 'valid'
        ),
        'failed', count(*) FILTER (
            WHERE status = 'failed'
        ),
        'skipped', count(*) FILTER (
            WHERE status = 'skipped'
        ),
        'invalid', count(*) FILTER (
            WHERE status = 'invalid'
        ),
        'duplicate', count(*) FILTER (
            WHERE status = 'duplicate'
        ),
        'rolled_back', count(*) FILTER (
            WHERE status = 'rolled_back'
        ),
        'rollback_conflict', count(*) FILTER (
            WHERE status = 'rollback_conflict'
        ),
        'percent_complete', coalesce(
            round(
                100.0 * count(*) FILTER (
                    WHERE status IN ('imported', 'skipped')
                ) / nullif(count(*), 0),
                2
            ),
            0
        )
    )
    INTO s
    FROM public.migration_rows
    WHERE batch_id = p_batch_id;

    RETURN s || jsonb_build_object(
        'batch_id', b.id,
        'entity_type', b.entity_type,
        'status', b.status,
        'revision', b.revision,
        'started_at', b.started_at,
        'completed_at', b.completed_at,
        'approved_at', b.approved_at,
        'updated_at', b.updated_at
    );
END;
$function$;

CREATE FUNCTION private.migration_retry_failed(
    p_batch_id uuid,
    p_expected_revision bigint,
    p_confirmation text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    b public.migration_batches%ROWTYPE;
    v_actor uuid;
    v_count integer;
    v_revision bigint;
BEGIN
    v_actor := private.migration_require_owner();

    IF p_confirmation IS DISTINCT FROM
        'RETRY FAILED IMPORT'
    THEN
        RAISE EXCEPTION 'Explicit retry confirmation required'
            USING ERRCODE = '22023';
    END IF;

    PERFORM pg_advisory_xact_lock(
        hashtextextended('ghl_migration_execution', 0)
    );

    SELECT * INTO STRICT b
    FROM public.migration_batches
    WHERE id = p_batch_id
    FOR UPDATE;

    IF b.status <> 'failed'
       OR b.revision IS DISTINCT FROM p_expected_revision
       OR b.validated_revision IS DISTINCT FROM b.revision
       OR b.approved_by IS NULL
       OR b.approved_at IS NULL
    THEN
        RAISE EXCEPTION 'Batch is not eligible for retry';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.migration_rows r
        WHERE r.batch_id = p_batch_id
          AND r.status = 'failed'
          AND (
              r.resolution NOT IN (
                  'create', 'link_existing'
              )
              OR (
                  r.resolution = 'create'
                  AND r.target_id IS NOT NULL
              )
              OR (
                  r.resolution = 'link_existing'
                  AND r.target_id IS NULL
              )
              OR EXISTS (
                  SELECT 1
                  FROM public.migration_changes c
                  WHERE c.row_id = r.id
              )
          )
    ) THEN
        RAISE EXCEPTION
            'Failed rows require manual reconciliation';
    END IF;

    UPDATE public.migration_rows
    SET status = 'valid',
        validation_errors = '[]'::jsonb,
        processed_at = NULL,
        updated_at = now()
    WHERE batch_id = p_batch_id
      AND status = 'failed';

    GET DIAGNOSTICS v_count = ROW_COUNT;

    IF v_count = 0 THEN
        RAISE EXCEPTION 'No failed rows available';
    END IF;

    UPDATE public.migration_batches
    SET status = 'paused',
        revision = revision + 1,
        validated_revision = revision + 1,
        approved_by = v_actor,
        approved_at = now(),
        completed_at = NULL,
        updated_at = now()
    WHERE id = p_batch_id
    RETURNING revision INTO v_revision;

    INSERT INTO public.migration_audit_events (
        batch_id,
        actor_id,
        action,
        details
    )
    VALUES (
        p_batch_id,
        v_actor,
        'failed_rows_retry_authorized',
        jsonb_build_object(
            'row_count', v_count,
            'revision', v_revision,
            'execution_started', false
        )
    );

    RETURN private.migration_execution_progress(
        p_batch_id
    );
END;
$function$;

CREATE FUNCTION public.migration_execution_progress(
    p_batch_id uuid
)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.migration_execution_progress(
        p_batch_id
    );
$function$;

CREATE FUNCTION public.migration_retry_failed(
    p_batch_id uuid,
    p_expected_revision bigint,
    p_confirmation text
)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.migration_retry_failed(
        p_batch_id,
        p_expected_revision,
        p_confirmation
    );
$function$;

REVOKE ALL ON FUNCTION
    private.migration_execution_progress(uuid),
    public.migration_execution_progress(uuid),
    private.migration_retry_failed(uuid,bigint,text),
    public.migration_retry_failed(uuid,bigint,text)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    private.migration_execution_progress(uuid),
    public.migration_execution_progress(uuid),
    private.migration_retry_failed(uuid,bigint,text),
    public.migration_retry_failed(uuid,bigint,text)
TO authenticated;

-- Each successful chunk advances the revision.
-- Replayed requests cannot process another chunk
-- using the previous revision.

DO $patch$
DECLARE
    v_definition text;
    v_old text;
    v_new text;
BEGIN
    SELECT pg_get_functiondef(
        'private.migration_execute_chunk(uuid,bigint)'::regprocedure
    )
    INTO v_definition;

    v_old := 'SET status = v_status,';

    v_new := 'SET status = v_status,'
        || E'\n        revision = revision + 1,'
        || E'\n        validated_revision = revision + 1,';

    IF strpos(v_definition, v_old) = 0 THEN
        RAISE EXCEPTION 'Unexpected execution status contract';
    END IF;

    v_definition := replace(
        v_definition, v_old, v_new
    );

    v_old := 'RETURN v_summary || jsonb_build_object(';

    v_new := 'RETURN private.migration_execution_progress(p_batch_id) || jsonb_build_object(';

    IF strpos(v_definition, v_old) = 0 THEN
        RAISE EXCEPTION 'Unexpected execution response contract';
    END IF;

    EXECUTE replace(
        v_definition, v_old, v_new
    );
END;
$patch$;

-- Prevent lead duplicates and protect the linked contact
-- against concurrent archival or deletion.

DO $patch$
DECLARE
    v_definition text;
    v_old text;
    v_new text;
BEGIN
    SELECT pg_get_functiondef(
        'private.migration_execute_row(uuid,uuid)'::regprocedure
    )
    INTO v_definition;

    v_old := 'INSERT INTO public.crm_leads AS l (';

    v_new := $code$
            LOCK TABLE public.crm_leads
            IN SHARE ROW EXCLUSIVE MODE;

            PERFORM 1
            FROM public.crm_contacts
            WHERE id = v_contact
              AND archived_at IS NULL
            FOR SHARE;

            IF NOT FOUND THEN
                RAISE EXCEPTION
                    'Contact relationship unavailable';
            END IF;

            IF EXISTS (
                SELECT 1
                FROM public.crm_leads
                WHERE contact_id = v_contact
                  AND lower(btrim(title)) =
                      lower(btrim(v_data ->> 'title'))
            ) THEN
                RAISE EXCEPTION
                    'Possible lead duplicate';
            END IF;

            INSERT INTO public.crm_leads AS l (
$code$;

    IF strpos(v_definition, v_old) = 0 THEN
        RAISE EXCEPTION 'Unexpected lead insert contract';
    END IF;

    EXECUTE replace(
        v_definition, v_old, v_new
    );
END;
$patch$;