BEGIN;

CREATE FUNCTION private.migration_pipeline_stage_collection(
    p_data jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $function$
DECLARE
    v_stages jsonb;
    v_stage jsonb;
    v_field text;
    v_errors jsonb;
BEGIN
    IF p_data ->> 'stages_json' IS NULL THEN
        IF p_data ->> 'stage_external_id' IS NULL THEN
            RETURN '[]'::jsonb;
        END IF;

        RETURN jsonb_build_array(
            jsonb_build_object(
                'stage_external_id', p_data ->> 'stage_external_id',
                'stage_name', p_data ->> 'stage_name',
                'stage_slug', p_data ->> 'stage_slug',
                'stage_order', p_data ->> 'stage_order',
                'stage_probability', p_data ->> 'stage_probability',
                'stage_type', p_data ->> 'stage_type'
            )
        );
    END IF;

    FOREACH v_field IN ARRAY ARRAY[
        'stage_external_id',
        'stage_name',
        'stage_slug',
        'stage_order',
        'stage_probability',
        'stage_type'
    ]
    LOOP
        IF p_data ->> v_field IS NOT NULL THEN
            RAISE EXCEPTION
                'Do not combine single-stage and multi-stage mappings';
        END IF;
    END LOOP;

    IF octet_length(p_data ->> 'stages_json') > 65536 THEN
        RAISE EXCEPTION 'Stage collection exceeds size limit';
    END IF;

    v_stages := (p_data ->> 'stages_json')::jsonb;

    IF jsonb_typeof(v_stages) IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION 'Stage collection must be a JSON array';
    END IF;

    IF jsonb_array_length(v_stages) NOT BETWEEN 1 AND 100 THEN
        RAISE EXCEPTION 'Stage collection requires 1 to 100 stages';
    END IF;

    FOR v_stage IN
        SELECT value FROM jsonb_array_elements(v_stages)
    LOOP
        IF jsonb_typeof(v_stage) IS DISTINCT FROM 'object' THEN
            RAISE EXCEPTION 'Invalid stage object';
        END IF;

        IF EXISTS (
            SELECT 1
            FROM jsonb_object_keys(v_stage) AS k(field)
            WHERE field NOT IN (
                'stage_external_id',
                'stage_name',
                'stage_slug',
                'stage_order',
                'stage_probability',
                'stage_type'
            )
        ) THEN
            RAISE EXCEPTION 'Unsupported stage field';
        END IF;

        FOREACH v_field IN ARRAY ARRAY[
            'stage_external_id',
            'stage_name',
            'stage_slug',
            'stage_order',
            'stage_probability',
            'stage_type'
        ]
        LOOP
            IF nullif(btrim(v_stage ->> v_field), '') IS NULL
               OR jsonb_typeof(v_stage -> v_field)
                    NOT IN ('string', 'number')
            THEN
                RAISE EXCEPTION 'Required stage field invalid: %',
                    v_field;
            END IF;
        END LOOP;

        IF char_length(v_stage ->> 'stage_external_id') > 255
           OR btrim(v_stage ->> 'stage_external_id')
                <> v_stage ->> 'stage_external_id'
        THEN
            RAISE EXCEPTION 'Invalid stage external identifier';
        END IF;

        v_errors := private.migration_validate_constraints(
            'pipelines',
            (p_data - 'stages_json') || v_stage
        );

        IF jsonb_array_length(v_errors) > 0 THEN
            RAISE EXCEPTION 'Stage validation failed: %', v_errors;
        END IF;
    END LOOP;

    IF EXISTS (
        SELECT 1
        FROM jsonb_array_elements(v_stages) AS s(value)
        GROUP BY value ->> 'stage_external_id'
        HAVING count(*) > 1
    ) OR EXISTS (
        SELECT 1
        FROM jsonb_array_elements(v_stages) AS s(value)
        GROUP BY value ->> 'stage_slug'
        HAVING count(*) > 1
    ) OR EXISTS (
        SELECT 1
        FROM jsonb_array_elements(v_stages) AS s(value)
        GROUP BY (value ->> 'stage_order')::integer
        HAVING count(*) > 1
    ) THEN
        RAISE EXCEPTION
            'Duplicate stage identifier, slug or order';
    END IF;

    RETURN v_stages;
END;
$function$;

REVOKE ALL ON FUNCTION
    private.migration_pipeline_stage_collection(jsonb)
FROM PUBLIC, anon, authenticated, service_role;


DO $patch$
DECLARE
    v_definition text;
    v_original text;
    v_start integer;
    v_end integer;
    v_stage_block text;
BEGIN
    -- Allow explicit collection mapping.

    v_definition := pg_get_functiondef(
        'private.migration_allowed_fields(text)'::regprocedure
    );

    v_original := v_definition;

    v_definition := replace(
        v_definition,
        '''stage_probability'', ''stage_type''',
        '''stage_probability'', ''stage_type'', ''stages_json'''
    );

    IF v_definition = v_original THEN
        RAISE EXCEPTION 'Mapping anchor missing';
    END IF;

    EXECUTE v_definition;

    -- Validate collections using existing stage constraints.

    v_definition := pg_get_functiondef(
        'private.migration_validate_values(text,jsonb)'::regprocedure
    );

    v_original := v_definition;

    v_definition := replace(
        v_definition,
        'RETURN v_errors || private.migration_validate_constraints(p_entity, p_data);',
        $validation$
        IF p_entity = 'pipelines'
           AND p_data ->> 'stages_json' IS NOT NULL
        THEN
            BEGIN
                PERFORM private.migration_pipeline_stage_collection(
                    p_data
                );
            EXCEPTION WHEN OTHERS THEN
                v_errors := v_errors || jsonb_build_array(
                    'Invalid multi-stage pipeline collection'
                );
            END;
        END IF;

        RETURN v_errors || private.migration_validate_constraints(p_entity, p_data);
$validation$
    );

    IF v_definition = v_original THEN
        RAISE EXCEPTION 'Validation anchor missing';
    END IF;

    EXECUTE v_definition;

    -- Preserve the existing execution function.
    -- Extend only its pipeline stage block.

    v_definition := pg_get_functiondef(
        'private.migration_execute_remaining_entity(uuid,uuid)'
        ::regprocedure
    );

    v_original := v_definition;

    v_definition := replace(
        v_definition,
        'v_stage_type text;',
        'v_stage_type text; v_stage_data jsonb;'
    );

    IF v_definition = v_original THEN
        RAISE EXCEPTION 'Execution declaration anchor missing';
    END IF;

    v_start := strpos(
        v_definition,
        '        IF d ->> ''stage_external_id'' IS NOT NULL THEN'
    );

    v_end := strpos(
        v_definition,
        '    WHEN ''tags'' THEN'
    );

    IF v_start = 0 OR v_end <= v_start THEN
        RAISE EXCEPTION 'Stage execution block missing';
    END IF;

    v_stage_block := substring(
        v_definition
        FROM v_start
        FOR v_end - v_start
    );

    v_stage_block := replace(
        v_stage_block,
        '        IF d ->> ''stage_external_id'' IS NOT NULL THEN',
        $loop$
        IF d ->> 'stages_json' IS NOT NULL
           AND r.resolution = 'link_existing'
        THEN
            RAISE EXCEPTION
                'Multi-stage changes to existing pipelines require separate review';
        END IF;

        FOR v_stage_data IN
            SELECT value
            FROM jsonb_array_elements(
                private.migration_pipeline_stage_collection(d)
            )
        LOOP
$loop$
    );

    v_stage_block := replace(
        v_stage_block,
        'd ->> ''stage_',
        'v_stage_data ->> ''stage_'
    );

    v_stage_block := regexp_replace(
        v_stage_block,
        'END IF;[[:space:]]*$',
        E'END LOOP;\n\n'
    );

    IF strpos(v_stage_block, 'END LOOP;') = 0 THEN
        RAISE EXCEPTION 'Stage loop conversion failed';
    END IF;

    v_definition :=
        substring(v_definition FROM 1 FOR v_start - 1)
        || v_stage_block
        || substring(v_definition FROM v_end);

    EXECUTE v_definition;

    -- Protect collection stage references in rollback checks.

    v_definition := pg_get_functiondef(
        'private.migration_rollback_dependency_reason_base(uuid,uuid)'
        ::regprocedure
    );

    v_original := v_definition;

    v_definition := replace(
        v_definition,
        $old$
                  AND r.normalized_data ->> 'stage_external_id'
                      = l.external_id
$old$,
        $new$
                  AND (
                      r.normalized_data ->> 'stage_external_id'
                          = l.external_id
                      OR (
                          b.entity_type = 'pipelines'
                          AND r.normalized_data ->> 'stages_json'
                              IS NOT NULL
                          AND EXISTS (
                              SELECT 1
                              FROM jsonb_array_elements(
                                  private.migration_pipeline_stage_collection(
                                      r.normalized_data
                                  )
                              ) AS stage(value)
                              WHERE value ->> 'stage_external_id'
                                  = l.external_id
                          )
                      )
                  )
$new$
    );

    IF v_definition = v_original THEN
        RAISE EXCEPTION 'Rollback dependency anchor missing';
    END IF;

    EXECUTE v_definition;

    -- Extend rollback link retention and row conflict reporting.

    v_definition := pg_get_functiondef(
        'private.migration_rollback_batch(uuid,bigint,text)'
        ::regprocedure
    );

    v_original := v_definition;

    v_definition := replace(
        v_definition,
        $old$
                        AND r.normalized_data ->> 'stage_external_id'
                            = l.external_id
$old$,
        $new$
                        AND (
                            r.normalized_data ->> 'stage_external_id'
                                = l.external_id
                            OR (
                                b.entity_type = 'pipelines'
                                AND r.normalized_data ->> 'stages_json'
                                    IS NOT NULL
                                AND EXISTS (
                                    SELECT 1
                                    FROM jsonb_array_elements(
                                        private.migration_pipeline_stage_collection(
                                            r.normalized_data
                                        )
                                    ) AS stage(value)
                                    WHERE value ->> 'stage_external_id'
                                        = l.external_id
                                )
                            )
                        )
$new$
    );

    IF v_definition = v_original THEN
        RAISE EXCEPTION 'Rollback link protection anchor missing';
    END IF;

    v_original := v_definition;

    v_definition := replace(
        v_definition,
        $old$
                              AND l.external_id =
                                  r.normalized_data ->> 'stage_external_id'
$old$,
        $new$
                              AND (
                                  l.external_id =
                                      r.normalized_data ->> 'stage_external_id'
                                  OR (
                                      v_batch.entity_type = 'pipelines'
                                      AND r.normalized_data ->> 'stages_json'
                                          IS NOT NULL
                                      AND EXISTS (
                                          SELECT 1
                                          FROM jsonb_array_elements(
                                              private.migration_pipeline_stage_collection(
                                                  r.normalized_data
                                              )
                                          ) AS stage(value)
                                          WHERE value ->> 'stage_external_id'
                                              = l.external_id
                                      )
                                  )
                              )
$new$
    );

    IF v_definition = v_original THEN
        RAISE EXCEPTION 'Rollback conflict reporting anchor missing';
    END IF;

    EXECUTE v_definition;
END;
$patch$;

COMMIT;