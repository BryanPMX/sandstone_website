CREATE FUNCTION private.migration_validate_constraints(
    p_entity text,
    p_data jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
    e jsonb := '[]'::jsonb;
    f record;
    v text;
    v_probability integer;
BEGIN
    FOR f IN
        SELECT *
        FROM (
            VALUES
                ('first_name', 100),
                ('last_name', 100),
                ('company', 200),
                ('source', 100),
                ('title', 200),
                ('notes', 20000),
                ('description', 5000),
                ('property_address', 500),
                ('lost_reason', 5000),
                ('field_key', 255),
                ('field_label', 255),
                ('stage_name', 120),
                ('slug', 100),
                ('stage_slug', 100)
        ) AS limits(field_name, maximum_length)
    LOOP
        IF char_length(p_data ->> f.field_name)
            > f.maximum_length
        THEN
            e := e || jsonb_build_array(
                'Field exceeds maximum length: '
                || f.field_name
            );
        END IF;
    END LOOP;

    IF p_entity = 'contacts' THEN
        IF coalesce(
            p_data ->> 'contact_type', 'prospect'
        ) NOT IN (
            'prospect', 'buyer', 'seller',
            'buyer_seller', 'past_client', 'other'
        ) THEN
            e := e || jsonb_build_array(
                'Unsupported contact type'
            );
        END IF;
    END IF;

    IF p_entity = 'leads' THEN
        IF coalesce(
            p_data ->> 'priority', 'normal'
        ) NOT IN ('low', 'normal', 'high', 'urgent')
        THEN
            e := e || jsonb_build_array(
                'Unsupported lead priority'
            );
        END IF;

        IF coalesce(
            p_data ->> 'interest', 'unknown'
        ) NOT IN (
            'buying', 'selling', 'both',
            'investing', 'unknown'
        ) THEN
            e := e || jsonb_build_array(
                'Unsupported lead interest'
            );
        END IF;
    END IF;

    IF p_entity = 'opportunities' THEN
        IF coalesce(
            p_data ->> 'status', 'open'
        ) <> 'lost'
           AND p_data ->> 'lost_reason' IS NOT NULL
        THEN
            e := e || jsonb_build_array(
                'Lost reason requires lost status'
            );
        END IF;
    END IF;

    IF p_entity = 'pipelines' THEN

        IF char_length(p_data ->> 'name') > 120 THEN
            e := e || jsonb_build_array(
                'Pipeline name exceeds maximum length'
            );
        END IF;

        IF coalesce(p_data ->> 'slug', '')
            !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
        THEN
            e := e || jsonb_build_array(
                'Invalid pipeline slug'
            );
        END IF;

        IF coalesce(
            p_data ->> 'pipeline_type', 'other'
        ) NOT IN ('buyer', 'seller', 'other')
        THEN
            e := e || jsonb_build_array(
                'Unsupported pipeline type'
            );
        END IF;

        IF p_data ->> 'stage_external_id' IS NOT NULL THEN

            FOREACH v IN ARRAY ARRAY[
                'stage_name',
                'stage_slug',
                'stage_order',
                'stage_probability',
                'stage_type'
            ]
            LOOP
                IF nullif(
                    btrim(p_data ->> v), ''
                ) IS NULL THEN
                    e := e || jsonb_build_array(
                        'Required stage field missing: ' || v
                    );
                END IF;
            END LOOP;

            IF coalesce(p_data ->> 'stage_slug', '')
                !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
            THEN
                e := e || jsonb_build_array(
                    'Invalid stage slug'
                );
            END IF;

            IF coalesce(p_data ->> 'stage_order', '')
                !~ '^[0-9]{1,9}$'
            THEN
                e := e || jsonb_build_array(
                    'Invalid stage order'
                );
            END IF;

            IF coalesce(p_data ->> 'stage_type', '')
                NOT IN ('open', 'won', 'lost')
            THEN
                e := e || jsonb_build_array(
                    'Unsupported stage type'
                );
            END IF;

            IF coalesce(
                p_data ->> 'stage_probability', ''
            ) !~ '^[0-9]{1,3}$'
            THEN
                e := e || jsonb_build_array(
                    'Invalid stage probability'
                );
            ELSE
                v_probability :=
                    (p_data ->> 'stage_probability')::integer;

                IF v_probability > 100
                   OR (
                       p_data ->> 'stage_type' = 'won'
                       AND v_probability <> 100
                   )
                   OR (
                       p_data ->> 'stage_type' = 'lost'
                       AND v_probability <> 0
                   )
                   OR (
                       p_data ->> 'stage_type' = 'open'
                       AND v_probability = 100
                   )
                THEN
                    e := e || jsonb_build_array(
                        'Stage probability conflicts with stage type'
                    );
                END IF;
            END IF;

        ELSE

            FOREACH v IN ARRAY ARRAY[
                'stage_name',
                'stage_slug',
                'stage_order',
                'stage_probability',
                'stage_type'
            ]
            LOOP
                IF p_data ->> v IS NOT NULL THEN
                    e := e || jsonb_build_array(
                        'Stage identifier required for: ' || v
                    );
                END IF;
            END LOOP;

        END IF;
    END IF;

    IF p_entity = 'tags'
       AND char_length(p_data ->> 'name') > 255
    THEN
        e := e || jsonb_build_array(
            'Tag name exceeds migration limit'
        );
    END IF;

    IF p_entity = 'custom_fields'
       AND octet_length(
           (p_data -> 'field_value')::text
       ) > 65536
    THEN
        e := e || jsonb_build_array(
            'Custom field value exceeds maximum size'
        );
    END IF;

    RETURN e;
END;
$function$;

CREATE FUNCTION private.migration_validate_relationships(
    p_workspace text,
    p_entity text,
    p_data jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
    e jsonb := '[]'::jsonb;
    c uuid;
    l uuid;
    p uuid;
    s uuid;
BEGIN
    IF p_data ->> 'contact_external_id' IS NOT NULL THEN

        c := private.migration_lookup_target(
            p_workspace,
            'contacts',
            p_data ->> 'contact_external_id'
        );

        IF NOT EXISTS (
            SELECT 1
            FROM public.crm_contacts
            WHERE id = c
              AND archived_at IS NULL
        ) THEN
            e := e || jsonb_build_array(
                'Contact relationship unavailable'
            );
        END IF;

    END IF;

    IF p_entity = 'opportunities' THEN

        p := private.migration_lookup_target(
            p_workspace,
            'pipelines',
            p_data ->> 'pipeline_external_id'
        );

        s := private.migration_lookup_target(
            p_workspace,
            'stages',
            p_data ->> 'stage_external_id'
        );

        IF NOT EXISTS (
            SELECT 1
            FROM public.crm_pipelines
            WHERE id = p AND active
        ) THEN
            e := e || jsonb_build_array(
                'Pipeline unavailable'
            );
        END IF;

        IF NOT EXISTS (
            SELECT 1
            FROM public.crm_pipeline_stages
            WHERE id = s
              AND pipeline_id = p
              AND active
              AND stage_type = coalesce(
                  p_data ->> 'status', 'open'
              )
        ) THEN
            e := e || jsonb_build_array(
                'Stage, pipeline or status mismatch'
            );
        END IF;

        IF p_data ->> 'lead_external_id' IS NOT NULL THEN

            l := private.migration_lookup_target(
                p_workspace,
                'leads',
                p_data ->> 'lead_external_id'
            );

            IF NOT EXISTS (
                SELECT 1
                FROM public.crm_leads
                WHERE id = l AND contact_id = c
            ) THEN
                e := e || jsonb_build_array(
                    'Lead/contact relationship mismatch'
                );
            END IF;

        END IF;
    END IF;

    RETURN e;
END;
$function$;

DO $patch$
DECLARE
    d text;
    old_code text;
    new_code text;
BEGIN
    SELECT pg_get_functiondef(
        'private.migration_validate_values(text,jsonb)'::regprocedure
    ) INTO d;

    old_code := 'RETURN v_errors;';

    new_code := 'RETURN v_errors || private.migration_validate_constraints(p_entity, p_data);';

    IF strpos(d, old_code) = 0 THEN
        RAISE EXCEPTION 'Unexpected value validator contract';
    END IF;

    EXECUTE replace(d, old_code, new_code);

    SELECT pg_get_functiondef(
        'private.migration_validate_batch(uuid,bigint)'::regprocedure
    ) INTO d;

    old_code := 'v_warnings := ''[]''::jsonb;';

    new_code := $code$
        v_errors := v_errors ||
            private.migration_validate_relationships(
                v_batch.source_workspace,
                v_batch.entity_type,
                v_row.normalized_data
            );

        v_warnings := '[]'::jsonb;
$code$;

    IF strpos(d, old_code) = 0 THEN
        RAISE EXCEPTION 'Unexpected batch validator contract';
    END IF;

    EXECUTE replace(d, old_code, new_code);
END;
$patch$;

REVOKE ALL ON FUNCTION
    private.migration_validate_constraints(text,jsonb),
    private.migration_validate_relationships(text,text,jsonb)
FROM PUBLIC, anon, authenticated, service_role;