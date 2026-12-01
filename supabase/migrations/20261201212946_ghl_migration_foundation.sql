CREATE TABLE public.migration_settings (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    execution_enabled boolean NOT NULL DEFAULT false,
    development_mode boolean NOT NULL DEFAULT true,
    maximum_batch_rows integer NOT NULL DEFAULT 1000
        CHECK (maximum_batch_rows BETWEEN 1 AND 5000),
    execution_chunk_size integer NOT NULL DEFAULT 50
        CHECK (execution_chunk_size BETWEEN 1 AND 200),
    updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.migration_settings (singleton)
VALUES (true);

CREATE TABLE public.migration_batches (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    source_system text NOT NULL DEFAULT 'gohighlevel'
        CHECK (source_system = 'gohighlevel'),
    source_workspace text NOT NULL
        CHECK (char_length(btrim(source_workspace)) BETWEEN 1 AND 200),
    entity_type text NOT NULL
        CHECK (entity_type IN (
            'contacts', 'leads', 'opportunities',
            'pipelines', 'tags', 'custom_fields'
        )),
    file_name text NOT NULL
        CHECK (char_length(file_name) BETWEEN 1 AND 255),
    file_hash text NOT NULL
        CHECK (file_hash ~ '^[a-f0-9]{64}$'),
    status text NOT NULL DEFAULT 'draft'
        CHECK (status IN (
            'draft', 'mapped', 'validating',
            'validated', 'ready', 'running',
            'paused', 'completed', 'failed',
            'cancelled', 'rolling_back',
            'rolled_back', 'rollback_conflict'
        )),
    headers jsonb NOT NULL DEFAULT '[]'::jsonb
        CHECK (jsonb_typeof(headers) = 'array'),
    field_mapping jsonb NOT NULL DEFAULT '{}'::jsonb
        CHECK (jsonb_typeof(field_mapping) = 'object'),
    configuration jsonb NOT NULL DEFAULT '{}'::jsonb
        CHECK (jsonb_typeof(configuration) = 'object'),
    revision bigint NOT NULL DEFAULT 1 CHECK (revision > 0),
    validated_revision bigint,
    total_rows integer NOT NULL DEFAULT 0
        CHECK (total_rows BETWEEN 0 AND 5000),
    validated_at timestamptz,
    approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    approved_at timestamptz,
    started_at timestamptz,
    completed_at timestamptz,
    created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.migration_rows (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_id uuid NOT NULL
        REFERENCES public.migration_batches(id) ON DELETE RESTRICT,
    row_number integer NOT NULL CHECK (row_number BETWEEN 1 AND 5000),
    external_id text
        CHECK (external_id IS NULL OR char_length(external_id) <= 255),
    raw_data jsonb NOT NULL
        CHECK (
            jsonb_typeof(raw_data) = 'object'
            AND octet_length(raw_data::text) <= 131072
        ),
    normalized_data jsonb NOT NULL DEFAULT '{}'::jsonb
        CHECK (jsonb_typeof(normalized_data) = 'object'),
    status text NOT NULL DEFAULT 'pending'
        CHECK (status IN (
            'pending', 'valid', 'invalid',
            'duplicate', 'skipped', 'imported',
            'failed', 'rolled_back', 'rollback_conflict'
        )),
    resolution text NOT NULL DEFAULT 'unresolved'
        CHECK (resolution IN (
            'unresolved', 'create', 'link_existing', 'skip'
        )),
    validation_errors jsonb NOT NULL DEFAULT '[]'::jsonb
        CHECK (jsonb_typeof(validation_errors) = 'array'),
    validation_warnings jsonb NOT NULL DEFAULT '[]'::jsonb
        CHECK (jsonb_typeof(validation_warnings) = 'array'),
    duplicate_candidates jsonb NOT NULL DEFAULT '[]'::jsonb
        CHECK (jsonb_typeof(duplicate_candidates) = 'array'),
    target_id uuid,
    processed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (batch_id, row_number),
    UNIQUE (batch_id, id)
);

CREATE TABLE public.migration_entity_links (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    source_system text NOT NULL DEFAULT 'gohighlevel'
        CHECK (source_system = 'gohighlevel'),
    source_workspace text NOT NULL
        CHECK (char_length(btrim(source_workspace)) BETWEEN 1 AND 200),
    entity_type text NOT NULL
        CHECK (entity_type IN (
            'contacts', 'leads', 'opportunities',
            'pipelines', 'stages', 'tags', 'custom_fields'
        )),
    external_id text NOT NULL
        CHECK (char_length(btrim(external_id)) BETWEEN 1 AND 255),
    target_id uuid NOT NULL,
    batch_id uuid NOT NULL
        REFERENCES public.migration_batches(id) ON DELETE RESTRICT,
    created_at timestamptz NOT NULL DEFAULT now(),
    revoked_at timestamptz
);

CREATE UNIQUE INDEX migration_entity_links_active_unique
ON public.migration_entity_links (
    source_system, source_workspace, entity_type, external_id
)
WHERE revoked_at IS NULL;

CREATE TABLE public.migration_audit_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_id uuid NOT NULL
        REFERENCES public.migration_batches(id) ON DELETE RESTRICT,
    row_id uuid,
    actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    action text NOT NULL
        CHECK (char_length(btrim(action)) BETWEEN 1 AND 100),
    details jsonb NOT NULL DEFAULT '{}'::jsonb
        CHECK (jsonb_typeof(details) = 'object'),
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (batch_id, row_id)
        REFERENCES public.migration_rows(batch_id, id)
        ON DELETE RESTRICT
);

CREATE TABLE public.migration_changes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_id uuid NOT NULL
        REFERENCES public.migration_batches(id) ON DELETE RESTRICT,
    row_id uuid NOT NULL,
    target_table text NOT NULL
        CHECK (target_table IN (
            'crm_contacts', 'crm_leads',
            'crm_opportunities', 'crm_pipelines',
            'crm_pipeline_stages', 'crm_tags',
            'crm_contact_tags',
            'communication_consents',
            'communication_preferences',
            'communication_suppressions',
            'migration_custom_fields'
        )),
    target_id uuid NOT NULL,
    operation text NOT NULL
        CHECK (operation IN ('insert', 'update', 'link')),
    before_data jsonb,
    after_data jsonb NOT NULL
        CHECK (jsonb_typeof(after_data) = 'object'),
    rollback_status text NOT NULL DEFAULT 'pending'
        CHECK (rollback_status IN (
            'pending', 'reverted', 'preserved',
            'conflict', 'not_applicable'
        )),
    rollback_reason text,
    created_at timestamptz NOT NULL DEFAULT now(),
    rolled_back_at timestamptz,
    FOREIGN KEY (batch_id, row_id)
        REFERENCES public.migration_rows(batch_id, id)
        ON DELETE RESTRICT
);

CREATE TABLE public.migration_custom_fields (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    contact_id uuid NOT NULL
        REFERENCES public.crm_contacts(id) ON DELETE RESTRICT,
    batch_id uuid NOT NULL
        REFERENCES public.migration_batches(id) ON DELETE RESTRICT,
    source_workspace text NOT NULL,
    field_key text NOT NULL
        CHECK (char_length(btrim(field_key)) BETWEEN 1 AND 255),
    field_label text NOT NULL
        CHECK (char_length(btrim(field_label)) BETWEEN 1 AND 255),
    field_value jsonb NOT NULL
        CHECK (octet_length(field_value::text) <= 65536),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (contact_id, source_workspace, field_key)
);

CREATE INDEX migration_batches_status_idx
ON public.migration_batches(status, created_at DESC);

CREATE INDEX migration_batches_hash_idx
ON public.migration_batches(
    source_workspace, entity_type, file_hash
);

CREATE INDEX migration_rows_processing_idx
ON public.migration_rows(batch_id, status, row_number);

CREATE INDEX migration_rows_external_idx
ON public.migration_rows(batch_id, external_id);

CREATE INDEX migration_links_target_idx
ON public.migration_entity_links(entity_type, target_id);

CREATE INDEX migration_links_batch_idx
ON public.migration_entity_links(batch_id);

CREATE INDEX migration_audit_history_idx
ON public.migration_audit_events(batch_id, created_at DESC);

CREATE INDEX migration_changes_batch_idx
ON public.migration_changes(batch_id, created_at DESC);

CREATE INDEX migration_changes_target_idx
ON public.migration_changes(target_table, target_id);

CREATE INDEX migration_custom_fields_batch_idx
ON public.migration_custom_fields(batch_id);

DO $security$
DECLARE
    v_table text;
BEGIN
    FOREACH v_table IN ARRAY ARRAY[
        'migration_settings',
        'migration_batches',
        'migration_rows',
        'migration_entity_links',
        'migration_audit_events',
        'migration_changes',
        'migration_custom_fields'
    ]
    LOOP
        EXECUTE format(
            'ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',
            v_table
        );

        EXECUTE format(
            'REVOKE ALL ON TABLE public.%I
             FROM PUBLIC, anon, authenticated, service_role',
            v_table
        );

        EXECUTE format(
            'GRANT SELECT ON TABLE public.%I TO authenticated',
            v_table
        );

        EXECUTE format(
            'CREATE POLICY migration_owner_read
             ON public.%I
             FOR SELECT TO authenticated
             USING ((SELECT private.is_owner_administrator()))',
            v_table
        );
    END LOOP;
END;
$security$;

CREATE FUNCTION private.migration_require_owner()
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
BEGIN
    IF auth.uid() IS NULL
       OR NOT coalesce(private.is_owner_administrator(), false)
    THEN
        RAISE EXCEPTION 'Migration access denied'
            USING ERRCODE = '42501';
    END IF;

    RETURN auth.uid();
END;
$function$;

REVOKE ALL ON FUNCTION private.migration_require_owner()
FROM PUBLIC, anon, authenticated, service_role;

COMMENT ON TABLE public.migration_settings IS
'Migration execution is disabled by default.';

COMMENT ON TABLE public.migration_entity_links IS
'Workspace-scoped external identifiers for idempotent imports.';

COMMENT ON TABLE public.migration_changes IS
'Rollback journal. Existing record snapshots must be checked before reversal.';

COMMENT ON TABLE public.migration_custom_fields IS
'Preserved legacy field values; not automatically used as CRM or consent fields.';