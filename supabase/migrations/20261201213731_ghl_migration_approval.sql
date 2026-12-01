CREATE FUNCTION private.migration_build_preview(
    p_batch_id uuid
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT jsonb_build_object(
        'total', count(*),
        'create', count(*) FILTER (
            WHERE status = 'valid'
              AND resolution = 'create'
              AND target_id IS NULL
              AND validation_errors = '[]'::jsonb
        ),
        'link_existing', count(*) FILTER (
            WHERE status = 'valid'
              AND resolution = 'link_existing'
              AND target_id IS NOT NULL
              AND validation_errors = '[]'::jsonb
        ),
        'skip', count(*) FILTER (
            WHERE status = 'skipped'
              AND resolution = 'skip'
              AND target_id IS NULL
        ),
        'invalid', count(*) FILTER (
            WHERE status = 'invalid'
        ),
        'duplicate', count(*) FILTER (
            WHERE status = 'duplicate'
        ),
        'blocked', count(*) FILTER (
            WHERE NOT (
                (
                    status = 'valid'
                    AND validation_errors = '[]'::jsonb
                    AND (
                        (
                            resolution = 'create'
                            AND target_id IS NULL
                        )
                        OR (
                            resolution = 'link_existing'
                            AND target_id IS NOT NULL
                        )
                    )
                )
                OR (
                    status = 'skipped'
                    AND resolution = 'skip'
                    AND target_id IS NULL
                )
            )
        ),
        'warnings', count(*) FILTER (
            WHERE jsonb_array_length(
                validation_warnings
            ) > 0
        )
    )
    FROM public.migration_rows
    WHERE batch_id = p_batch_id;
$function$;

CREATE FUNCTION private.migration_preview(
    p_batch_id uuid,
    p_expected_revision bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_batch public.migration_batches%ROWTYPE;
    v_summary jsonb;
    v_enabled boolean;
    v_development boolean;
    v_eligible boolean;
BEGIN
    PERFORM private.migration_require_owner();

    SELECT *
    INTO v_batch
    FROM public.migration_batches
    WHERE id = p_batch_id
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Migration batch not found';
    END IF;

    IF v_batch.status NOT IN ('validated', 'ready')
       OR v_batch.validated_revision
           IS DISTINCT FROM v_batch.revision
    THEN
        RAISE EXCEPTION 'Batch requires validation';
    END IF;

    IF p_expected_revision IS DISTINCT FROM v_batch.revision
    THEN
        RAISE EXCEPTION 'Batch revision has changed'
            USING ERRCODE = '40001';
    END IF;

    v_summary := private.migration_build_preview(
        p_batch_id
    );

    SELECT execution_enabled, development_mode
    INTO STRICT v_enabled, v_development
    FROM public.migration_settings
    WHERE singleton;

    v_eligible :=
        (v_summary ->> 'blocked')::bigint = 0
        AND (v_summary ->> 'total')::bigint
            = v_batch.total_rows
        AND (
            (v_summary ->> 'create')::bigint
            + (v_summary ->> 'link_existing')::bigint
        ) > 0;

    RETURN v_summary || jsonb_build_object(
        'batch_id', v_batch.id,
        'entity_type', v_batch.entity_type,
        'revision', v_batch.revision,
        'status', v_batch.status,
        'approval_eligible', v_eligible,
        'execution_enabled', v_enabled,
        'development_mode', v_development,
        'marketing_consent_granted', false,
        'existing_records_overwritten', false,
        'execution_revalidation_required', true
    );
END;
$function$;

CREATE FUNCTION private.migration_approve_batch(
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
    v_actor uuid;
    v_batch public.migration_batches%ROWTYPE;
    v_preview jsonb;
    v_revision bigint;
BEGIN
    v_actor := private.migration_require_owner();

    IF p_confirmation IS DISTINCT FROM
        'APPROVE IMPORT'
    THEN
        RAISE EXCEPTION 'Explicit approval is required'
            USING ERRCODE = '22023';
    END IF;

    SELECT *
    INTO v_batch
    FROM public.migration_batches
    WHERE id = p_batch_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Migration batch not found';
    END IF;

    IF v_batch.status <> 'validated' THEN
        RAISE EXCEPTION 'Batch must be validated';
    END IF;

    IF p_expected_revision IS DISTINCT FROM v_batch.revision
       OR v_batch.validated_revision
           IS DISTINCT FROM v_batch.revision
    THEN
        RAISE EXCEPTION 'Batch revision has changed'
            USING ERRCODE = '40001';
    END IF;

    v_preview := private.migration_preview(
        p_batch_id,
        p_expected_revision
    );

    IF (v_preview ->> 'approval_eligible')::boolean
       IS DISTINCT FROM true
    THEN
        RAISE EXCEPTION 'Batch contains unresolved or invalid rows';
    END IF;

    UPDATE public.migration_batches
    SET status = 'ready',
        revision = revision + 1,
        validated_revision = revision + 1,
        approved_by = v_actor,
        approved_at = now(),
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
        'batch_approved',
        jsonb_build_object(
            'revision', v_revision,
            'preview', v_preview,
            'execution_started', false
        )
    );

    RETURN jsonb_build_object(
        'batch_id', p_batch_id,
        'status', 'ready',
        'revision', v_revision,
        'execution_started', false
    );
END;
$function$;

CREATE FUNCTION private.migration_revoke_approval(
    p_batch_id uuid,
    p_expected_revision bigint
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_actor uuid;
    v_batch public.migration_batches%ROWTYPE;
    v_revision bigint;
BEGIN
    v_actor := private.migration_require_owner();

    SELECT *
    INTO v_batch
    FROM public.migration_batches
    WHERE id = p_batch_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Migration batch not found';
    END IF;

    IF v_batch.status <> 'ready' THEN
        RAISE EXCEPTION 'Batch is not awaiting execution';
    END IF;

    IF p_expected_revision IS DISTINCT FROM v_batch.revision
    THEN
        RAISE EXCEPTION 'Batch revision has changed'
            USING ERRCODE = '40001';
    END IF;

    UPDATE public.migration_batches
    SET status = 'validated',
        revision = revision + 1,
        validated_revision = revision + 1,
        approved_by = NULL,
        approved_at = NULL,
        updated_at = now()
    WHERE id = p_batch_id
    RETURNING revision INTO v_revision;

    INSERT INTO public.migration_audit_events (
        batch_id, actor_id, action, details
    )
    VALUES (
        p_batch_id,
        v_actor,
        'approval_revoked',
        jsonb_build_object(
            'revision', v_revision
        )
    );

    RETURN v_revision;
END;
$function$;

CREATE FUNCTION public.migration_preview(
    p_batch_id uuid,
    p_expected_revision bigint
)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.migration_preview(
        p_batch_id,
        p_expected_revision
    );
$function$;

CREATE FUNCTION public.migration_approve_batch(
    p_batch_id uuid,
    p_expected_revision bigint,
    p_confirmation text
)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.migration_approve_batch(
        p_batch_id,
        p_expected_revision,
        p_confirmation
    );
$function$;

CREATE FUNCTION public.migration_revoke_approval(
    p_batch_id uuid,
    p_expected_revision bigint
)
RETURNS bigint
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.migration_revoke_approval(
        p_batch_id,
        p_expected_revision
    );
$function$;

REVOKE ALL ON FUNCTION
    private.migration_build_preview(uuid),
    private.migration_preview(uuid, bigint),
    public.migration_preview(uuid, bigint),
    private.migration_approve_batch(uuid, bigint, text),
    public.migration_approve_batch(uuid, bigint, text),
    private.migration_revoke_approval(uuid, bigint),
    public.migration_revoke_approval(uuid, bigint)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    private.migration_preview(uuid, bigint),
    public.migration_preview(uuid, bigint),
    private.migration_approve_batch(uuid, bigint, text),
    public.migration_approve_batch(uuid, bigint, text),
    private.migration_revoke_approval(uuid, bigint),
    public.migration_revoke_approval(uuid, bigint)
TO authenticated;