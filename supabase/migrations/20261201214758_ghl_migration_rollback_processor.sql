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
    v_change public.migration_changes%ROWTYPE;
    v_current jsonb;
    v_table text;
    v_entity text;
    v_status text;
    v_reason text;
    v_count integer;
BEGIN
    PERFORM private.migration_require_owner();

    IF NOT EXISTS (
        SELECT 1
        FROM public.migration_batches
        WHERE id = p_batch_id
          AND status = 'rolling_back'
    ) THEN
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

    v_table := v_change.target_table;

    IF v_table IN (
        'communication_consents',
        'communication_preferences',
        'communication_suppressions'
    ) THEN

        v_status := 'preserved';
        v_reason := 'Communication safety history retained';

    ELSIF v_change.operation <> 'insert' THEN

        v_status := 'preserved';
        v_reason := 'Pre-existing record retained';

    ELSIF v_table NOT IN (
        'crm_contacts',
        'crm_leads',
        'crm_opportunities',
        'crm_pipelines',
        'crm_pipeline_stages',
        'crm_tags',
        'crm_contact_tags',
        'migration_custom_fields'
    ) THEN

        v_status := 'conflict';
        v_reason := 'Unsupported rollback target';

    ELSE

        BEGIN
            v_entity := CASE v_table
                WHEN 'crm_contacts' THEN 'contacts'
                WHEN 'crm_leads' THEN 'leads'
                WHEN 'crm_opportunities' THEN 'opportunities'
                WHEN 'crm_pipelines' THEN 'pipelines'
                WHEN 'crm_pipeline_stages' THEN 'stages'
                WHEN 'crm_tags' THEN 'tags'
                WHEN 'migration_custom_fields' THEN 'custom_fields'
                ELSE NULL
            END;

            IF v_entity IS NOT NULL AND EXISTS (
                SELECT 1
                FROM public.migration_entity_links
                WHERE entity_type = v_entity
                  AND target_id = v_change.target_id
                  AND batch_id <> p_batch_id
                  AND revoked_at IS NULL
            ) THEN
                RAISE EXCEPTION 'Referenced by another migration';
            END IF;

            IF v_table = 'crm_contact_tags' THEN

                SELECT to_jsonb(t)
                INTO v_current
                FROM public.crm_contact_tags t
                WHERE t.contact_id =
                    (v_change.after_data ->> 'contact_id')::uuid
                  AND t.tag_id =
                    (v_change.after_data ->> 'tag_id')::uuid
                FOR UPDATE;

            ELSE

                EXECUTE format(
                    'SELECT to_jsonb(t)
                     FROM public.%I t
                     WHERE id = $1
                     FOR UPDATE',
                    v_table
                )
                INTO v_current
                USING v_change.target_id;

            END IF;

            IF v_current IS NULL THEN

                v_status := 'conflict';
                v_reason := 'Destination record no longer exists';

            ELSIF v_current IS DISTINCT FROM
                v_change.after_data
            THEN

                v_status := 'conflict';
                v_reason := 'Destination record changed after import';

            ELSE

                IF v_table = 'crm_contact_tags' THEN

                    DELETE FROM public.crm_contact_tags
                    WHERE contact_id =
                        (v_change.after_data ->> 'contact_id')::uuid
                      AND tag_id =
                        (v_change.after_data ->> 'tag_id')::uuid;

                ELSE

                    EXECUTE format(
                        'DELETE FROM public.%I WHERE id = $1',
                        v_table
                    )
                    USING v_change.target_id;

                END IF;

                GET DIAGNOSTICS v_count = ROW_COUNT;

                IF v_count <> 1 THEN
                    RAISE EXCEPTION 'Unexpected deletion count';
                END IF;

                v_status := 'reverted';
                v_reason := 'Unchanged imported record removed';

            END IF;

        EXCEPTION
            WHEN foreign_key_violation THEN
                v_status := 'conflict';
                v_reason := 'Destination has dependent records';
            WHEN OTHERS THEN
                v_status := 'conflict';
                v_reason := 'Protected rollback rejected: ' || SQLSTATE;
        END;

    END IF;

    UPDATE public.migration_changes
    SET rollback_status = v_status,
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
        auth.uid(),
        'rollback_change_processed',
        jsonb_build_object(
            'change_id', p_change_id,
            'target_table', v_table,
            'status', v_status,
            'reason', v_reason
        )
    );

    RETURN v_status;
END;
$function$;

CREATE FUNCTION private.migration_rollback_preview(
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
BEGIN
    PERFORM private.migration_require_owner();

    SELECT *
    INTO STRICT v_batch
    FROM public.migration_batches
    WHERE id = p_batch_id
    FOR SHARE;

    IF v_batch.revision IS DISTINCT FROM
        p_expected_revision
    THEN
        RAISE EXCEPTION 'Stale batch revision'
            USING ERRCODE = '40001';
    END IF;

    SELECT jsonb_build_object(
        'total_changes', count(*),
        'candidate_removals', count(*) FILTER (
            WHERE operation = 'insert'
              AND rollback_status = 'pending'
              AND target_table NOT IN (
                  'communication_consents',
                  'communication_preferences',
                  'communication_suppressions'
              )
        ),
        'protected_changes', count(*) FILTER (
            WHERE operation <> 'insert'
               OR target_table IN (
                   'communication_consents',
                   'communication_preferences',
                   'communication_suppressions'
               )
        ),
        'reverted', count(*) FILTER (
            WHERE rollback_status = 'reverted'
        ),
        'preserved', count(*) FILTER (
            WHERE rollback_status = 'preserved'
        ),
        'conflicts', count(*) FILTER (
            WHERE rollback_status = 'conflict'
        ),
        'pending', count(*) FILTER (
            WHERE rollback_status = 'pending'
        )
    )
    INTO v_summary
    FROM public.migration_changes
    WHERE batch_id = p_batch_id;

    RETURN v_summary || jsonb_build_object(
        'batch_id', p_batch_id,
        'revision', v_batch.revision,
        'status', v_batch.status,
        'rollback_eligible',
            v_batch.status IN (
                'completed',
                'failed',
                'paused',
                'rolling_back'
            ),
        'communication_safety_preserved', true,
        'destination_revalidation_required', true
    );
END;
$function$;

CREATE FUNCTION public.migration_rollback_preview(
    p_batch_id uuid,
    p_expected_revision bigint
)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.migration_rollback_preview(
        p_batch_id,
        p_expected_revision
    );
$function$;

REVOKE ALL ON FUNCTION
    private.migration_rollback_change(uuid,uuid),
    private.migration_rollback_preview(uuid,bigint),
    public.migration_rollback_preview(uuid,bigint)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    private.migration_rollback_preview(uuid,bigint),
    public.migration_rollback_preview(uuid,bigint)
TO authenticated;