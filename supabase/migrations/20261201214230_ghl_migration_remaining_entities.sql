CREATE FUNCTION private.migration_execute_remaining_entity(
    p_batch_id uuid,
    p_row_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
    b public.migration_batches%ROWTYPE;
    r public.migration_rows%ROWTYPE;
    d jsonb;
    v_actor uuid;
    v_target uuid;
    v_existing uuid;
    v_contact uuid;
    v_lead uuid;
    v_pipeline uuid;
    v_stage uuid;
    v_snapshot jsonb;
    v_status text;
    v_stage_type text;
BEGIN
    v_actor := private.migration_require_owner();

    IF NOT private.migration_is_execution_context() THEN
        RAISE EXCEPTION 'Protected execution context required';
    END IF;

    SELECT * INTO STRICT b
    FROM public.migration_batches
    WHERE id = p_batch_id
      AND status = 'running';

    SELECT * INTO STRICT r
    FROM public.migration_rows
    WHERE id = p_row_id
      AND batch_id = p_batch_id
    FOR UPDATE;

    IF r.status <> 'valid'
       OR r.resolution NOT IN ('create', 'link_existing')
       OR r.validation_errors <> '[]'::jsonb
    THEN
        RAISE EXCEPTION 'Row is not approved';
    END IF;

    d := r.normalized_data;

    IF jsonb_array_length(
        private.migration_validate_values(b.entity_type, d)
    ) > 0 THEN
        RAISE EXCEPTION 'Execution validation failed';
    END IF;

    v_existing := private.migration_lookup_target(
        b.source_workspace,
        b.entity_type,
        r.external_id
    );

    IF r.resolution = 'create'
       AND v_existing IS NOT NULL
    THEN
        RAISE EXCEPTION 'External identifier already imported';
    END IF;

    IF r.resolution = 'link_existing' THEN
        v_target := r.target_id;

        IF v_target IS NULL THEN
            RAISE EXCEPTION 'Missing approved target';
        END IF;

        IF v_existing IS NOT NULL
           AND v_existing <> v_target
        THEN
            RAISE EXCEPTION 'External link has changed';
        END IF;
    END IF;

    IF d ->> 'contact_external_id' IS NOT NULL THEN

        v_contact := private.migration_lookup_target(
            b.source_workspace,
            'contacts',
            d ->> 'contact_external_id'
        );

        PERFORM 1
        FROM public.crm_contacts
        WHERE id = v_contact
          AND archived_at IS NULL
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Contact relationship unavailable';
        END IF;

    END IF;

    CASE b.entity_type

    WHEN 'opportunities' THEN

        v_pipeline := private.migration_lookup_target(
            b.source_workspace,
            'pipelines',
            d ->> 'pipeline_external_id'
        );

        v_stage := private.migration_lookup_target(
            b.source_workspace,
            'stages',
            d ->> 'stage_external_id'
        );

        PERFORM 1
        FROM public.crm_pipelines
        WHERE id = v_pipeline AND active
        FOR SHARE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Pipeline unavailable';
        END IF;

        SELECT stage_type
        INTO v_stage_type
        FROM public.crm_pipeline_stages
        WHERE id = v_stage
          AND pipeline_id = v_pipeline
          AND active
        FOR SHARE;

        IF NOT FOUND OR v_contact IS NULL THEN
            RAISE EXCEPTION 'Invalid opportunity relationships';
        END IF;

        IF d ->> 'lead_external_id' IS NOT NULL THEN

            v_lead := private.migration_lookup_target(
                b.source_workspace,
                'leads',
                d ->> 'lead_external_id'
            );

            PERFORM 1
            FROM public.crm_leads
            WHERE id = v_lead
              AND contact_id = v_contact
            FOR SHARE;

            IF NOT FOUND THEN
                RAISE EXCEPTION 'Lead/contact mismatch';
            END IF;
        END IF;

        v_status := coalesce(d ->> 'status', 'open');

        IF v_status IS DISTINCT FROM v_stage_type THEN
            RAISE EXCEPTION 'Opportunity status/stage mismatch';
        END IF;

        IF r.resolution = 'link_existing' THEN

            IF v_existing IS DISTINCT FROM v_target
               OR NOT EXISTS (
                   SELECT 1
                   FROM public.crm_opportunities
                   WHERE id = v_target
                     AND contact_id = v_contact
                     AND pipeline_id = v_pipeline
                     AND stage_id = v_stage
                     AND lead_id IS NOT DISTINCT FROM v_lead
               )
            THEN
                RAISE EXCEPTION 'Opportunity link mismatch';
            END IF;

        ELSE

            LOCK TABLE public.crm_opportunities
            IN SHARE ROW EXCLUSIVE MODE;

            IF EXISTS (
                SELECT 1
                FROM public.crm_opportunities
                WHERE (
                    v_lead IS NOT NULL
                    AND lead_id = v_lead
                )
                OR (
                    contact_id = v_contact
                    AND lower(btrim(title)) =
                        lower(btrim(d ->> 'title'))
                )
            ) THEN
                RAISE EXCEPTION 'Possible opportunity duplicate';
            END IF;

            INSERT INTO public.crm_opportunities AS o (
                contact_id,
                lead_id,
                pipeline_id,
                stage_id,
                title,
                estimated_value,
                expected_close_date,
                property_address,
                status,
                lost_reason,
                closed_at,
                notes,
                created_by
            )
            VALUES (
                v_contact,
                v_lead,
                v_pipeline,
                v_stage,
                d ->> 'title',
                (d ->> 'estimated_value')::numeric,
                (d ->> 'expected_close_date')::date,
                d ->> 'property_address',
                v_status,
                CASE WHEN v_status = 'lost'
                    THEN d ->> 'lost_reason'
                END,
                CASE WHEN v_status IN ('won', 'lost')
                    THEN now()
                END,
                d ->> 'notes',
                v_actor
            )
            RETURNING o.id, to_jsonb(o)
            INTO v_target, v_snapshot;

            PERFORM private.migration_record_insert(
                p_batch_id, p_row_id,
                'crm_opportunities', v_target, v_snapshot
            );
        END IF;

    WHEN 'pipelines' THEN

        LOCK TABLE public.crm_pipelines
        IN SHARE ROW EXCLUSIVE MODE;

        IF r.resolution = 'link_existing' THEN

            IF NOT EXISTS (
                SELECT 1
                FROM public.crm_pipelines
                WHERE id = v_target
                  AND slug = d ->> 'slug'
                  AND active
            ) THEN
                RAISE EXCEPTION 'Pipeline target mismatch';
            END IF;

        ELSE

            IF EXISTS (
                SELECT 1
                FROM public.crm_pipelines
                WHERE slug = d ->> 'slug'
            ) THEN
                RAISE EXCEPTION 'Pipeline slug already exists';
            END IF;

            INSERT INTO public.crm_pipelines AS p (
                name,
                slug,
                description,
                pipeline_type
            )
            VALUES (
                d ->> 'name',
                d ->> 'slug',
                d ->> 'description',
                coalesce(d ->> 'pipeline_type', 'other')
            )
            RETURNING p.id, to_jsonb(p)
            INTO v_target, v_snapshot;

            PERFORM private.migration_record_insert(
                p_batch_id, p_row_id,
                'crm_pipelines', v_target, v_snapshot
            );

        END IF;

        IF d ->> 'stage_external_id' IS NOT NULL THEN

            LOCK TABLE public.crm_pipeline_stages
            IN SHARE ROW EXCLUSIVE MODE;

            v_stage := private.migration_lookup_target(
                b.source_workspace,
                'stages',
                d ->> 'stage_external_id'
            );

            IF v_stage IS NOT NULL THEN

                IF NOT EXISTS (
                    SELECT 1
                    FROM public.crm_pipeline_stages
                    WHERE id = v_stage
                      AND pipeline_id = v_target
                      AND slug = d ->> 'stage_slug'
                      AND active
                ) THEN
                    RAISE EXCEPTION 'Stage link mismatch';
                END IF;

            ELSE

                IF r.resolution = 'link_existing' THEN
                    RAISE EXCEPTION
                        'Adding stages to existing pipelines requires separate review';
                END IF;

                IF EXISTS (
                    SELECT 1
                    FROM public.crm_pipeline_stages
                    WHERE pipeline_id = v_target
                      AND (
                          slug = d ->> 'stage_slug'
                          OR sort_order =
                              (d ->> 'stage_order')::integer
                      )
                ) THEN
                    RAISE EXCEPTION 'Stage conflict';
                END IF;

                INSERT INTO public.crm_pipeline_stages AS s (
                    pipeline_id,
                    name,
                    slug,
                    sort_order,
                    probability,
                    stage_type
                )
                VALUES (
                    v_target,
                    d ->> 'stage_name',
                    d ->> 'stage_slug',
                    (d ->> 'stage_order')::integer,
                    (d ->> 'stage_probability')::integer,
                    d ->> 'stage_type'
                )
                RETURNING s.id, to_jsonb(s)
                INTO v_stage, v_snapshot;

                PERFORM private.migration_record_insert(
                    p_batch_id, p_row_id,
                    'crm_pipeline_stages',
                    v_stage, v_snapshot
                );

                INSERT INTO public.migration_entity_links (
                    source_system,
                    source_workspace,
                    entity_type,
                    external_id,
                    target_id,
                    batch_id
                )
                VALUES (
                    b.source_system,
                    b.source_workspace,
                    'stages',
                    d ->> 'stage_external_id',
                    v_stage,
                    p_batch_id
                );

            END IF;
        END IF;

    WHEN 'tags' THEN

        LOCK TABLE public.crm_tags
        IN SHARE ROW EXCLUSIVE MODE;

        IF r.resolution = 'link_existing' THEN

            IF NOT EXISTS (
                SELECT 1
                FROM public.crm_tags
                WHERE id = v_target
                  AND lower(btrim(name)) =
                      lower(btrim(d ->> 'name'))
            ) THEN
                RAISE EXCEPTION 'Tag target mismatch';
            END IF;

        ELSE

            IF EXISTS (
                SELECT 1
                FROM public.crm_tags
                WHERE lower(btrim(name)) =
                      lower(btrim(d ->> 'name'))
            ) THEN
                RAISE EXCEPTION 'Tag name already exists';
            END IF;

            INSERT INTO public.crm_tags AS t (name)
            VALUES (d ->> 'name')
            RETURNING t.id, to_jsonb(t)
            INTO v_target, v_snapshot;

            PERFORM private.migration_record_insert(
                p_batch_id, p_row_id,
                'crm_tags', v_target, v_snapshot
            );

        END IF;

        IF v_contact IS NOT NULL THEN

            v_snapshot := NULL;

            INSERT INTO public.crm_contact_tags AS ct (
                contact_id,
                tag_id
            )
            VALUES (v_contact, v_target)
            ON CONFLICT DO NOTHING
            RETURNING to_jsonb(ct) INTO v_snapshot;

            IF v_snapshot IS NOT NULL THEN
                PERFORM private.migration_record_insert(
                    p_batch_id, p_row_id,
                    'crm_contact_tags',
                    v_contact, v_snapshot
                );
            END IF;

        END IF;

    WHEN 'custom_fields' THEN

        IF v_contact IS NULL THEN
            RAISE EXCEPTION 'Contact required';
        END IF;

        IF r.resolution = 'link_existing' THEN

            IF v_existing IS DISTINCT FROM v_target
               OR NOT EXISTS (
                   SELECT 1
                   FROM public.migration_custom_fields
                   WHERE id = v_target
                     AND contact_id = v_contact
                     AND source_workspace = b.source_workspace
                     AND field_key = d ->> 'field_key'
               )
            THEN
                RAISE EXCEPTION 'Custom field target mismatch';
            END IF;

        ELSE

            INSERT INTO public.migration_custom_fields AS f (
                contact_id,
                batch_id,
                source_workspace,
                field_key,
                field_label,
                field_value
            )
            VALUES (
                v_contact,
                p_batch_id,
                b.source_workspace,
                d ->> 'field_key',
                coalesce(
                    d ->> 'field_label',
                    d ->> 'field_key'
                ),
                coalesce(
                    d -> 'field_value',
                    'null'::jsonb
                )
            )
            RETURNING f.id, to_jsonb(f)
            INTO v_target, v_snapshot;

            PERFORM private.migration_record_insert(
                p_batch_id, p_row_id,
                'migration_custom_fields',
                v_target, v_snapshot
            );

        END IF;

    ELSE
        RAISE EXCEPTION 'Unsupported entity';
    END CASE;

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
            b.source_system,
            b.source_workspace,
            b.entity_type,
            r.external_id,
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
            'resolution', r.resolution,
            'created_link', v_existing IS NULL
        )
    );

    RETURN v_target;
END;
$function$;

-- Extend the existing processor without rewriting
-- previously applied migration files.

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

    v_old := 'RAISE EXCEPTION ''Entity execution not yet implemented'';';

    v_new := 'RETURN private.migration_execute_remaining_entity(p_batch_id, p_row_id);';

    IF strpos(v_definition, v_old) = 0 THEN
        RAISE EXCEPTION 'Unexpected row processor definition';
    END IF;

    EXECUTE replace(v_definition, v_old, v_new);

    SELECT pg_get_functiondef(
        'private.migration_execute_chunk(uuid,bigint)'::regprocedure
    )
    INTO v_definition;

    v_old := 'v_batch.entity_type NOT IN (''contacts'', ''leads'')';

    v_new := 'v_batch.entity_type NOT IN (''contacts'', ''leads'', ''opportunities'', ''pipelines'', ''tags'', ''custom_fields'')';

    IF strpos(v_definition, v_old) = 0 THEN
        RAISE EXCEPTION 'Unexpected chunk processor definition';
    END IF;

    EXECUTE replace(v_definition, v_old, v_new);
END;
$patch$;

REVOKE ALL ON FUNCTION
    private.migration_execute_remaining_entity(uuid, uuid)
FROM PUBLIC, anon, authenticated, service_role;