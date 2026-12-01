CREATE FUNCTION private.migration_lookup_target(
    p_workspace text,
    p_entity text,
    p_external_id text
)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT target_id
    FROM public.migration_entity_links
    WHERE source_system = 'gohighlevel'
      AND source_workspace = p_workspace
      AND entity_type = p_entity
      AND external_id = p_external_id
      AND revoked_at IS NULL;
$function$;

CREATE FUNCTION private.migration_record_insert(
    p_batch_id uuid,
    p_row_id uuid,
    p_table text,
    p_target_id uuid,
    p_snapshot jsonb
)
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    INSERT INTO public.migration_changes (
        batch_id,
        row_id,
        target_table,
        target_id,
        operation,
        after_data
    )
    VALUES (
        p_batch_id,
        p_row_id,
        p_table,
        p_target_id,
        'insert',
        p_snapshot
    );
$function$;

CREATE FUNCTION private.migration_execute_row(
    p_batch_id uuid,
    p_row_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
    v_batch public.migration_batches%ROWTYPE;
    v_row public.migration_rows%ROWTYPE;
    v_data jsonb;
    v_actor uuid;
    v_target uuid;
    v_existing uuid;
    v_contact uuid;
    v_snapshot jsonb;
    v_candidates jsonb;
    v_channel text;
    v_destination text;
    v_suppression uuid;
BEGIN
    v_actor := private.migration_require_owner();

    IF NOT private.migration_is_execution_context() THEN
        RAISE EXCEPTION 'Protected execution context required';
    END IF;

    SELECT *
    INTO STRICT v_batch
    FROM public.migration_batches
    WHERE id = p_batch_id
      AND status = 'running';

    SELECT *
    INTO STRICT v_row
    FROM public.migration_rows
    WHERE id = p_row_id
      AND batch_id = p_batch_id
    FOR UPDATE;

    IF v_row.status <> 'valid'
       OR v_row.resolution NOT IN ('create', 'link_existing')
       OR jsonb_array_length(v_row.validation_errors) > 0
    THEN
        RAISE EXCEPTION 'Row is not approved for execution';
    END IF;

    v_data := v_row.normalized_data;

    IF jsonb_array_length(
        private.migration_validate_values(
            v_batch.entity_type, v_data
        )
    ) > 0 THEN
        RAISE EXCEPTION 'Row failed execution validation';
    END IF;

    v_existing := private.migration_lookup_target(
        v_batch.source_workspace,
        v_batch.entity_type,
        v_row.external_id
    );

    IF v_row.resolution = 'create'
       AND v_existing IS NOT NULL
    THEN
        RAISE EXCEPTION 'External identifier already imported';
    END IF;

    IF v_batch.entity_type = 'contacts' THEN

        LOCK TABLE public.crm_contacts
        IN SHARE ROW EXCLUSIVE MODE;

        v_candidates :=
            private.migration_find_contact_duplicates(v_data);

        IF v_row.resolution = 'link_existing' THEN

            v_target := v_row.target_id;

            IF v_existing IS NOT NULL
               AND v_existing <> v_target
            THEN
                RAISE EXCEPTION 'Existing link has changed';
            END IF;

            IF NOT EXISTS (
                SELECT 1
                FROM public.crm_contacts
                WHERE id = v_target
                  AND archived_at IS NULL
            ) THEN
                RAISE EXCEPTION 'Contact target unavailable';
            END IF;

            IF v_existing IS NULL
               AND NOT EXISTS (
                   SELECT 1
                   FROM jsonb_array_elements(v_candidates) c(value)
                   WHERE c.value ->> 'target_id'
                         = v_target::text
               )
            THEN
                RAISE EXCEPTION 'Duplicate match has changed';
            END IF;

        ELSE

            IF jsonb_array_length(v_candidates) > 0 THEN
                RAISE EXCEPTION 'Contact duplicate detected';
            END IF;

            INSERT INTO public.crm_contacts AS c (
                first_name,
                last_name,
                email,
                phone,
                company,
                contact_type,
                source,
                notes,
                created_by
            )
            VALUES (
                coalesce(v_data ->> 'first_name', ''),
                coalesce(v_data ->> 'last_name', ''),
                v_data ->> 'email',
                v_data ->> 'phone',
                v_data ->> 'company',
                coalesce(v_data ->> 'contact_type', 'prospect'),
                coalesce(v_data ->> 'source', 'gohighlevel'),
                v_data ->> 'notes',
                v_actor
            )
            RETURNING c.id, to_jsonb(c)
            INTO v_target, v_snapshot;

            PERFORM private.migration_record_insert(
                p_batch_id, p_row_id,
                'crm_contacts', v_target, v_snapshot
            );

        END IF;

        -- Preserve restrictive communication flags.
        -- Never create consent grants from an import.

        FOREACH v_channel IN ARRAY ARRAY['email', 'sms']
        LOOP
            IF coalesce(v_data ->> 'dnd', '') IN (
                'true', 'yes', '1'
            )
            OR coalesce(
                v_data ->> (v_channel || '_opt_out'), ''
            ) IN ('true', 'yes', '1')
            THEN
                v_destination := CASE v_channel
                    WHEN 'email' THEN v_data ->> 'email'
                    ELSE v_data ->> 'phone'
                END;

                IF v_destination IS NULL THEN
                    RAISE EXCEPTION
                        'Opt-out requires a valid destination';
                END IF;

                v_suppression := NULL;

                INSERT INTO public.communication_suppressions AS s (
                    channel,
                    destination,
                    scope,
                    reason,
                    source
                )
                VALUES (
                    v_channel,
                    v_destination,
                    'all',
                    'opt_out',
                    'gohighlevel_migration'
                )
                ON CONFLICT DO NOTHING
                RETURNING s.id, to_jsonb(s)
                INTO v_suppression, v_snapshot;

                IF v_suppression IS NOT NULL THEN
                    PERFORM private.migration_record_insert(
                        p_batch_id, p_row_id,
                        'communication_suppressions',
                        v_suppression,
                        v_snapshot
                    );
                END IF;
            END IF;
        END LOOP;

    ELSIF v_batch.entity_type = 'leads' THEN

        v_contact := private.migration_lookup_target(
            v_batch.source_workspace,
            'contacts',
            v_data ->> 'contact_external_id'
        );

        IF v_contact IS NULL OR NOT EXISTS (
            SELECT 1
            FROM public.crm_contacts
            WHERE id = v_contact
              AND archived_at IS NULL
        ) THEN
            RAISE EXCEPTION 'Contact relationship unavailable';
        END IF;

        IF v_row.resolution = 'link_existing' THEN

            v_target := v_row.target_id;

            IF v_existing IS DISTINCT FROM v_target
               OR NOT EXISTS (
                   SELECT 1
                   FROM public.crm_leads
                   WHERE id = v_target
                     AND contact_id = v_contact
               )
            THEN
                RAISE EXCEPTION 'Lead relationship has changed';
            END IF;

        ELSE

            INSERT INTO public.crm_leads AS l (
                contact_id,
                title,
                source,
                interest,
                status,
                priority,
                estimated_budget,
                notes,
                created_by
            )
            VALUES (
                v_contact,
                v_data ->> 'title',
                coalesce(v_data ->> 'source', 'gohighlevel'),
                coalesce(v_data ->> 'interest', 'unknown'),
                coalesce(v_data ->> 'status', 'new'),
                coalesce(v_data ->> 'priority', 'normal'),
                (v_data ->> 'estimated_budget')::numeric,
                v_data ->> 'notes',
                v_actor
            )
            RETURNING l.id, to_jsonb(l)
            INTO v_target, v_snapshot;

            PERFORM private.migration_record_insert(
                p_batch_id, p_row_id,
                'crm_leads', v_target, v_snapshot
            );

        END IF;

    ELSE
        RAISE EXCEPTION 'Entity execution not yet implemented';
    END IF;

    IF v_existing IS NULL THEN
        INSERT INTO public.migration_entity_links (
            source_system,
            source_workspace,
            entity_type,
            external_id,
            target_id,
            batch_id
        )
        VALUES (
            v_batch.source_system,
            v_batch.source_workspace,
            v_batch.entity_type,
            v_row.external_id,
            v_target,
            p_batch_id
        );
    END IF;

    UPDATE public.migration_rows
    SET status = 'imported',
        target_id = v_target,
        processed_at = now(),
        updated_at = now()
    WHERE id = p_row_id;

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
        'row_imported',
        jsonb_build_object(
            'target_id', v_target,
            'resolution', v_row.resolution,
            'created_link', v_existing IS NULL
        )
    );

    RETURN v_target;
END;
$function$;

CREATE FUNCTION private.migration_execute_chunk(
    p_batch_id uuid,
    p_expected_revision bigint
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
    v_row public.migration_rows%ROWTYPE;
    v_summary jsonb;
    v_status text;
    v_error_code text;
BEGIN
    v_actor := private.migration_require_owner();

    SELECT *
    INTO STRICT v_settings
    FROM public.migration_settings
    WHERE singleton
    FOR SHARE;

    IF NOT v_settings.execution_enabled
       OR v_settings.development_mode
    THEN
        RAISE EXCEPTION 'Migration execution is disabled'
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

    IF v_batch.entity_type NOT IN ('contacts', 'leads') THEN
        RAISE EXCEPTION 'Entity execution not yet available';
    END IF;

    IF v_batch.status NOT IN ('ready', 'running', 'paused') THEN
        RAISE EXCEPTION 'Batch is not ready for execution';
    END IF;

    IF v_batch.revision IS DISTINCT FROM p_expected_revision
       OR v_batch.validated_revision IS DISTINCT FROM v_batch.revision
       OR v_batch.approved_by IS NULL
       OR v_batch.approved_at IS NULL
    THEN
        RAISE EXCEPTION 'Current batch approval required';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.migration_rows
        WHERE batch_id = p_batch_id
          AND (
              status IN ('pending', 'invalid', 'duplicate')
              OR resolution = 'unresolved'
          )
    ) THEN
        RAISE EXCEPTION 'Batch contains unresolved rows';
    END IF;

    UPDATE public.migration_batches
    SET status = 'running',
        started_at = coalesce(started_at, now()),
        updated_at = now()
    WHERE id = p_batch_id;

    INSERT INTO private.migration_execution_context (
        backend_pid,
        transaction_id,
        batch_id,
        actor_id
    )
    VALUES (
        pg_backend_pid(),
        txid_current(),
        p_batch_id,
        v_actor
    );

    FOR v_row IN
        SELECT *
        FROM public.migration_rows
        WHERE batch_id = p_batch_id
          AND status = 'valid'
        ORDER BY row_number
        LIMIT v_settings.execution_chunk_size
        FOR UPDATE
    LOOP
        BEGIN
            PERFORM private.migration_execute_row(
                p_batch_id,
                v_row.id
            );

        EXCEPTION WHEN OTHERS THEN
            GET STACKED DIAGNOSTICS
                v_error_code = RETURNED_SQLSTATE;

            UPDATE public.migration_rows
            SET status = 'failed',
                validation_errors = jsonb_build_array(
                    'Execution rejected: ' || v_error_code
                ),
                processed_at = now(),
                updated_at = now()
            WHERE id = v_row.id;

            INSERT INTO public.migration_audit_events (
                batch_id,
                row_id,
                actor_id,
                action,
                details
            )
            VALUES (
                p_batch_id,
                v_row.id,
                v_actor,
                'row_execution_failed',
                jsonb_build_object(
                    'sqlstate', v_error_code
                )
            );

            EXIT;
        END;
    END LOOP;

    DELETE FROM private.migration_execution_context
    WHERE backend_pid = pg_backend_pid()
      AND transaction_id = txid_current();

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
        )
    )
    INTO v_summary
    FROM public.migration_rows
    WHERE batch_id = p_batch_id;

    v_status := CASE
        WHEN (v_summary ->> 'failed')::integer > 0
            THEN 'failed'
        WHEN (v_summary ->> 'remaining')::integer = 0
            THEN 'completed'
        ELSE 'paused'
    END;

    UPDATE public.migration_batches
    SET status = v_status,
        completed_at = CASE
            WHEN v_status = 'completed' THEN now()
            ELSE NULL
        END,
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
        'execution_chunk_finished',
        v_summary || jsonb_build_object('status', v_status)
    );

    RETURN v_summary || jsonb_build_object(
        'status', v_status
    );
END;
$function$;

CREATE FUNCTION public.migration_execute_chunk(
    p_batch_id uuid,
    p_expected_revision bigint
)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.migration_execute_chunk(
        p_batch_id,
        p_expected_revision
    );
$function$;

REVOKE ALL ON FUNCTION
    private.migration_lookup_target(text, text, text),
    private.migration_record_insert(uuid, uuid, text, uuid, jsonb),
    private.migration_execute_row(uuid, uuid),
    private.migration_execute_chunk(uuid, bigint),
    public.migration_execute_chunk(uuid, bigint)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    private.migration_execute_chunk(uuid, bigint),
    public.migration_execute_chunk(uuid, bigint)
TO authenticated;