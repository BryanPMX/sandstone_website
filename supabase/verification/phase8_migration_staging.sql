\pset pager off

BEGIN;

DO $safety$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM public.migration_settings
        WHERE singleton
          AND NOT execution_enabled
          AND development_mode
    ) THEN
        RAISE EXCEPTION 'Unsafe test configuration';
    END IF;

    IF EXISTS (SELECT 1 FROM public.migration_batches)
       OR EXISTS (SELECT 1 FROM public.crm_contacts)
    THEN
        RAISE EXCEPTION 'Expected an empty local test database';
    END IF;
END;
$safety$;

INSERT INTO auth.users (
    id,
    aud,
    role,
    email,
    email_confirmed_at,
    raw_app_meta_data,
    raw_user_meta_data,
    created_at,
    updated_at
)
VALUES
(
    '80000000-0000-4000-8000-000000000001',
    'authenticated',
    'authenticated',
    'phase8-owner@example.invalid',
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    now(),
    now()
),
(
    '80000000-0000-4000-8000-000000000002',
    'authenticated',
    'authenticated',
    'phase8-client@example.invalid',
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    now(),
    now()
);

INSERT INTO public.user_roles (user_id, role)
VALUES
    ('80000000-0000-4000-8000-000000000001', 'admin'),
    ('80000000-0000-4000-8000-000000000002', 'client')
ON CONFLICT (user_id)
DO UPDATE SET role = EXCLUDED.role;

INSERT INTO public.owner_administrators (user_id)
VALUES ('80000000-0000-4000-8000-000000000001')
ON CONFLICT DO NOTHING;

INSERT INTO auth.sessions (
    id,
    user_id,
    created_at,
    updated_at,
    aal
)
VALUES
(
    '80000000-0000-4000-8000-000000000011',
    '80000000-0000-4000-8000-000000000001',
    now(),
    now(),
    'aal1'
),
(
    '80000000-0000-4000-8000-000000000012',
    '80000000-0000-4000-8000-000000000002',
    now(),
    now(),
    'aal1'
);

SELECT set_config(
    'request.jwt.claims',
    '{
        "sub":"80000000-0000-4000-8000-000000000001",
        "role":"authenticated",
        "session_id":"80000000-0000-4000-8000-000000000011",
        "aal":"aal1"
    }',
    true
);

SELECT set_config(
    'request.jwt.claim.sub',
    '80000000-0000-4000-8000-000000000001',
    true
);

SET LOCAL ROLE authenticated;

DO $test$
DECLARE
    v_batch uuid;
    v_duplicate uuid;
    v_revision bigint;
    v_result jsonb;
    v_rejected boolean;
    v_headers jsonb := '[
        "Contact ID",
        "First Name",
        "Last Name",
        "Email",
        "Phone",
        "DND"
    ]'::jsonb;

    v_rows jsonb := '[
        {
            "Contact ID":"synthetic-contact-001",
            "First Name":"Synthetic",
            "Last Name":"Contact",
            "Email":"  SYNTHETIC@example.invalid  ",
            "Phone":"202-555-0101",
            "DND":"true"
        }
    ]'::jsonb;
BEGIN
    IF NOT private.is_owner_administrator() THEN
        RAISE EXCEPTION 'Synthetic owner authorization failed';
    END IF;

    RAISE NOTICE 'PASS: Synthetic owner authorized';

    v_batch := public.migration_create_batch(
        'phase8-synthetic-workspace',
        'contacts',
        'synthetic-contacts.csv',
        repeat('a', 64),
        v_headers,
        v_rows
    );

    IF v_batch IS NULL THEN
        RAISE EXCEPTION 'Batch creation returned no identifier';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.migration_batches
        WHERE id = v_batch
          AND status = 'draft'
          AND total_rows = 1
          AND revision = 1
    ) THEN
        RAISE EXCEPTION 'Unexpected staged batch';
    END IF;

    IF (
        SELECT count(*)
        FROM public.migration_rows
        WHERE batch_id = v_batch
    ) <> 1 THEN
        RAISE EXCEPTION 'Unexpected staged row count';
    END IF;

    PERFORM set_config(
        'phase8.test_batch_id',
        v_batch::text,
        true
    );

    RAISE NOTICE 'PASS: Owner CSV staging';

    v_duplicate := public.migration_create_batch(
        'phase8-synthetic-workspace',
        'contacts',
        'synthetic-contacts.csv',
        repeat('a', 64),
        v_headers,
        v_rows
    );

    IF v_duplicate IS DISTINCT FROM v_batch THEN
        RAISE EXCEPTION 'Duplicate upload created another batch';
    END IF;

    RAISE NOTICE 'PASS: Duplicate upload idempotency';

    v_rejected := false;

    BEGIN
        PERFORM public.migration_create_batch(
            'phase8-synthetic-workspace',
            'contacts',
            'synthetic-contacts.csv',
            repeat('a', 64),
            v_headers,
            jsonb_set(
                v_rows,
                '{0,First Name}',
                '"Different"'::jsonb
            )
        );
    EXCEPTION WHEN OTHERS THEN
        v_rejected := true;
        RAISE NOTICE 'Expected hash conflict rejection: %', SQLSTATE;
    END;

    IF NOT v_rejected THEN
        RAISE EXCEPTION 'Different payload accepted with existing hash';
    END IF;

    RAISE NOTICE 'PASS: Duplicate hash payload protection';

    v_rejected := false;

    BEGIN
        PERFORM public.migration_save_mapping(
            v_batch,
            1,
            '{"unsupported_field":"Email"}'::jsonb
        );
    EXCEPTION WHEN OTHERS THEN
        v_rejected := true;
        RAISE NOTICE 'Expected invalid mapping rejection: %', SQLSTATE;
    END;

    IF NOT v_rejected THEN
        RAISE EXCEPTION 'Invalid mapping accepted';
    END IF;

    RAISE NOTICE 'PASS: Unsupported mapping rejected';

    v_revision := public.migration_save_mapping(
        v_batch,
        1,
        '{
            "external_id":"Contact ID",
            "first_name":"First Name",
            "last_name":"Last Name",
            "email":"Email",
            "phone":"Phone",
            "dnd":"DND"
        }'::jsonb
    );

    IF v_revision <> 2 THEN
        RAISE EXCEPTION 'Unexpected mapping revision';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.migration_rows
        WHERE batch_id = v_batch
          AND external_id = 'synthetic-contact-001'
          AND normalized_data ->> 'email' =
              'synthetic@example.invalid'
          AND normalized_data ->> 'phone' = '+12025550101'
          AND normalized_data ->> 'dnd' = 'true'
    ) THEN
        RAISE EXCEPTION 'Normalization mismatch';
    END IF;

    RAISE NOTICE 'PASS: Mapping and normalization';

    v_rejected := false;

    BEGIN
        PERFORM public.migration_validate_batch(v_batch, 1);
    EXCEPTION WHEN SQLSTATE '40001' THEN
        v_rejected := true;
    END;

    IF NOT v_rejected THEN
        RAISE EXCEPTION 'Stale validation revision accepted';
    END IF;

    RAISE NOTICE 'PASS: Stale revision rejected';

    v_result := public.migration_validate_batch(
        v_batch,
        v_revision
    );

    IF (v_result ->> 'valid')::integer IS DISTINCT FROM 1
       OR (v_result ->> 'invalid')::integer IS DISTINCT FROM 0
       OR (v_result ->> 'duplicate')::integer IS DISTINCT FROM 0
    THEN
        RAISE EXCEPTION 'Unexpected validation result: %', v_result;
    END IF;

    SELECT revision
    INTO v_revision
    FROM public.migration_batches
    WHERE id = v_batch;

    RAISE NOTICE 'PASS: Valid synthetic contact';

    v_result := public.migration_preview(
        v_batch,
        v_revision
    );

    IF (v_result ->> 'approval_eligible')::boolean
        IS DISTINCT FROM true
       OR (v_result ->> 'execution_enabled')::boolean
        IS DISTINCT FROM false
       OR (v_result ->> 'marketing_consent_granted')::boolean
        IS DISTINCT FROM false
    THEN
        RAISE EXCEPTION 'Unexpected preview result: %', v_result;
    END IF;

    RAISE NOTICE 'PASS: Safe dry-run preview';

    v_result := public.migration_approve_batch(
        v_batch,
        v_revision,
        'APPROVE IMPORT'
    );

    SELECT revision
    INTO v_revision
    FROM public.migration_batches
    WHERE id = v_batch;

    IF NOT EXISTS (
        SELECT 1
        FROM public.migration_batches
        WHERE id = v_batch
          AND status = 'ready'
          AND approved_by = auth.uid()
          AND approved_at IS NOT NULL
          AND started_at IS NULL
    ) THEN
        RAISE EXCEPTION 'Unexpected approval state';
    END IF;

    RAISE NOTICE 'PASS: Approval without execution';

    v_rejected := false;

    BEGIN
        PERFORM public.migration_execute_chunk(
            v_batch,
            v_revision
        );
    EXCEPTION WHEN OTHERS THEN
        v_rejected := true;
        RAISE NOTICE 'Expected disabled execution rejection: %', SQLSTATE;
    END;

    IF NOT v_rejected THEN
        RAISE EXCEPTION 'Execution succeeded while disabled';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.migration_rows
        WHERE batch_id = v_batch
          AND status = 'imported'
    ) THEN
        RAISE EXCEPTION 'Unexpected imported row';
    END IF;

    RAISE NOTICE 'PASS: Disabled execution protection';
END;
$test$;

RESET ROLE;

SELECT set_config(
    'request.jwt.claims',
    '{
        "sub":"80000000-0000-4000-8000-000000000002",
        "role":"authenticated",
        "session_id":"80000000-0000-4000-8000-000000000012",
        "aal":"aal1"
    }',
    true
);

SELECT set_config(
    'request.jwt.claim.sub',
    '80000000-0000-4000-8000-000000000002',
    true
);

SET LOCAL ROLE authenticated;

DO $test$
DECLARE
    v_batch uuid :=
        current_setting('phase8.test_batch_id')::uuid;
    v_rejected boolean := false;
BEGIN
    IF private.is_owner_administrator() THEN
        RAISE EXCEPTION 'Client incorrectly authorized as owner';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.migration_batches
        WHERE id = v_batch
    ) OR EXISTS (
        SELECT 1 FROM public.migration_rows
        WHERE batch_id = v_batch
    ) THEN
        RAISE EXCEPTION 'Non-owner can read populated staging';
    END IF;

    RAISE NOTICE 'PASS: Populated staging hidden from client';

    BEGIN
        PERFORM public.migration_cancel_batch(v_batch);
    EXCEPTION WHEN insufficient_privilege THEN
        v_rejected := true;
    END;

    IF NOT v_rejected THEN
        RAISE EXCEPTION 'Client cancellation was not denied';
    END IF;

    RAISE NOTICE 'PASS: Non-owner cancellation denied';

    v_rejected := false;

    BEGIN
        PERFORM public.migration_create_batch(
            'unauthorized-workspace',
            'contacts',
            'unauthorized.csv',
            repeat('b', 64),
            '["ID"]'::jsonb,
            '[{"ID":"unauthorized"}]'::jsonb
        );
    EXCEPTION WHEN insufficient_privilege THEN
        v_rejected := true;
    END;

    IF NOT v_rejected THEN
        RAISE EXCEPTION 'Client staging was not denied';
    END IF;

    RAISE NOTICE 'PASS: Non-owner staging denied';
END;
$test$;

RESET ROLE;

SELECT set_config(
    'request.jwt.claims',
    '{
        "sub":"80000000-0000-4000-8000-000000000001",
        "role":"authenticated",
        "session_id":"80000000-0000-4000-8000-000000000011",
        "aal":"aal1"
    }',
    true
);

SELECT set_config(
    'request.jwt.claim.sub',
    '80000000-0000-4000-8000-000000000001',
    true
);

SET LOCAL ROLE authenticated;

DO $test$
DECLARE
    v_batch uuid :=
        current_setting('phase8.test_batch_id')::uuid;
    v_revision bigint;
BEGIN
    SELECT revision
    INTO v_revision
    FROM public.migration_batches
    WHERE id = v_batch;

    PERFORM public.migration_cancel_batch(v_batch);

    IF NOT EXISTS (
        SELECT 1
        FROM public.migration_batches
        WHERE id = v_batch
          AND status = 'cancelled'
          AND revision = v_revision + 1
          AND validated_revision IS NULL
          AND approved_by IS NULL
          AND approved_at IS NULL
    ) THEN
        RAISE EXCEPTION 'Cancellation failed to invalidate approval';
    END IF;

    RAISE NOTICE 'PASS: Cancellation clears approval';

    PERFORM public.migration_cancel_batch(v_batch);

    IF NOT EXISTS (
        SELECT 1
        FROM public.migration_batches
        WHERE id = v_batch
          AND revision = v_revision + 1
    ) THEN
        RAISE EXCEPTION 'Repeated cancellation changed revision';
    END IF;

    RAISE NOTICE 'PASS: Cancellation idempotency';
END;
$test$;

RESET ROLE;

DO $verify$
BEGIN
    IF EXISTS (SELECT 1 FROM public.crm_contacts)
       OR EXISTS (SELECT 1 FROM public.migration_changes)
       OR EXISTS (SELECT 1 FROM public.migration_entity_links)
       OR EXISTS (SELECT 1 FROM private.migration_execution_context)
    THEN
        RAISE EXCEPTION 'Unexpected destination changes';
    END IF;

    RAISE NOTICE 'PASS: Staging and approval produced no CRM changes';
END;
$verify$;

ROLLBACK;

DO $cleanup$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM auth.users
        WHERE id IN (
            '80000000-0000-4000-8000-000000000001',
            '80000000-0000-4000-8000-000000000002'
        )
    ) OR EXISTS (
        SELECT 1 FROM public.migration_batches
    ) OR EXISTS (
        SELECT 1 FROM public.migration_rows
    ) OR EXISTS (
        SELECT 1 FROM public.migration_audit_events
    ) THEN
        RAISE EXCEPTION 'Synthetic fixture cleanup failed';
    END IF;

    RAISE NOTICE 'PASS: All synthetic fixtures rolled back';

    IF NOT EXISTS (
        SELECT 1
        FROM public.migration_settings
        WHERE singleton
          AND NOT execution_enabled
          AND development_mode
    ) THEN
        RAISE EXCEPTION 'Unsafe final settings';
    END IF;

    RAISE NOTICE 'PASS: Execution remains disabled';
END;
$cleanup$;