CREATE FUNCTION private.migration_resolve_row(
    p_batch_id uuid,
    p_row_id uuid,
    p_expected_revision bigint,
    p_resolution text,
    p_target_id uuid DEFAULT NULL,
    p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_actor uuid;
    v_batch public.migration_batches%ROWTYPE;
    v_row public.migration_rows%ROWTYPE;
    v_status text;
    v_revision bigint;
    v_existing_target uuid;
BEGIN
    v_actor := private.migration_require_owner();

    IF p_resolution IS NULL
       OR p_resolution NOT IN (
           'create', 'link_existing', 'skip'
       )
    THEN
        RAISE EXCEPTION 'Unsupported resolution'
            USING ERRCODE = '22023';
    END IF;

    IF p_reason IS NULL
       OR char_length(btrim(p_reason)) NOT BETWEEN 1 AND 500
    THEN
        RAISE EXCEPTION 'A resolution reason is required'
            USING ERRCODE = '22023';
    END IF;

    IF p_resolution = 'link_existing'
       AND p_target_id IS NULL
    THEN
        RAISE EXCEPTION 'A target record is required';
    END IF;

    IF p_resolution <> 'link_existing'
       AND p_target_id IS NOT NULL
    THEN
        RAISE EXCEPTION 'Unexpected target record';
    END IF;

    SELECT *
    INTO v_batch
    FROM public.migration_batches
    WHERE id = p_batch_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Migration batch not found';
    END IF;

    IF v_batch.status NOT IN ('validated', 'ready') THEN
        RAISE EXCEPTION 'Batch must be validated first';
    END IF;

    IF p_expected_revision IS DISTINCT FROM v_batch.revision
       OR v_batch.validated_revision IS DISTINCT FROM v_batch.revision
    THEN
        RAISE EXCEPTION 'Batch revision has changed'
            USING ERRCODE = '40001';
    END IF;

    SELECT *
    INTO v_row
    FROM public.migration_rows
    WHERE id = p_row_id
      AND batch_id = p_batch_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Migration row not found';
    END IF;

    IF v_row.status NOT IN (
        'valid', 'invalid', 'duplicate', 'skipped'
    ) THEN
        RAISE EXCEPTION 'Row cannot be resolved';
    END IF;

    IF p_resolution = 'skip' THEN
        v_status := 'skipped';

    ELSE
        IF jsonb_array_length(v_row.validation_errors) > 0 THEN
            RAISE EXCEPTION 'Invalid rows must be corrected or skipped';
        END IF;

        SELECT link.target_id
        INTO v_existing_target
        FROM public.migration_entity_links link
        WHERE link.source_system = v_batch.source_system
          AND link.source_workspace = v_batch.source_workspace
          AND link.entity_type = v_batch.entity_type
          AND link.external_id = v_row.external_id
          AND link.revoked_at IS NULL;

        IF p_resolution = 'create' THEN

            IF jsonb_array_length(v_row.duplicate_candidates) > 0
               OR v_existing_target IS NOT NULL
            THEN
                RAISE EXCEPTION 'Duplicate rows cannot create new records';
            END IF;

            IF v_batch.entity_type = 'contacts'
               AND jsonb_array_length(
                   private.migration_find_contact_duplicates(
                       v_row.normalized_data
                   )
               ) > 0
            THEN
                RAISE EXCEPTION 'Contact matches changed; revalidate batch';
            END IF;

            v_status := 'valid';

        ELSIF p_resolution = 'link_existing' THEN

            IF NOT EXISTS (
                SELECT 1
                FROM jsonb_array_elements(
                    v_row.duplicate_candidates
                ) AS candidate(value)
                WHERE candidate.value ->> 'target_id'
                    = p_target_id::text
            ) THEN
                RAISE EXCEPTION 'Target is not a validated duplicate candidate';
            END IF;

            IF v_existing_target IS NOT NULL
               AND v_existing_target <> p_target_id
            THEN
                RAISE EXCEPTION 'External identifier already linked elsewhere';
            END IF;

            IF v_batch.entity_type = 'contacts' THEN

                IF NOT EXISTS (
                    SELECT 1
                    FROM public.crm_contacts c
                    WHERE c.id = p_target_id
                      AND c.archived_at IS NULL
                ) THEN
                    RAISE EXCEPTION 'Contact target is unavailable';
                END IF;

                IF v_existing_target IS NULL
                   AND NOT EXISTS (
                       SELECT 1
                       FROM jsonb_array_elements(
                           private.migration_find_contact_duplicates(
                               v_row.normalized_data
                           )
                       ) AS candidate(value)
                       WHERE candidate.value ->> 'target_id'
                           = p_target_id::text
                   )
                THEN
                    RAISE EXCEPTION 'Duplicate match changed; revalidate batch';
                END IF;

            ELSE
                IF v_existing_target IS DISTINCT FROM p_target_id THEN
                    RAISE EXCEPTION 'Only existing external links may be reused';
                END IF;

                CASE v_batch.entity_type
                    WHEN 'leads' THEN
                        PERFORM 1 FROM public.crm_leads
                        WHERE id = p_target_id;
                    WHEN 'opportunities' THEN
                        PERFORM 1 FROM public.crm_opportunities
                        WHERE id = p_target_id;
                    WHEN 'pipelines' THEN
                        PERFORM 1 FROM public.crm_pipelines
                        WHERE id = p_target_id;
                    WHEN 'tags' THEN
                        PERFORM 1 FROM public.crm_tags
                        WHERE id = p_target_id;
                    WHEN 'custom_fields' THEN
                        PERFORM 1 FROM public.migration_custom_fields
                        WHERE id = p_target_id;
                    ELSE
                        RAISE EXCEPTION 'Unsupported target entity';
                END CASE;

                IF NOT FOUND THEN
                    RAISE EXCEPTION 'Linked target no longer exists';
                END IF;
            END IF;

            v_status := 'valid';
        END IF;
    END IF;

    UPDATE public.migration_rows
    SET resolution = p_resolution,
        status = v_status,
        target_id = p_target_id,
        updated_at = now()
    WHERE id = p_row_id
      AND batch_id = p_batch_id;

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
        batch_id,
        row_id,
        actor_id,
        action,
        details
    )
    VALUES (
        p_batch_id,
        p_row_id,
        v_actor,
        'row_resolved',
        jsonb_build_object(
            'previous_resolution', v_row.resolution,
            'previous_status', v_row.status,
            'previous_target_id', v_row.target_id,
            'resolution', p_resolution,
            'status', v_status,
            'target_id', p_target_id,
            'reason', btrim(p_reason),
            'revision', v_revision
        )
    );

    RETURN jsonb_build_object(
        'row_id', p_row_id,
        'status', v_status,
        'resolution', p_resolution,
        'target_id', p_target_id,
        'revision', v_revision
    );
END;
$function$;

CREATE FUNCTION public.migration_resolve_row(
    p_batch_id uuid,
    p_row_id uuid,
    p_expected_revision bigint,
    p_resolution text,
    p_target_id uuid DEFAULT NULL,
    p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.migration_resolve_row(
        p_batch_id,
        p_row_id,
        p_expected_revision,
        p_resolution,
        p_target_id,
        p_reason
    );
$function$;

REVOKE ALL ON FUNCTION
    private.migration_resolve_row(
        uuid, uuid, bigint, text, uuid, text
    ),
    public.migration_resolve_row(
        uuid, uuid, bigint, text, uuid, text
    )
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    private.migration_resolve_row(
        uuid, uuid, bigint, text, uuid, text
    ),
    public.migration_resolve_row(
        uuid, uuid, bigint, text, uuid, text
    )
TO authenticated;