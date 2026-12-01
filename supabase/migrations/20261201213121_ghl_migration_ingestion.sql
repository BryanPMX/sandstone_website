CREATE FUNCTION private.migration_create_batch(
    p_workspace text,
    p_entity_type text,
    p_file_name text,
    p_file_hash text,
    p_headers jsonb,
    p_rows jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_actor uuid;
    v_batch uuid;
    v_existing uuid;
    v_limit integer;
    v_count integer;
BEGIN
    v_actor := private.migration_require_owner();

    SELECT maximum_batch_rows
    INTO STRICT v_limit
    FROM public.migration_settings
    WHERE singleton;

    IF p_workspace IS NULL
       OR char_length(btrim(p_workspace)) NOT BETWEEN 1 AND 200
       OR p_entity_type IS NULL
       OR p_entity_type NOT IN (
           'contacts', 'leads', 'opportunities',
           'pipelines', 'tags', 'custom_fields'
       )
       OR p_file_name IS NULL
       OR char_length(p_file_name) NOT BETWEEN 1 AND 255
       OR p_file_hash IS NULL
       OR p_file_hash !~ '^[a-f0-9]{64}$'
    THEN
        RAISE EXCEPTION 'Invalid migration metadata'
            USING ERRCODE = '22023';
    END IF;

    IF jsonb_typeof(p_headers) IS DISTINCT FROM 'array'
       OR jsonb_typeof(p_rows) IS DISTINCT FROM 'array'
    THEN
        RAISE EXCEPTION 'Invalid migration payload'
            USING ERRCODE = '22023';
    END IF;

    IF octet_length(p_rows::text) > 10485760
       OR jsonb_array_length(p_headers) NOT BETWEEN 1 AND 200
    THEN
        RAISE EXCEPTION 'Migration payload exceeds limits'
            USING ERRCODE = '22023';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM jsonb_array_elements(p_headers) h(value)
        WHERE jsonb_typeof(h.value) <> 'string'
           OR char_length(btrim(h.value #>> '{}'))
              NOT BETWEEN 1 AND 255
    ) THEN
        RAISE EXCEPTION 'Invalid CSV headers'
            USING ERRCODE = '22023';
    END IF;

    IF (
        SELECT count(DISTINCT lower(btrim(value)))
        FROM jsonb_array_elements_text(p_headers)
    ) <> jsonb_array_length(p_headers)
    THEN
        RAISE EXCEPTION 'Duplicate CSV headers'
            USING ERRCODE = '22023';
    END IF;

    v_count := jsonb_array_length(p_rows);

    IF v_count NOT BETWEEN 1 AND v_limit THEN
        RAISE EXCEPTION 'Invalid migration row count'
            USING ERRCODE = '22023';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM jsonb_array_elements(p_rows) r(value)
        WHERE jsonb_typeof(r.value) <> 'object'
           OR octet_length(r.value::text) > 131072
    ) THEN
        RAISE EXCEPTION 'Invalid migration row'
            USING ERRCODE = '22023';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM jsonb_array_elements(p_rows) r(value)
        CROSS JOIN LATERAL jsonb_each(r.value) f(key, value)
        WHERE NOT (p_headers ? f.key)
           OR jsonb_typeof(f.value) <> 'string'
    ) OR EXISTS (
        SELECT 1
        FROM jsonb_array_elements(p_rows) r(value)
        CROSS JOIN jsonb_array_elements_text(p_headers) h(key)
        WHERE NOT (r.value ? h.key)
    ) THEN
        RAISE EXCEPTION 'CSV row does not match headers'
            USING ERRCODE = '22023';
    END IF;

    PERFORM pg_advisory_xact_lock(
        hashtextextended(
            btrim(p_workspace) || ':' ||
            p_entity_type || ':' || p_file_hash,
            0
        )
    );

    SELECT id
    INTO v_existing
    FROM public.migration_batches
    WHERE source_workspace = btrim(p_workspace)
      AND entity_type = p_entity_type
      AND file_hash = p_file_hash
      AND status NOT IN ('cancelled', 'rolled_back')
    ORDER BY created_at DESC
    LIMIT 1;

    IF v_existing IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1
            FROM public.migration_batches
            WHERE id = v_existing
              AND headers = p_headers
              AND total_rows = v_count
        ) OR EXISTS (
            SELECT 1
            FROM jsonb_array_elements(p_rows)
                 WITH ORDINALITY r(value, ordinal)
            LEFT JOIN public.migration_rows mr
                ON mr.batch_id = v_existing
               AND mr.row_number = r.ordinal
            WHERE mr.raw_data IS DISTINCT FROM r.value
        ) THEN
            RAISE EXCEPTION 'Upload hash conflicts with existing data'
                USING ERRCODE = '22023';
        END IF;

        RETURN v_existing;
    END IF;

    INSERT INTO public.migration_batches (
        source_workspace,
        entity_type,
        file_name,
        file_hash,
        headers,
        total_rows,
        created_by
    )
    VALUES (
        btrim(p_workspace),
        p_entity_type,
        p_file_name,
        p_file_hash,
        p_headers,
        v_count,
        v_actor
    )
    RETURNING id INTO v_batch;

    INSERT INTO public.migration_rows (
        batch_id,
        row_number,
        raw_data
    )
    SELECT
        v_batch,
        ordinal::integer,
        value
    FROM jsonb_array_elements(p_rows)
         WITH ORDINALITY AS r(value, ordinal);

    INSERT INTO public.migration_audit_events (
        batch_id,
        actor_id,
        action,
        details
    )
    VALUES (
        v_batch,
        v_actor,
        'batch_created',
        jsonb_build_object(
            'entity_type', p_entity_type,
            'row_count', v_count
        )
    );

    RETURN v_batch;
END;
$function$;

CREATE FUNCTION public.migration_create_batch(
    p_workspace text,
    p_entity_type text,
    p_file_name text,
    p_file_hash text,
    p_headers jsonb,
    p_rows jsonb
)
RETURNS uuid
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.migration_create_batch(
        p_workspace,
        p_entity_type,
        p_file_name,
        p_file_hash,
        p_headers,
        p_rows
    );
$function$;

REVOKE ALL ON FUNCTION private.migration_create_batch(
    text, text, text, text, jsonb, jsonb
) FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.migration_create_batch(
    text, text, text, text, jsonb, jsonb
) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION private.migration_create_batch(
    text, text, text, text, jsonb, jsonb
) TO authenticated;

GRANT EXECUTE ON FUNCTION public.migration_create_batch(
    text, text, text, text, jsonb, jsonb
) TO authenticated;

CREATE FUNCTION private.migration_cancel_batch(
    p_batch_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_actor uuid;
    v_status text;
BEGIN
    v_actor := private.migration_require_owner();

    SELECT status
    INTO v_status
    FROM public.migration_batches
    WHERE id = p_batch_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Migration batch not found';
    END IF;

    IF v_status = 'cancelled' THEN
        RETURN;
    END IF;

    IF v_status NOT IN (
        'draft', 'mapped', 'validated', 'ready'
    ) THEN
        RAISE EXCEPTION 'Batch cannot be cancelled in its current state';
    END IF;

    UPDATE public.migration_batches
    SET status = 'cancelled',
        updated_at = now()
    WHERE id = p_batch_id;

    INSERT INTO public.migration_audit_events (
        batch_id, actor_id, action
    )
    VALUES (
        p_batch_id, v_actor, 'batch_cancelled'
    );
END;
$function$;

CREATE FUNCTION public.migration_cancel_batch(
    p_batch_id uuid
)
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.migration_cancel_batch(p_batch_id);
$function$;

REVOKE ALL ON FUNCTION private.migration_cancel_batch(uuid)
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.migration_cancel_batch(uuid)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION private.migration_cancel_batch(uuid)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.migration_cancel_batch(uuid)
TO authenticated;