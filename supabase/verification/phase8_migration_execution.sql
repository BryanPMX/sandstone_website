\pset pager off

BEGIN;

DO $safety$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.migration_settings
        WHERE singleton
          AND NOT execution_enabled
          AND development_mode
    ) THEN
        RAISE EXCEPTION 'Unsafe initial migration settings';
    END IF;

    IF EXISTS (SELECT 1 FROM public.migration_batches)
       OR EXISTS (SELECT 1 FROM public.crm_contacts)
       OR EXISTS (SELECT 1 FROM public.communication_consents)
       OR EXISTS (SELECT 1 FROM public.communication_preferences)
       OR EXISTS (SELECT 1 FROM public.communication_suppressions)
    THEN
        RAISE EXCEPTION 'Expected empty synthetic test environment';
    END IF;
END;
$safety$;

INSERT INTO auth.users (
    id, aud, role, email, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
)
VALUES (
    '80000000-0000-4000-8000-000000000021',
    'authenticated',
    'authenticated',
    'phase8-execution@example.invalid',
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    now(),
    now()
);

INSERT INTO public.user_roles (user_id, role)
VALUES (
    '80000000-0000-4000-8000-000000000021',
    'admin'
)
ON CONFLICT (user_id)
DO UPDATE SET role = EXCLUDED.role;

INSERT INTO public.owner_administrators (user_id)
VALUES ('80000000-0000-4000-8000-000000000021')
ON CONFLICT DO NOTHING;

INSERT INTO auth.sessions (
    id, user_id, created_at, updated_at, aal
)
VALUES (
    '80000000-0000-4000-8000-000000000031',
    '80000000-0000-4000-8000-000000000021',
    now(), now(), 'aal1'
);

SELECT set_config(
    'request.jwt.claims',
    '{
        "sub":"80000000-0000-4000-8000-000000000021",
        "role":"authenticated",
        "session_id":"80000000-0000-4000-8000-000000000031",
        "aal":"aal1"
    }',
    true
);

SELECT set_config(
    'request.jwt.claim.sub',
    '80000000-0000-4000-8000-000000000021',
    true
);

SELECT set_config(
    'phase8.initial_automation_events',
    (SELECT count(*)::text FROM public.automation_events),
    true
);

-- These settings are visible only inside this transaction.
-- They will never be committed.

UPDATE public.migration_settings
SET execution_enabled = true,
    development_mode = false,
    execution_chunk_size = 1
WHERE singleton;

SET LOCAL ROLE authenticated;

DO $test$
DECLARE
    v_batch uuid;
    v_revision bigint;
    v_result jsonb;
    v_rejected boolean := false;
BEGIN
    v_batch := public.migration_create_batch(
        'phase8-execution-workspace',
        'contacts',
        'synthetic-execution.csv',
        repeat('c', 64),
        '["ID","Name","Email","Phone","DND"]'::jsonb,
        '[
            {
                "ID":"execution-contact-001",
                "Name":"Synthetic One",
                "Email":"execution-one@example.invalid",
                "Phone":"2025550101",
                "DND":"true"
            },
            {
                "ID":"execution-contact-002",
                "Name":"Synthetic Two",
                "Email":"execution-two@example.invalid",
                "Phone":"",
                "DND":"true"
            }
        ]'::jsonb
    );

    PERFORM set_config(
        'phase8.execution_batch_id',
        v_batch::text,
        true
    );

    v_revision := public.migration_save_mapping(
        v_batch,
        1,
        '{
            "external_id":"ID",
            "first_name":"Name",
            "email":"Email",
            "phone":"Phone",
            "dnd":"DND"
        }'::jsonb
    );

    v_result := public.migration_validate_batch(
        v_batch,
        v_revision
    );

    IF (v_result ->> 'valid')::integer IS DISTINCT FROM 2 THEN
        RAISE EXCEPTION 'Unexpected validation result: %', v_result;
    END IF;

    SELECT revision INTO v_revision
    FROM public.migration_batches
    WHERE id = v_batch;

    PERFORM public.migration_approve_batch(
        v_batch,
        v_revision,
        'APPROVE IMPORT'
    );

    SELECT revision INTO v_revision
    FROM public.migration_batches
    WHERE id = v_batch;

    v_result := public.migration_execute_chunk(
        v_batch,
        v_revision
    );

    RAISE NOTICE 'First execution result: %', v_result;

    IF (v_result ->> 'status') IS DISTINCT FROM 'paused'
       OR (v_result ->> 'imported')::integer IS DISTINCT FROM 1
       OR (v_result ->> 'remaining')::integer IS DISTINCT FROM 1
    THEN
        RAISE EXCEPTION 'First chunk failed: %', v_result;
    END IF;

    RAISE NOTICE 'PASS: First execution chunk';

    BEGIN
        PERFORM public.migration_execute_chunk(
            v_batch,
            v_revision
        );
    EXCEPTION
        WHEN SQLSTATE '40001' THEN
            v_rejected := true;

        WHEN OTHERS THEN
            IF SQLERRM = 'Current batch approval required' THEN
                v_rejected := true;

                RAISE NOTICE
                    'Expected stale approval rejection: % - %',
                    SQLSTATE,
                    SQLERRM;
            ELSE
                RAISE;
            END IF;
    END;

    IF NOT v_rejected THEN
        RAISE EXCEPTION 'Stale execution revision accepted';
    END IF;

    RAISE NOTICE 'PASS: Stale execution revision rejected';

    SELECT revision INTO v_revision
    FROM public.migration_batches
    WHERE id = v_batch;

    v_result := public.migration_execute_chunk(
        v_batch,
        v_revision
    );

    RAISE NOTICE 'Second execution result: %', v_result;

    IF (v_result ->> 'status') IS DISTINCT FROM 'completed'
       OR (v_result ->> 'imported')::integer IS DISTINCT FROM 2
       OR (v_result ->> 'remaining')::integer IS DISTINCT FROM 0
    THEN
        RAISE EXCEPTION 'Second chunk failed: %', v_result;
    END IF;

    RAISE NOTICE 'PASS: Chunk continuation and completion';

    IF (
        SELECT count(*)
        FROM public.migration_rows
        WHERE batch_id = v_batch
          AND status = 'imported'
          AND target_id IS NOT NULL
    ) <> 2 THEN
        RAISE EXCEPTION 'Imported row tracking mismatch';
    END IF;

    RAISE NOTICE 'PASS: Imported row tracking';

    IF (
        SELECT count(*)
        FROM public.migration_entity_links
        WHERE batch_id = v_batch
          AND entity_type = 'contacts'
          AND revoked_at IS NULL
    ) <> 2 THEN
        RAISE EXCEPTION 'External identifier tracking mismatch';
    END IF;

    RAISE NOTICE 'PASS: External identifier tracking';

    IF (
        SELECT count(*)
        FROM public.migration_changes
        WHERE batch_id = v_batch
          AND target_table = 'crm_contacts'
          AND operation = 'insert'
    ) <> 2 THEN
        RAISE EXCEPTION 'Contact change tracking mismatch';
    END IF;

    RAISE NOTICE 'PASS: Contact rollback snapshots recorded';
END;
$test$;

RESET ROLE;

DO $verify$
DECLARE
    v_contact_one uuid;
    v_contact_two uuid;
BEGIN
    SELECT id INTO STRICT v_contact_one
    FROM public.crm_contacts
    WHERE email = 'execution-one@example.invalid';

    SELECT id INTO STRICT v_contact_two
    FROM public.crm_contacts
    WHERE email = 'execution-two@example.invalid';

    IF (SELECT count(*) FROM public.crm_contacts) <> 2 THEN
        RAISE EXCEPTION 'Unexpected destination contact count';
    END IF;

    RAISE NOTICE 'PASS: Two destination contacts created';

    IF (
        SELECT count(*)
        FROM public.communication_preferences
        WHERE contact_id IN (v_contact_one, v_contact_two)
          AND channel IN ('email', 'sms')
          AND NOT transactional_allowed
          AND NOT marketing_allowed
    ) <> 4 THEN
        RAISE EXCEPTION 'Contact-level DND restrictions missing';
    END IF;

    RAISE NOTICE 'PASS: Global DND preserved for both contacts';

    IF NOT EXISTS (
        SELECT 1
        FROM public.communication_preferences
        WHERE contact_id = v_contact_two
          AND channel = 'sms'
          AND NOT transactional_allowed
          AND NOT marketing_allowed
    ) THEN
        RAISE EXCEPTION 'Missing-destination DND not preserved';
    END IF;

    RAISE NOTICE 'PASS: DND preserved without phone number';

    IF (
        SELECT count(*)
        FROM public.communication_suppressions
        WHERE active
          AND scope = 'all'
          AND reason = 'opt_out'
          AND (
              (
                  channel = 'email'
                  AND destination IN (
                      'execution-one@example.invalid',
                      'execution-two@example.invalid'
                  )
              )
              OR (
                  channel = 'sms'
                  AND destination = '+12025550101'
              )
          )
    ) <> 3 THEN
        RAISE EXCEPTION 'Destination suppressions missing';
    END IF;

    RAISE NOTICE 'PASS: Imported destination suppressions';

    IF EXISTS (
        SELECT 1
        FROM public.communication_consents
        WHERE contact_id IN (v_contact_one, v_contact_two)
          AND action = 'granted'
    ) THEN
        RAISE EXCEPTION 'Migration unexpectedly granted consent';
    END IF;

    RAISE NOTICE 'PASS: No consent granted';

    IF (
        SELECT count(*) FROM public.automation_events
    ) <> current_setting(
        'phase8.initial_automation_events'
    )::bigint THEN
        RAISE EXCEPTION 'Migration generated automation events';
    END IF;

    RAISE NOTICE 'PASS: Migration automation isolation';

    IF EXISTS (
        SELECT 1 FROM private.migration_execution_context
    ) THEN
        RAISE EXCEPTION 'Execution context was not cleaned up';
    END IF;

    RAISE NOTICE 'PASS: Protected execution context cleaned up';
END;
$verify$;

\echo ===== SYNTHETIC EXECUTION RESULTS =====

SELECT
    id,
    status,
    revision,
    total_rows
FROM public.migration_batches;

SELECT
    row_number,
    external_id,
    status,
    target_id,
    validation_errors
FROM public.migration_rows
ORDER BY row_number;

SELECT
    channel,
    transactional_allowed,
    marketing_allowed,
    count(*)
FROM public.communication_preferences
GROUP BY 1, 2, 3;

SELECT
    channel,
    scope,
    reason,
    count(*)
FROM public.communication_suppressions
GROUP BY 1, 2, 3;

ROLLBACK;

DO $cleanup$
BEGIN
    IF EXISTS (SELECT 1 FROM public.migration_batches)
       OR EXISTS (SELECT 1 FROM public.migration_rows)
       OR EXISTS (SELECT 1 FROM public.migration_changes)
       OR EXISTS (SELECT 1 FROM public.migration_entity_links)
       OR EXISTS (SELECT 1 FROM public.crm_contacts)
       OR EXISTS (SELECT 1 FROM public.communication_preferences)
       OR EXISTS (SELECT 1 FROM public.communication_suppressions)
       OR EXISTS (SELECT 1 FROM private.migration_execution_context)
       OR EXISTS (
           SELECT 1 FROM auth.users
           WHERE id = '80000000-0000-4000-8000-000000000021'
       )
    THEN
        RAISE EXCEPTION 'Synthetic fixture cleanup failed';
    END IF;

    RAISE NOTICE 'PASS: All execution fixtures rolled back';

    IF NOT EXISTS (
        SELECT 1
        FROM public.migration_settings
        WHERE singleton
          AND NOT execution_enabled
          AND development_mode
          AND execution_chunk_size = 50
    ) THEN
        RAISE EXCEPTION 'Original safety settings not restored';
    END IF;

    RAISE NOTICE 'PASS: Original safety settings restored';
END;
$cleanup$;

TABLE public.migration_settings;