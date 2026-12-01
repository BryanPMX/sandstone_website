CREATE FUNCTION private.migration_preserve_opt_outs(
    p_batch_id uuid,
    p_row_id uuid,
    p_contact_id uuid,
    p_data jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
    v_actor uuid;
    v_contact public.crm_contacts%ROWTYPE;
    v_channel text;
    v_destination text;
    v_id uuid;
    v_before jsonb;
    v_after jsonb;
BEGIN
    v_actor := private.migration_require_owner();

    IF NOT private.migration_is_execution_context() THEN
        RAISE EXCEPTION 'Protected execution context required';
    END IF;

    SELECT *
    INTO STRICT v_contact
    FROM public.crm_contacts
    WHERE id = p_contact_id
      AND archived_at IS NULL
    FOR UPDATE;

    FOREACH v_channel IN ARRAY ARRAY['email', 'sms']
    LOOP
        IF NOT (
            coalesce(p_data ->> 'dnd', '') IN ('true', 'yes', '1')
            OR coalesce(
                p_data ->> (v_channel || '_opt_out'), ''
            ) IN ('true', 'yes', '1')
        ) THEN
            CONTINUE;
        END IF;

        -- Preserve contact-level restrictions even when
        -- the source CSV does not contain a destination.

        v_before := NULL;

        SELECT to_jsonb(p)
        INTO v_before
        FROM public.communication_preferences p
        WHERE p.contact_id = p_contact_id
          AND p.channel = v_channel
        FOR UPDATE;

        INSERT INTO public.communication_preferences AS p (
            contact_id,
            channel,
            transactional_allowed,
            marketing_allowed,
            updated_by
        )
        VALUES (
            p_contact_id,
            v_channel,
            false,
            false,
            v_actor
        )
        ON CONFLICT (contact_id, channel)
        DO UPDATE SET
            transactional_allowed = false,
            marketing_allowed = false,
            updated_by = v_actor
        RETURNING p.id, to_jsonb(p)
        INTO v_id, v_after;

        INSERT INTO public.migration_changes (
            batch_id,
            row_id,
            target_table,
            target_id,
            operation,
            before_data,
            after_data
        )
        VALUES (
            p_batch_id,
            p_row_id,
            'communication_preferences',
            v_id,
            CASE WHEN v_before IS NULL
                THEN 'insert'
                ELSE 'update'
            END,
            v_before,
            v_after
        );

        -- Protect both the imported destination and the
        -- current destination on the linked CRM contact.

        FOR v_destination IN
            SELECT DISTINCT normalized.destination
            FROM (
                SELECT private.communication_normalize_destination(
                    v_channel,
                    CASE v_channel
                        WHEN 'email' THEN p_data ->> 'email'
                        ELSE p_data ->> 'phone'
                    END
                ) AS destination

                UNION

                SELECT private.communication_normalize_destination(
                    v_channel,
                    CASE v_channel
                        WHEN 'email' THEN v_contact.email
                        ELSE v_contact.phone
                    END
                )
            ) normalized
            WHERE normalized.destination IS NOT NULL
            ORDER BY normalized.destination
        LOOP
            PERFORM pg_advisory_xact_lock(
                hashtextextended(
                    v_channel || ':' || v_destination,
                    0
                )
            );

            v_id := NULL;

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
            INTO v_id, v_after;

            IF v_id IS NOT NULL THEN
                PERFORM private.migration_record_insert(
                    p_batch_id,
                    p_row_id,
                    'communication_suppressions',
                    v_id,
                    v_after
                );
            END IF;
        END LOOP;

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
            'communication_restriction_preserved',
            jsonb_build_object(
                'channel', v_channel,
                'contact_id', p_contact_id,
                'marketing_allowed', false,
                'transactional_allowed', false
            )
        );
    END LOOP;
END;
$function$;

REVOKE ALL ON FUNCTION
    private.migration_preserve_opt_outs(uuid,uuid,uuid,jsonb)
FROM PUBLIC, anon, authenticated, service_role;

DO $patch$
DECLARE
    v_definition text;
    v_start integer;
    v_end integer;
BEGIN
    SELECT pg_get_functiondef(
        'private.migration_execute_row(uuid,uuid)'::regprocedure
    )
    INTO v_definition;

    v_start := strpos(
        v_definition,
        '-- Preserve restrictive communication flags.'
    );

    v_end := strpos(
        v_definition,
        'ELSIF v_batch.entity_type = ''leads'' THEN'
    );

    IF v_start = 0 OR v_end <= v_start THEN
        RAISE EXCEPTION 'Unexpected contact processor definition';
    END IF;

    v_definition :=
        left(v_definition, v_start - 1)
        || E'PERFORM private.migration_preserve_opt_outs(\n'
        || E'    p_batch_id, p_row_id, v_target, v_data\n'
        || E');\n\n    '
        || substr(v_definition, v_end);

    EXECUTE v_definition;
END;
$patch$;