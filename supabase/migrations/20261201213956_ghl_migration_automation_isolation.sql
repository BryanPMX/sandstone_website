CREATE TABLE private.migration_execution_context (
    backend_pid integer NOT NULL,
    transaction_id bigint NOT NULL,
    batch_id uuid NOT NULL
        REFERENCES public.migration_batches(id)
        ON DELETE RESTRICT,
    actor_id uuid NOT NULL
        REFERENCES auth.users(id)
        ON DELETE RESTRICT,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (backend_pid, transaction_id)
);

ALTER TABLE private.migration_execution_context
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
    private.migration_execution_context
FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.migration_is_execution_context()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT EXISTS (
        SELECT 1
        FROM private.migration_execution_context c
        JOIN public.migration_batches b
            ON b.id = c.batch_id
        WHERE c.backend_pid = pg_backend_pid()
          AND c.transaction_id = txid_current()
          AND c.actor_id = auth.uid()
          AND b.status = 'running'
    );
$function$;

REVOKE ALL ON FUNCTION
    private.migration_is_execution_context()
FROM PUBLIC, anon, authenticated, service_role;

DO $migration$
DECLARE
    v_function text;
    v_definition text;
    v_replacement text;
BEGIN
    FOREACH v_function IN ARRAY ARRAY[
        'automation_capture_contact_event',
        'automation_capture_lead_event'
    ]
    LOOP
        SELECT pg_get_functiondef(p.oid)
        INTO STRICT v_definition
        FROM pg_proc p
        JOIN pg_namespace n
            ON n.oid = p.pronamespace
        WHERE n.nspname = 'private'
          AND p.proname = v_function
          AND p.pronargs = 0
          AND p.prorettype = 'trigger'::regtype
          AND p.prosecdef;

        IF strpos(v_definition, E'\nBEGIN\n') = 0 THEN
            RAISE EXCEPTION
                'Unexpected trigger structure: %',
                v_function;
        END IF;

        IF strpos(
            v_definition,
            'migration_is_execution_context'
        ) > 0 THEN
            RAISE EXCEPTION
                'Migration guard already exists: %',
                v_function;
        END IF;

        v_replacement := replace(
            v_definition,
            E'\nBEGIN\n',
            E'\nBEGIN\n'
            || E'    IF TG_OP = ''INSERT''\n'
            || E'       AND private.migration_is_execution_context()\n'
            || E'    THEN\n'
            || E'        RETURN NEW;\n'
            || E'    END IF;\n'
        );

        EXECUTE v_replacement;
    END LOOP;
END;
$migration$;