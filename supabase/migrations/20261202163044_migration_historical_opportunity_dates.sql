DO $patch$
DECLARE
    v_definition text;
    v_original text;
BEGIN
    v_definition := pg_get_functiondef(
        'private.migration_allowed_fields(text)'::regprocedure
    );

    v_original := v_definition;

    v_definition := replace(
        v_definition,
        '''expected_close_date''',
        '''expected_close_date'', ''closed_at'''
    );

    IF v_definition = v_original THEN
        RAISE EXCEPTION 'Historical mapping anchor not found';
    END IF;

    EXECUTE v_definition;

    v_definition := pg_get_functiondef(
        'private.migration_validate_values(text,jsonb)'::regprocedure
    );

    v_original := v_definition;

    v_definition := replace(
        v_definition,
        'RETURN v_errors || private.migration_validate_constraints(p_entity, p_data);',
        $validation$
        IF p_entity = 'opportunities' THEN
            IF coalesce(p_data ->> 'status', 'open')
                IN ('won', 'lost')
            THEN
                BEGIN
                    IF p_data ->> 'closed_at' IS NULL
                       OR (p_data ->> 'closed_at') !~
                          '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,6})?(Z|[+-][0-9]{2}:[0-9]{2})$'
                       OR NOT isfinite(
                           (p_data ->> 'closed_at')::timestamptz
                       )
                    THEN
                        RAISE EXCEPTION 'Invalid closing timestamp';
                    END IF;
                EXCEPTION WHEN OTHERS THEN
                    v_errors := v_errors || jsonb_build_array(
                        'Closed opportunity requires a valid historical closing timestamp with timezone'
                    );
                END;
            ELSIF p_data ->> 'closed_at' IS NOT NULL THEN
                v_errors := v_errors || jsonb_build_array(
                    'Open opportunity cannot have a closing timestamp'
                );
            END IF;
        END IF;

        RETURN v_errors || private.migration_validate_constraints(p_entity, p_data);
$validation$
    );

    IF v_definition = v_original THEN
        RAISE EXCEPTION 'Historical validation anchor not found';
    END IF;

    EXECUTE v_definition;

    v_definition := pg_get_functiondef(
        'private.migration_execute_remaining_entity(uuid,uuid)'::regprocedure
    );

    v_original := v_definition;

    v_definition := replace(
        v_definition,
        $old$
                CASE WHEN v_status IN ('won', 'lost')
                    THEN now()
                END,
$old$,
        $new$
                CASE WHEN v_status IN ('won', 'lost')
                    THEN (d ->> 'closed_at')::timestamptz
                END,
$new$
    );

    IF v_definition = v_original THEN
        RAISE EXCEPTION 'Historical execution anchor not found';
    END IF;

    EXECUTE v_definition;
END;
$patch$;