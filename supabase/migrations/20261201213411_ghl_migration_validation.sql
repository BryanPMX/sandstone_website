CREATE FUNCTION private.migration_required_fields(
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
            'external_id'
        ]
        WHEN 'leads' THEN ARRAY[
            'external_id',
            'contact_external_id',
            'title'
        ]
        WHEN 'opportunities' THEN ARRAY[
            'external_id',
            'contact_external_id',
            'pipeline_external_id',
            'stage_external_id',
            'title'
        ]
        WHEN 'pipelines' THEN ARRAY[
            'external_id',
            'name',
            'slug'
        ]
        WHEN 'tags' THEN ARRAY[
            'external_id',
            'name'
        ]
        WHEN 'custom_fields' THEN ARRAY[
            'external_id',
            'contact_external_id',
            'field_key'
        ]
        ELSE ARRAY[]::text[]
    END;
$function$;

CREATE FUNCTION private.migration_validate_values(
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
    v_errors jsonb := '[]'::jsonb;
    v_field text;
    v_value text;
BEGIN
    FOREACH v_field IN ARRAY
        private.migration_required_fields(p_entity)
    LOOP
        IF nullif(
            btrim(p_data ->> v_field), ''
        ) IS NULL THEN
            v_errors := v_errors || jsonb_build_array(
                'Required field missing: ' || v_field
            );
        END IF;
    END LOOP;

    FOR v_field, v_value IN
        SELECT key, value
        FROM jsonb_each_text(p_data)
    LOOP
        IF v_value IS NULL THEN
            CONTINUE;
        END IF;

        IF (
            v_field = 'external_id'
            OR right(v_field, 12) = '_external_id'
        ) AND char_length(v_value) > 255 THEN
            v_errors := v_errors || jsonb_build_array(
                'External identifier too long: ' || v_field
            );
        END IF;

        IF v_field = 'email'
           AND (
               char_length(v_value) > 254
               OR v_value !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
           )
        THEN
            v_errors := v_errors || jsonb_build_array(
                'Invalid email address'
            );
        END IF;

        IF v_field = 'phone'
           AND v_value !~ '^[+][1-9][0-9]{7,14}$'
        THEN
            v_errors := v_errors || jsonb_build_array(
                'Invalid international phone format'
            );
        END IF;

        IF v_field IN (
            'email_opt_out', 'sms_opt_out', 'dnd'
        ) AND v_value NOT IN (
            'true', 'false', 'yes', 'no', '1', '0'
        ) THEN
            v_errors := v_errors || jsonb_build_array(
                'Unrecognized opt-out value: ' || v_field
            );
        END IF;

        IF v_field IN (
            'estimated_budget', 'estimated_value'
        ) AND v_value !~ '^[0-9]{1,12}(\.[0-9]{1,2})?$'
        THEN
            v_errors := v_errors || jsonb_build_array(
                'Invalid monetary amount: ' || v_field
            );
        END IF;

        IF v_field = 'expected_close_date' THEN
            BEGIN
                IF v_value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
                   OR NOT isfinite(v_value::date)
                THEN
                    RAISE EXCEPTION 'Invalid date';
                END IF;
            EXCEPTION WHEN OTHERS THEN
                v_errors := v_errors || jsonb_build_array(
                    'Invalid expected close date'
                );
            END;
        END IF;
    END LOOP;

    IF p_entity = 'contacts'
       AND coalesce(
           p_data ->> 'first_name',
           p_data ->> 'last_name',
           p_data ->> 'company',
           p_data ->> 'email',
           p_data ->> 'phone'
       ) IS NULL
    THEN
        v_errors := v_errors || jsonb_build_array(
            'Contact has no identifying information'
        );
    END IF;

    IF p_entity = 'leads'
       AND p_data ->> 'status' IS NOT NULL
       AND p_data ->> 'status' NOT IN (
           'new', 'contacted', 'qualified',
           'unqualified', 'converted', 'lost'
       )
    THEN
        v_errors := v_errors || jsonb_build_array(
            'Unsupported lead status'
        );
    END IF;

    IF p_entity = 'opportunities'
       AND p_data ->> 'status' IS NOT NULL
       AND p_data ->> 'status' NOT IN (
           'open', 'won', 'lost'
       )
    THEN
        v_errors := v_errors || jsonb_build_array(
            'Unsupported opportunity status'
        );
    END IF;

    IF p_entity = 'opportunities'
       AND p_data ->> 'status' = 'lost'
       AND p_data ->> 'lost_reason' IS NULL
    THEN
        v_errors := v_errors || jsonb_build_array(
            'Lost opportunity requires a reason'
        );
    END IF;

    RETURN v_errors;
END;
$function$;

CREATE FUNCTION private.migration_find_contact_duplicates(
    p_data jsonb
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT coalesce(
        jsonb_agg(
            jsonb_build_object(
                'target_id', candidate.id,
                'email_match', candidate.email_match,
                'phone_match', candidate.phone_match,
                'archived', candidate.archived
            )
        ),
        '[]'::jsonb
    )
    FROM (
        SELECT
            c.id,
            coalesce(
                private.migration_normalize_email(c.email)
                    = p_data ->> 'email',
                false
            ) AS email_match,
            coalesce(
                private.migration_normalize_phone(c.phone)
                    = p_data ->> 'phone',
                false
            ) AS phone_match,
            c.archived_at IS NOT NULL AS archived
        FROM public.crm_contacts c
        WHERE (
            p_data ->> 'email' IS NOT NULL
            AND private.migration_normalize_email(c.email)
                = p_data ->> 'email'
        ) OR (
            p_data ->> 'phone' IS NOT NULL
            AND private.migration_normalize_phone(c.phone)
                = p_data ->> 'phone'
        )
        ORDER BY c.id
        LIMIT 51
    ) candidate;
$function$;

CREATE FUNCTION private.migration_validate_batch(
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
    v_row public.migration_rows%ROWTYPE;
    v_errors jsonb;
    v_warnings jsonb;
    v_candidates jsonb;
    v_status text;
    v_resolution text;
    v_summary jsonb;
    v_reference record;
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
        'mapped', 'validated', 'ready'
    ) THEN
        RAISE EXCEPTION 'Batch is not available for validation';
    END IF;

    IF p_expected_revision IS DISTINCT FROM v_batch.revision THEN
        RAISE EXCEPTION 'Batch revision has changed'
            USING ERRCODE = '40001';
    END IF;

    UPDATE public.migration_batches
    SET status = 'validating',
        approved_by = NULL,
        approved_at = NULL,
        validated_revision = NULL,
        validated_at = NULL,
        updated_at = now()
    WHERE id = p_batch_id;

    FOR v_row IN
        SELECT *
        FROM public.migration_rows
        WHERE batch_id = p_batch_id
        ORDER BY row_number
        FOR UPDATE
    LOOP
        v_errors := private.migration_validate_values(
            v_batch.entity_type,
            v_row.normalized_data
        );

        v_warnings := '[]'::jsonb;
        v_candidates := '[]'::jsonb;
        v_resolution := 'unresolved';

        IF v_row.external_id IS NOT NULL
           AND EXISTS (
               SELECT 1
               FROM public.migration_rows other
               WHERE other.batch_id = p_batch_id
                 AND other.id <> v_row.id
                 AND other.external_id = v_row.external_id
           )
        THEN
            v_errors := v_errors || jsonb_build_array(
                'Repeated external identifier in this batch'
            );
        END IF;

        FOR v_reference IN
            SELECT *
            FROM (
                VALUES
                    ('contact_external_id', 'contacts'),
                    ('lead_external_id', 'leads'),
                    ('pipeline_external_id', 'pipelines'),
                    ('stage_external_id', 'stages')
            ) AS ref(field_name, entity_type)
        LOOP
            IF v_batch.entity_type = 'pipelines'
               AND v_reference.entity_type = 'stages'
            THEN
                CONTINUE;
            END IF;

            IF v_row.normalized_data
                ->> v_reference.field_name IS NOT NULL
               AND NOT EXISTS (
                   SELECT 1
                   FROM public.migration_entity_links link
                   WHERE link.source_workspace =
                         v_batch.source_workspace
                     AND link.entity_type =
                         v_reference.entity_type
                     AND link.external_id =
                         v_row.normalized_data
                             ->> v_reference.field_name
                     AND link.revoked_at IS NULL
               )
            THEN
                v_errors := v_errors || jsonb_build_array(
                    'Unresolved relationship: '
                    || v_reference.field_name
                );
            END IF;
        END LOOP;

        SELECT coalesce(
            jsonb_agg(
                jsonb_build_object(
                    'target_id', link.target_id,
                    'external_id_match', true
                )
            ),
            '[]'::jsonb
        )
        INTO v_candidates
        FROM public.migration_entity_links link
        WHERE link.source_workspace = v_batch.source_workspace
          AND link.entity_type = v_batch.entity_type
          AND link.external_id = v_row.external_id
          AND link.revoked_at IS NULL;

        IF v_batch.entity_type = 'contacts' THEN
            v_candidates := v_candidates ||
                private.migration_find_contact_duplicates(
                    v_row.normalized_data
                );

            v_warnings := v_warnings || jsonb_build_array(
                'Import does not establish communication consent'
            );

            IF EXISTS (
                SELECT 1
                FROM public.migration_rows other
                WHERE other.batch_id = p_batch_id
                  AND other.id <> v_row.id
                  AND (
                      (
                          v_row.normalized_data ->> 'email'
                              IS NOT NULL
                          AND other.normalized_data ->> 'email'
                              = v_row.normalized_data ->> 'email'
                      )
                      OR (
                          v_row.normalized_data ->> 'phone'
                              IS NOT NULL
                          AND other.normalized_data ->> 'phone'
                              = v_row.normalized_data ->> 'phone'
                      )
                  )
            ) THEN
                v_errors := v_errors || jsonb_build_array(
                    'Repeated contact destination in this batch'
                );
            END IF;
        END IF;

        IF jsonb_array_length(v_errors) > 0 THEN
            v_status := 'invalid';

        ELSIF jsonb_array_length(v_candidates) > 0 THEN
            v_status := 'duplicate';

        ELSE
            v_status := 'valid';
            v_resolution := 'create';
        END IF;

        UPDATE public.migration_rows
        SET status = v_status,
            resolution = v_resolution,
            validation_errors = v_errors,
            validation_warnings = v_warnings,
            duplicate_candidates = v_candidates,
            target_id = NULL,
            updated_at = now()
        WHERE id = v_row.id;
    END LOOP;

    SELECT jsonb_build_object(
        'total', count(*),
        'valid', count(*) FILTER (
            WHERE status = 'valid'
        ),
        'invalid', count(*) FILTER (
            WHERE status = 'invalid'
        ),
        'duplicate', count(*) FILTER (
            WHERE status = 'duplicate'
        )
    )
    INTO v_summary
    FROM public.migration_rows
    WHERE batch_id = p_batch_id;

    UPDATE public.migration_batches
    SET status = 'validated',
        revision = revision + 1,
        validated_revision = revision + 1,
        validated_at = now(),
        updated_at = now()
    WHERE id = p_batch_id;

    INSERT INTO public.migration_audit_events (
        batch_id, actor_id, action, details
    )
    VALUES (
        p_batch_id,
        v_actor,
        'batch_validated',
        v_summary
    );

    RETURN v_summary;
END;
$function$;

CREATE FUNCTION public.migration_validate_batch(
    p_batch_id uuid,
    p_expected_revision bigint
)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.migration_validate_batch(
        p_batch_id,
        p_expected_revision
    );
$function$;

REVOKE ALL ON FUNCTION
    private.migration_required_fields(text),
    private.migration_validate_values(text, jsonb),
    private.migration_find_contact_duplicates(jsonb)
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    private.migration_validate_batch(uuid, bigint),
    public.migration_validate_batch(uuid, bigint)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    private.migration_validate_batch(uuid, bigint),
    public.migration_validate_batch(uuid, bigint)
TO authenticated;