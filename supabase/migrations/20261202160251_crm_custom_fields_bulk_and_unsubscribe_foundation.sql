begin;

-- Native CRM custom field definitions.

create table public.crm_custom_field_definitions (
    id uuid primary key default gen_random_uuid(),

    field_key text not null unique
        check (
            field_key ~ '^[a-z][a-z0-9_]{1,63}$'
        ),

    label text not null
        check (char_length(btrim(label)) between 1 and 100),

    description text
        check (char_length(description) <= 500),

    field_type text not null
        check (
            field_type in ('text', 'number', 'date', 'boolean')
        ),

    active boolean not null default true,

    created_by uuid references auth.users(id)
        on delete set null,

    created_at timestamptz not null default now(),

    updated_at timestamptz not null default now(),

    unique (id, field_type)
);

-- Values remain separate from imported migration custom fields.

create table public.crm_custom_field_values (
    contact_id uuid not null
        references public.crm_contacts(id)
        on delete cascade,

    field_id uuid not null,

    field_type text not null,

    text_value text,
    number_value numeric(20, 6),
    date_value date,
    boolean_value boolean,

    updated_by uuid references auth.users(id)
        on delete set null,

    updated_at timestamptz not null default now(),

    primary key (contact_id, field_id),

    foreign key (field_id, field_type)
        references public.crm_custom_field_definitions(id, field_type)
        on delete restrict,

    check (
        num_nonnulls(
            text_value,
            number_value,
            date_value,
            boolean_value
        ) = 1
    ),

    check (
        case field_type
            when 'text' then
                text_value is not null
                and char_length(text_value) <= 4000

            when 'number' then
                number_value is not null
                and number_value::text not in (
                    'NaN', 'Infinity', '-Infinity'
                )

            when 'date' then
                date_value is not null
                and isfinite(date_value)

            when 'boolean' then
                boolean_value is not null

            else false
        end
    )
);

create index crm_custom_field_values_field_idx
    on public.crm_custom_field_values(field_id);

-- Protected bulk-operation staging.
-- No execution function is installed in this migration.

create table private.crm_bulk_requests (
    id uuid primary key default gen_random_uuid(),

    operation text not null
        check (
            operation in (
                'assign',
                'archive',
                'add_tag',
                'remove_tag'
            )
        ),

    status text not null default 'draft'
        check (
            status in (
                'draft',
                'approved',
                'processing',
                'completed',
                'failed',
                'cancelled'
            )
        ),

    parameters jsonb not null default '{}'::jsonb
        check (
            jsonb_typeof(parameters) = 'object'
            and octet_length(parameters::text) <= 8192
        ),

    requested_by uuid references auth.users(id)
        on delete set null,

    approved_by uuid references auth.users(id)
        on delete set null,

    created_at timestamptz not null default now(),

    approved_at timestamptz,

    completed_at timestamptz,

    revision bigint not null default 1
        check (revision > 0),

    check (
        status not in ('approved', 'processing', 'completed')
        or approved_at is not null
    )
);

create table private.crm_bulk_request_items (
    request_id uuid not null
        references private.crm_bulk_requests(id)
        on delete cascade,

    contact_id uuid not null,

    expected_updated_at timestamptz not null,

    status text not null default 'pending'
        check (
            status in (
                'pending',
                'completed',
                'conflict',
                'failed',
                'skipped'
            )
        ),

    result_code text
        check (char_length(result_code) <= 100),

    processed_at timestamptz,

    primary key (request_id, contact_id)
);

create index crm_bulk_requests_status_idx
    on private.crm_bulk_requests(status, created_at);

create index crm_bulk_items_status_idx
    on private.crm_bulk_request_items(request_id, status);

-- Protected unsubscribe credential storage.
-- Raw tokens must never be persisted.
-- No public redemption endpoint is installed yet.

create table private.communication_unsubscribe_credentials (
    id uuid primary key default gen_random_uuid(),

    token_hash text not null unique
        check (token_hash ~ '^[0-9a-f]{64}$'),

    channel text not null
        check (channel = 'email'),

    destination text not null
        check (
            char_length(destination) between 3 and 254
            and destination = lower(btrim(destination))
        ),

    scope text not null default 'marketing'
        check (scope = 'marketing'),

    created_at timestamptz not null default now(),

    redeemed_at timestamptz,

    revoked_at timestamptz,

    check (
        redeemed_at is null
        or redeemed_at >= created_at
    ),

    check (
        revoked_at is null
        or revoked_at >= created_at
    )
);

create index communication_unsubscribe_destination_idx
    on private.communication_unsubscribe_credentials(
        channel,
        destination
    );

-- Explicit activation controls.

create table private.crm_extension_controls (
    singleton boolean primary key default true
        check (singleton),

    bulk_execution_enabled boolean not null default false,

    unsubscribe_issuance_enabled boolean not null default false,

    unsubscribe_redemption_enabled boolean not null default false,

    updated_at timestamptz not null default now()
);

insert into private.crm_extension_controls(singleton)
values (true);

-- RLS defense in depth.

alter table public.crm_custom_field_definitions
    enable row level security;

alter table public.crm_custom_field_values
    enable row level security;

alter table private.crm_bulk_requests
    enable row level security;

alter table private.crm_bulk_request_items
    enable row level security;

alter table private.communication_unsubscribe_credentials
    enable row level security;

alter table private.crm_extension_controls
    enable row level security;

-- Remove default application grants.

revoke all on table
    public.crm_custom_field_definitions,
    public.crm_custom_field_values,
    private.crm_bulk_requests,
    private.crm_bulk_request_items,
    private.communication_unsubscribe_credentials,
    private.crm_extension_controls
from public, anon, authenticated, service_role;

-- Owner-only custom field reads.
-- Mutations will use dedicated authorized operations.

grant select on
    public.crm_custom_field_definitions,
    public.crm_custom_field_values
to authenticated;

create policy crm_custom_field_definitions_owner_read
on public.crm_custom_field_definitions
for select
to authenticated
using (
    (select private.is_owner_administrator())
    and
    (select private.account_access_allowed())
);

create policy crm_custom_field_values_owner_read
on public.crm_custom_field_values
for select
to authenticated
using (
    (select private.is_owner_administrator())
    and
    (select private.account_access_allowed())
);

commit;