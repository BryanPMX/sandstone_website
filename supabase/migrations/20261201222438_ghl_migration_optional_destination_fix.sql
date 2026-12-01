DO $patch$
DECLARE
    v_definition text;
    v_start integer;
    v_end integer;
    v_replacement text;
BEGIN
    SELECT pg_get_functiondef(
        'private.migration_preserve_opt_outs(uuid,uuid,uuid,jsonb)'::regprocedure
    )
    INTO v_definition;

    v_start := strpos(
        v_definition,
        'FOR v_destination IN'
    );

    v_end := strpos(
        v_definition,
        'ORDER BY normalized.destination'
    );

    IF v_start = 0 OR v_end <= v_start THEN
        RAISE EXCEPTION 'Unexpected consent helper definition';
    END IF;

    v_end := v_end + length(
        'ORDER BY normalized.destination'
    );

    v_replacement := $replacement$
FOR v_destination IN
    SELECT DISTINCT normalized.destination
    FROM (
        SELECT
            CASE
                WHEN nullif(btrim(raw.destination), '') IS NOT NULL
                THEN private.communication_normalize_destination(
                    v_channel,
                    raw.destination
                )
                ELSE NULL
            END AS destination
        FROM (
            VALUES
                (
                    CASE v_channel
                        WHEN 'email' THEN p_data ->> 'email'
                        ELSE p_data ->> 'phone'
                    END
                ),
                (
                    CASE v_channel
                        WHEN 'email' THEN v_contact.email
                        ELSE v_contact.phone
                    END
                )
        ) AS raw(destination)
    ) AS normalized
    WHERE normalized.destination IS NOT NULL
    ORDER BY normalized.destination
$replacement$;

    v_definition :=
        left(v_definition, v_start - 1)
        || v_replacement
        || substr(v_definition, v_end);

    EXECUTE v_definition;
END;
$patch$;

REVOKE ALL ON FUNCTION
    private.migration_preserve_opt_outs(uuid,uuid,uuid,jsonb)
FROM PUBLIC, anon, authenticated, service_role;