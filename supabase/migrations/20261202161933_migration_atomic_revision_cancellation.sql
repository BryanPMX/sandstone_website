BEGIN;

CREATE FUNCTION private.migration_cancel_batch(
    p_batch_id uuid,
    p_expected_revision bigint
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_batch public.migration_batches%ROWTYPE;
BEGIN
    PERFORM private.migration_require_owner();

    IF NOT coalesce(private.account_access_allowed(), false) THEN
        RAISE EXCEPTION 'Account access required'
            USING ERRCODE = '42501';
    END IF;

    IF p_batch_id IS NULL
        OR p_expected_revision IS NULL
        OR p_expected_revision < 1
    THEN
        RAISE EXCEPTION 'Invalid cancellation request';
    END IF;

    PERFORM pg_advisory_xact_lock(
        hashtextextended('ghl_migration_execution', 0)
    );

    SELECT *
    INTO STRICT v_batch
    FROM public.migration_batches
    WHERE id = p_batch_id
    FOR UPDATE;

    IF v_batch.revision IS DISTINCT FROM p_expected_revision THEN
        RAISE EXCEPTION 'Batch revision changed'
            USING ERRCODE = '40001';
    END IF;

    IF v_batch.status NOT IN (
        'draft',
        'mapped',
        'validated',
        'ready'
    ) THEN
        RAISE EXCEPTION 'Batch cannot be cancelled in its current state';
    END IF;

    -- Reuse existing cancellation restrictions and audit logging.
    -- The transaction retains the batch lock throughout.
    PERFORM private.migration_cancel_batch(p_batch_id);
END;
$function$;


CREATE FUNCTION public.migration_cancel_batch(
    p_batch_id uuid,
    p_expected_revision bigint
)
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT private.migration_cancel_batch(
        p_batch_id,
        p_expected_revision
    );
$function$;


-- Remove application access to the revision-free entry points.

REVOKE ALL ON FUNCTION
    public.migration_cancel_batch(uuid),
    private.migration_cancel_batch(uuid)
FROM PUBLIC, anon, authenticated, service_role;


-- Restrict the new functions before granting authorized access.

REVOKE ALL ON FUNCTION
    public.migration_cancel_batch(uuid, bigint),
    private.migration_cancel_batch(uuid, bigint)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    public.migration_cancel_batch(uuid, bigint),
    private.migration_cancel_batch(uuid, bigint)
TO authenticated;

COMMIT;