CREATE FUNCTION private.migration_rollback_batch(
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
    v_settings public.migration_settings%ROWTYPE;
    v_change record;
    v_status text;
    v_pending integer;
    v_conflicts integer;
    v_processed integer := 0;
    v_revoked integer := 0;
BEGIN
    v_actor := private.migration_require_owner();

    IF p_confirmation IS DISTINCT FROM 'ROLLBACK IMPORT' THEN
        RAISE EXCEPTION 'Explicit rollback confirmation required';
    END IF;

    SELECT *
    INTO STRICT v_settings
    FROM public.migration_settings
    WHERE singleton
    FOR SHARE;

    IF NOT v_settings.execution_enabled
       OR v_settings.development_mode
    THEN
        RAISE EXCEPTION 'Migration rollback is disabled'
            USING ERRCODE = '42501';
    END IF;

    PERFORM pg_advisory_xact_lock(
        hashtextextended('ghl_migration_execution', 0)
    );

    SELECT *
    INTO STRICT v_batch
    FROM public.migration_batches
    WHERE id = p_batch_id
    FOR UPDATE;

    IF v_batch.revision IS DISTINCT FROM
        p_expected_revision
    THEN
        RAISE EXCEPTION 'Stale batch revision'
            USING ERRCODE = '40001';
    END IF;

    IF v_batch.status NOT IN (
        'completed',
        'failed',
        'paused',
        'rolling_back'
    ) THEN
        RAISE EXCEPTION 'Batch cannot be rolled back';
    END IF;

    IF v_batch.started_at IS NULL THEN
        RAISE EXCEPTION 'Batch execution never started';
    END IF;

    UPDATE public.migration_batches
    SET status = 'rolling_back',
        updated_at = now()
    WHERE id = p_batch_id;

    IF v_batch.status <> 'rolling_back' THEN

        INSERT INTO public.migration_audit_events (
            batch_id,
            actor_id,
            action,
            details
        )
        VALUES (
            p_batch_id,
            v_actor,
            'rollback_started',
            jsonb_build_object(
                'previous_status', v_batch.status,
                'revision', v_batch.revision
            )
        );

    END IF;

    -- Block deletion of imported targets used by subsequent
    -- migration batches, including reused external links.
    -- All dependent records are processed before parents.

    FOR v_change IN
        SELECT *
        FROM public.migration_changes
        WHERE batch_id = p_batch_id
          AND rollback_status = 'pending'
        ORDER BY
            CASE target_table
                WHEN 'communication_suppressions' THEN 1
                WHEN 'communication_consents' THEN 1
                WHEN 'communication_preferences' THEN 1
                WHEN 'crm_contact_tags' THEN 2
                WHEN 'migration_custom_fields' THEN 3
                WHEN 'crm_opportunities' THEN 4
                WHEN 'crm_leads' THEN 5
                WHEN 'crm_pipeline_stages' THEN 6
                WHEN 'crm_tags' THEN 7
                WHEN 'crm_pipelines' THEN 8
                WHEN 'crm_contacts' THEN 9
                ELSE 10
            END,
            created_at DESC,
            id
        LIMIT v_settings.execution_chunk_size
        FOR UPDATE
    LOOP

        IF v_change.target_table NOT IN (
            'communication_suppressions',
            'communication_consents',
            'communication_preferences',
            'crm_contact_tags'
        )
        AND EXISTS (
            SELECT 1
            FROM public.migration_rows r
            JOIN public.migration_batches b
              ON b.id = r.batch_id
            WHERE r.batch_id <> p_batch_id
              AND r.target_id = v_change.target_id
              AND r.status = 'imported'
              AND b.entity_type = CASE v_change.target_table
                  WHEN 'crm_contacts' THEN 'contacts'
                  WHEN 'crm_leads' THEN 'leads'
                  WHEN 'crm_opportunities' THEN 'opportunities'
                  WHEN 'crm_pipelines' THEN 'pipelines'
                  WHEN 'crm_tags' THEN 'tags'
                  WHEN 'migration_custom_fields' THEN 'custom_fields'
                  ELSE ''
              END
        ) THEN

            UPDATE public.migration_changes
            SET rollback_status = 'conflict',
                rollback_reason = 'Target reused by another batch',
                rolled_back_at = now()
            WHERE id = v_change.id;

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
                    'change_id', v_change.id,
                    'status', 'conflict',
                    'reason', 'Target reused by another batch'
                )
            );

        ELSE

            PERFORM private.migration_rollback_change(
                p_batch_id,
                v_change.id
            );

        END IF;

        v_processed := v_processed + 1;

    END LOOP;

    SELECT
        count(*) FILTER (
            WHERE rollback_status = 'pending'
        ),
        count(*) FILTER (
            WHERE rollback_status = 'conflict'
        )
    INTO v_pending, v_conflicts
    FROM public.migration_changes
    WHERE batch_id = p_batch_id;

    IF v_pending = 0 THEN

        -- Revoke only links created by this batch.
        -- Keep links for conflicted targets and reused records.

        UPDATE public.migration_entity_links AS l
        SET revoked_at = now()
        WHERE l.batch_id = p_batch_id
          AND l.revoked_at IS NULL

          AND NOT EXISTS (
              SELECT 1
              FROM public.migration_changes c
              WHERE c.batch_id = p_batch_id
                AND c.target_id = l.target_id
                AND c.rollback_status = 'conflict'
          )

          AND NOT EXISTS (
              SELECT 1
              FROM public.migration_rows r
              JOIN public.migration_batches b
                ON b.id = r.batch_id
              WHERE r.batch_id <> p_batch_id
                AND b.entity_type = l.entity_type
                AND r.target_id = l.target_id
                AND r.status = 'imported'
          )

          AND NOT EXISTS (
              SELECT 1
              FROM public.migration_rows r
              JOIN public.migration_batches b
                ON b.id = r.batch_id
              WHERE r.batch_id <> p_batch_id
                AND b.source_workspace = l.source_workspace
                AND r.status IN ('imported', 'valid')
                AND (
                    (
                        l.entity_type = 'contacts'
                        AND r.normalized_data ->> 'contact_external_id'
                            = l.external_id
                    )
                    OR (
                        l.entity_type = 'leads'
                        AND r.normalized_data ->> 'lead_external_id'
                            = l.external_id
                    )
                    OR (
                        l.entity_type = 'pipelines'
                        AND r.normalized_data ->> 'pipeline_external_id'
                            = l.external_id
                    )
                    OR (
                        l.entity_type = 'stages'
                        AND r.normalized_data ->> 'stage_external_id'
                            = l.external_id
                    )
                )
          );

        GET DIAGNOSTICS v_revoked = ROW_COUNT;

        UPDATE public.migration_rows r
        SET status = CASE
                WHEN EXISTS (
                    SELECT 1
                    FROM public.migration_changes c
                    WHERE c.batch_id = p_batch_id
                      AND c.row_id = r.id
                      AND c.rollback_status = 'conflict'
                )
                OR EXISTS (
                    SELECT 1
                    FROM public.migration_entity_links l
                    WHERE l.batch_id = p_batch_id
                      AND l.revoked_at IS NULL
                      AND (
                          (
                              l.entity_type = v_batch.entity_type
                              AND l.external_id = r.external_id
                          )
                          OR (
                              l.entity_type = 'stages'
                              AND l.external_id =
                                  r.normalized_data ->> 'stage_external_id'
                          )
                      )
                )
                THEN 'rollback_conflict'
                ELSE 'rolled_back'
            END,
            updated_at = now()
        WHERE r.batch_id = p_batch_id
          AND r.status = 'imported';

        UPDATE public.migration_rows
        SET status = 'skipped',
            resolution = 'skip',
            updated_at = now()
        WHERE batch_id = p_batch_id
          AND status = 'valid';

        SELECT count(*)
        INTO v_conflicts
        FROM public.migration_rows
        WHERE batch_id = p_batch_id
          AND status = 'rollback_conflict';

        v_status := CASE
            WHEN v_conflicts > 0
                THEN 'rollback_conflict'
            ELSE 'rolled_back'
        END;

    ELSE

        v_status := 'rolling_back';

    END IF;

    UPDATE public.migration_batches
    SET status = v_status,
        revision = revision + 1,
        validated_revision = NULL,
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
        'rollback_chunk_finished',
        jsonb_build_object(
            'status', v_status,
            'processed', v_processed,
            'pending', v_pending,
            'conflicts', v_conflicts,
            'links_revoked', v_revoked
        )
    );

    RETURN private.migration_rollback_preview(
        p_batch_id,
        v_batch.revision + 1
    ) || jsonb_build_object(
        'processed', v_processed,
        'links_revoked', v_revoked
    );
END;
$function$;

CREATE FUNCTION public.migration_rollback_batch(
    p_batch_id uuid,
    p_expected_revision bigint,
    p_confirmation text
)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.migration_rollback_batch(
        p_batch_id,
        p_expected_revision,
        p_confirmation
    );
$function$;

REVOKE ALL ON FUNCTION
    private.migration_rollback_batch(uuid,bigint,text),
    public.migration_rollback_batch(uuid,bigint,text)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    private.migration_rollback_batch(uuid,bigint,text),
    public.migration_rollback_batch(uuid,bigint,text)
TO authenticated;