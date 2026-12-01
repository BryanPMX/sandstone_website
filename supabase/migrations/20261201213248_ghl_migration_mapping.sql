CREATE FUNCTION private.migration_allowed_fields(
    p_entity text
)
RETURNS text[]
LANGUAGE sql
IMMUTABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT CASE p_entity
        WHEN 'contacts' THEN ARRAY[
            'external_id', 'first_name', 'last_name',
            'email', 'phone', 'company', 'contact_type',
            'source', 'notes', 'legacy_status',
            'legacy_tags', 'legacy_owner',
            'email_opt_out', 'sms_opt_out', 'dnd'
        ]
        WHEN 'leads' THEN ARRAY[
            'external_id', 'contact_external_id',
            'title', 'source', 'interest',
            'status', 'priority', 'estimated_budget',
            'notes'
        ]
        WHEN 'opportunities' THEN ARRAY[
            'external_id', 'contact_external_id',
            'lead_external_id', 'pipeline_external_id',
            'stage_external_id', 'title',
            'estimated_value', 'expected_close_date',
            'property_address', 'status',
            'lost_reason', 'notes'
        ]
        WHEN 'pipelines' THEN ARRAY[
            'external_id', 'name', 'slug',
            'description', 'pipeline_type',
            'stage_external_id', 'stage_name',
            'stage_slug', 'stage_order',
            'stage_probability', 'stage_type'
        ]
        WHEN 'tags' THEN ARRAY[
            'external_id', 'name',
            'contact_external_id'
        ]
        WHEN 'custom_fields' THEN ARRAY[
            'external_id', 'contact_external_id',
            'field_key', 'field_label', 'field_value'
        ]
        ELSE ARRAY[]::text[]
    END;
$function$;

CREATE FUNCTION private.migration_normalize_email(
    p_value text
)
RETURNS text
LANGUAGE sql
IMMUTABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT nullif(lower(btrim(p_value)), '');
$function$;

CREATE FUNCTION private.migration_normalize_phone(
    p_value text
)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
    v_value text;
    v_digits text;
BEGIN
    v_value := btrim(p_value);

    IF v_value IS NULL OR v_value = '' THEN
        RETURN NULL;
    END IF;

    IF v_value !~ '^[+]?[0-9 ().-]+$' THEN
        RETURN v_value;
    END IF;

    v_digits := regexp_replace(
        v_value, '[^0-9]', '', 'g'
    );

    IF left(v_value, 1) = '+' THEN
        RETURN '+' || v_digits;
    END IF;

    IF length(v_digits) = 10 THEN
        RETURN '+1' || v_digits;
    END IF;

    IF length(v_digits) = 11
       AND left(v_digits, 1) = '1'
    THEN
        RETURN '+' || v_digits;
    END IF;

    RETURN v_value;
END;
$function$;

CREATE FUNCTION private.migration_normalize_row(
    p_raw jsonb,
    p_mapping jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
    v_field record;
    v_value text;
    v_result jsonb := '{}'::jsonb;
BEGIN
    FOR v_field IN
        SELECT key, value
        FROM jsonb_each_text(p_mapping)
    LOOP
        v_value := nullif(
            btrim(p_raw ->> v_field.value),
            ''
        );

        IF v_field.key = 'email' THEN
            v_value :=
                private.migration_normalize_email(v_value);

        ELSIF v_field.key = 'phone' THEN
            v_value :=
                private.migration_normalize_phone(v_value);

        ELSIF v_field.key IN (
            'status', 'priority', 'contact_type',
            'pipeline_type', 'stage_type',
            'email_opt_out', 'sms_opt_out', 'dnd'
        ) THEN
            v_value := lower(v_value);
        END IF;

        v_result := v_result || jsonb_build_object(
            v_field.key, v_value
        );
    END LOOP;

    RETURN v_result;
END;
$function$;

CREATE FUNCTION private.migration_save_mapping(
    p_batch_id uuid,
    p_expected_revision bigint,
    p_mapping jsonb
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

    IF v_batch.status NOT IN (
        'draft', 'mapped', 'validated', 'ready'
    ) THEN
        RAISE EXCEPTION 'Batch mapping is locked';
    END IF;

    IF p_expected_revision IS DISTINCT FROM v_batch.revision THEN
        RAISE EXCEPTION 'Batch revision has changed'
            USING ERRCODE = '40001';
    END IF;

    IF jsonb_typeof(p_mapping) IS DISTINCT FROM 'object'
       OR p_mapping = '{}'::jsonb
       OR octet_length(p_mapping::text) > 65536
    THEN
        RAISE EXCEPTION 'Invalid field mapping'
            USING ERRCODE = '22023';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM jsonb_each(p_mapping) m(key, value)
        WHERE NOT (
            m.key = ANY(
                private.migration_allowed_fields(
                    v_batch.entity_type
                )
            )
        )
        OR jsonb_typeof(m.value) <> 'string'
        OR NOT (v_batch.headers ? (m.value #>> '{}'))
    ) THEN
        RAISE EXCEPTION 'Unsupported field or CSV column'
            USING ERRCODE = '22023';
    END IF;

    IF (
        SELECT count(DISTINCT value)
        FROM jsonb_each_text(p_mapping)
    ) <> (
        SELECT count(*)
        FROM jsonb_each_text(p_mapping)
    ) THEN
        RAISE EXCEPTION 'CSV column mapped more than once'
            USING ERRCODE = '22023';
    END IF;

    UPDATE public.migration_batches
    SET field_mapping = p_mapping,
        revision = revision + 1,
        status = 'mapped',
        validated_revision = NULL,
        validated_at = NULL,
        approved_by = NULL,
        approved_at = NULL,
        updated_at = now()
    WHERE id = p_batch_id
    RETURNING revision INTO v_revision;

    UPDATE public.migration_rows
    SET normalized_data =
            private.migration_normalize_row(
                raw_data, p_mapping
            ),
        status = 'pending',
        resolution = 'unresolved',
        validation_errors = '[]'::jsonb,
        validation_warnings = '[]'::jsonb,
        duplicate_candidates = '[]'::jsonb,
        target_id = NULL,
        processed_at = NULL,
        updated_at = now()
    WHERE batch_id = p_batch_id;

    UPDATE public.migration_rows
    SET external_id = CASE
        WHEN char_length(
            normalized_data ->> 'external_id'
        ) <= 255
        THEN normalized_data ->> 'external_id'
        ELSE NULL
    END
    WHERE batch_id = p_batch_id;

    INSERT INTO public.migration_audit_events (
        batch_id, actor_id, action, details
    )
    VALUES (
        p_batch_id,
        v_actor,
        'mapping_saved',
        jsonb_build_object(
            'revision', v_revision,
            'mapping', p_mapping
        )
    );

    RETURN v_revision;
END;
$function$;

CREATE FUNCTION public.migration_save_mapping(
    p_batch_id uuid,
    p_expected_revision bigint,
    p_mapping jsonb
)
RETURNS bigint
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.migration_save_mapping(
        p_batch_id,
        p_expected_revision,
        p_mapping
    );
$function$;

REVOKE ALL ON FUNCTION private.migration_allowed_fields(text)
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION private.migration_normalize_email(text)
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION private.migration_normalize_phone(text)
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION private.migration_normalize_row(jsonb, jsonb)
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION private.migration_save_mapping(uuid, bigint, jsonb)
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.migration_save_mapping(uuid, bigint, jsonb)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION private.migration_save_mapping(uuid, bigint, jsonb)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.migration_save_mapping(uuid, bigint, jsonb)
TO authenticated;