begin;

-- =====================================================
-- GLOBAL AUTOMATION SAFETY SETTINGS
-- =====================================================

create table public.automation_settings (
    id integer primary key default 1 check (id = 1),

    execution_enabled boolean not null default false,
    marketing_enabled boolean not null default false,
    development_mode boolean not null default true,

    max_jobs_per_run integer not null default 25
        check (max_jobs_per_run between 1 and 100),

    hourly_execution_limit integer not null default 250
        check (hourly_execution_limit between 1 and 10000),

    updated_by uuid references auth.users(id) on delete set null,
    updated_at timestamptz not null default now()
);

insert into public.automation_settings (id)
values (1);

-- =====================================================
-- WORKFLOW DEFINITIONS
-- =====================================================

create table public.automation_workflows (
    id uuid primary key default gen_random_uuid(),

    name text not null
        check (char_length(btrim(name)) between 1 and 150),

    description text
        check (char_length(description) <= 5000),

    status text not null default 'draft'
        check (status in (
            'draft',
            'active',
            'paused',
            'archived'
        )),

    category text not null default 'general'
        check (category in (
            'general',
            'lead_nurture',
            'client_follow_up',
            'transaction',
            'marketing',
            'internal'
        )),

    allow_reenrollment boolean not null default false,

    created_by uuid references auth.users(id) on delete set null,
    updated_by uuid references auth.users(id) on delete set null,

    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    archived_at timestamptz
);

-- =====================================================
-- VERSIONED WORKFLOW DEFINITIONS
-- =====================================================

create table public.automation_workflow_versions (
    id uuid primary key default gen_random_uuid(),

    workflow_id uuid not null
        references public.automation_workflows(id)
        on delete restrict,

    version_number integer not null
        check (version_number > 0),

    status text not null default 'draft'
        check (status in (
            'draft',
            'published',
            'retired'
        )),

    revision integer not null default 1
        check (revision > 0),

    change_summary text
        check (char_length(change_summary) <= 2000),

    created_by uuid references auth.users(id) on delete set null,
    published_by uuid references auth.users(id) on delete set null,

    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    published_at timestamptz,

    unique (workflow_id, version_number),
    unique (workflow_id, id),

    check (
        status = 'draft'
        or published_at is not null
    )
);

create unique index automation_one_published_version_idx
on public.automation_workflow_versions (workflow_id)
where status = 'published';

create unique index automation_one_draft_version_idx
on public.automation_workflow_versions (workflow_id)
where status = 'draft';

-- =====================================================
-- WORKFLOW TRIGGERS
-- =====================================================

create table public.automation_triggers (
    id uuid primary key default gen_random_uuid(),

    version_id uuid not null
        references public.automation_workflow_versions(id)
        on delete restrict,

    trigger_type text not null
        check (trigger_type in (
            'manual',
            'contact_created',
            'contact_updated',
            'lead_created',
            'lead_status_changed',
            'transaction_status_changed',
            'scheduled',
            'segment_entered'
        )),

    configuration jsonb not null default '{}'::jsonb
        check (
            jsonb_typeof(configuration) = 'object'
            and octet_length(configuration::text) <= 32000
        ),

    enabled boolean not null default true,
    created_at timestamptz not null default now()
);

-- =====================================================
-- WORKFLOW GRAPH
-- =====================================================

create table public.automation_steps (
    id uuid primary key default gen_random_uuid(),

    version_id uuid not null
        references public.automation_workflow_versions(id)
        on delete restrict,

    step_key text not null
        check (
            step_key ~ '^[a-zA-Z0-9_-]{1,80}$'
        ),

    name text not null
        check (char_length(btrim(name)) between 1 and 150),

    step_type text not null
        check (step_type in (
            'start',
            'condition',
            'delay',
            'create_task',
            'send_email',
            'send_sms',
            'update_contact',
            'end'
        )),

    configuration jsonb not null default '{}'::jsonb
        check (
            jsonb_typeof(configuration) = 'object'
            and octet_length(configuration::text) <= 32000
        ),

    position_x integer not null default 0,
    position_y integer not null default 0,

    created_at timestamptz not null default now(),

    unique (version_id, step_key),
    unique (version_id, id)
);

create unique index automation_single_start_step_idx
on public.automation_steps (version_id)
where step_type = 'start';

create table public.automation_step_edges (
    id uuid primary key default gen_random_uuid(),

    version_id uuid not null
        references public.automation_workflow_versions(id)
        on delete restrict,

    source_step_id uuid not null,
    target_step_id uuid not null,

    branch_key text not null default 'next'
        check (branch_key in (
            'next',
            'true',
            'false',
            'success',
            'failure'
        )),

    created_at timestamptz not null default now(),

    foreign key (version_id, source_step_id)
        references public.automation_steps(version_id, id)
        on delete restrict,

    foreign key (version_id, target_step_id)
        references public.automation_steps(version_id, id)
        on delete restrict,

    unique (version_id, source_step_id, branch_key),

    check (source_step_id <> target_step_id)
);

-- =====================================================
-- CRM EVENT INBOX
-- =====================================================

create table public.automation_events (
    id uuid primary key default gen_random_uuid(),

    event_key text not null unique
        check (char_length(event_key) between 1 and 255),

    event_type text not null
        check (char_length(event_type) between 1 and 100),

    contact_id uuid
        references public.crm_contacts(id)
        on delete restrict,

    source_entity_type text,
    source_entity_id uuid,

    payload jsonb not null default '{}'::jsonb
        check (
            jsonb_typeof(payload) = 'object'
            and octet_length(payload::text) <= 64000
        ),

    status text not null default 'pending'
        check (status in (
            'pending',
            'processing',
            'processed',
            'ignored',
            'failed'
        )),

    occurred_at timestamptz not null default now(),
    processed_at timestamptz,
    error_code text,

    created_at timestamptz not null default now()
);

-- =====================================================
-- CONTACT ENROLLMENTS
-- =====================================================

create table public.automation_enrollments (
    id uuid primary key default gen_random_uuid(),

    workflow_id uuid not null
        references public.automation_workflows(id)
        on delete restrict,

    version_id uuid not null,

    contact_id uuid not null
        references public.crm_contacts(id)
        on delete restrict,

    trigger_event_id uuid
        references public.automation_events(id)
        on delete restrict,

    status text not null default 'pending'
        check (status in (
            'pending',
            'running',
            'waiting',
            'paused',
            'completed',
            'cancelled',
            'failed'
        )),

    idempotency_key text not null unique
        check (char_length(idempotency_key) between 1 and 255),

    enrolled_by uuid references auth.users(id) on delete set null,

    enrolled_at timestamptz not null default now(),
    started_at timestamptz,
    completed_at timestamptz,
    cancelled_at timestamptz,

    updated_at timestamptz not null default now(),

    foreign key (workflow_id, version_id)
        references public.automation_workflow_versions(workflow_id, id)
        on delete restrict,

    unique (id, version_id)
);

create unique index automation_active_enrollment_idx
on public.automation_enrollments (workflow_id, contact_id)
where status in (
    'pending',
    'running',
    'waiting',
    'paused'
);

-- =====================================================
-- SCHEDULED EXECUTION JOBS
-- =====================================================

create table public.automation_jobs (
    id uuid primary key default gen_random_uuid(),

    enrollment_id uuid not null,
    version_id uuid not null,
    step_id uuid not null,

    status text not null default 'pending'
        check (status in (
            'pending',
            'processing',
            'retry',
            'completed',
            'failed',
            'cancelled',
            'blocked',
            'uncertain'
        )),

    idempotency_key text not null unique
        check (char_length(idempotency_key) between 1 and 255),

    scheduled_at timestamptz not null default now(),
    next_attempt_at timestamptz not null default now(),

    attempt_count integer not null default 0
        check (attempt_count >= 0),

    max_attempts integer not null default 5
        check (max_attempts between 1 and 10),

    locked_at timestamptz,
    locked_by text,
    lock_token uuid,

    last_error_code text,

    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    completed_at timestamptz,

    foreign key (enrollment_id, version_id)
        references public.automation_enrollments(id, version_id)
        on delete restrict,

    foreign key (version_id, step_id)
        references public.automation_steps(version_id, id)
        on delete restrict,

    check (attempt_count <= max_attempts)
);

-- =====================================================
-- EXECUTION HISTORY
-- =====================================================

create table public.automation_executions (
    id uuid primary key default gen_random_uuid(),

    job_id uuid not null
        references public.automation_jobs(id)
        on delete restrict,

    attempt_number integer not null
        check (attempt_number > 0),

    status text not null default 'started'
        check (status in (
            'started',
            'succeeded',
            'failed',
            'retry',
            'blocked',
            'uncertain'
        )),

    communication_id uuid
        references public.communication_records(id)
        on delete restrict,

    result jsonb not null default '{}'::jsonb
        check (
            jsonb_typeof(result) = 'object'
            and octet_length(result::text) <= 32000
        ),

    error_code text,

    started_at timestamptz not null default now(),
    completed_at timestamptz,

    unique (job_id, attempt_number)
);

-- =====================================================
-- AUTOMATION AUDIT HISTORY
-- =====================================================

create table public.automation_audit_logs (
    id uuid primary key default gen_random_uuid(),

    actor_id uuid references auth.users(id) on delete set null,

    workflow_id uuid
        references public.automation_workflows(id)
        on delete restrict,

    enrollment_id uuid
        references public.automation_enrollments(id)
        on delete restrict,

    action text not null
        check (char_length(action) between 1 and 100),

    entity_type text not null,
    entity_id text,

    details jsonb not null default '{}'::jsonb
        check (
            jsonb_typeof(details) = 'object'
            and octet_length(details::text) <= 32000
        ),

    created_at timestamptz not null default now()
);

-- =====================================================
-- OPERATIONAL INDEXES
-- =====================================================

create index automation_workflows_status_idx
on public.automation_workflows (status, updated_at desc);

create index automation_triggers_type_idx
on public.automation_triggers (trigger_type, enabled);

create index automation_edges_target_idx
on public.automation_step_edges (version_id, target_step_id);

create index automation_events_pending_idx
on public.automation_events (occurred_at)
where status = 'pending';

create index automation_events_contact_idx
on public.automation_events (contact_id, occurred_at desc);

create index automation_enrollments_contact_idx
on public.automation_enrollments (contact_id, enrolled_at desc);

create index automation_enrollments_workflow_idx
on public.automation_enrollments (workflow_id, status);

create index automation_jobs_due_idx
on public.automation_jobs (next_attempt_at, scheduled_at)
where status in ('pending', 'retry');

create index automation_jobs_enrollment_idx
on public.automation_jobs (enrollment_id, status);

create index automation_jobs_expired_idx
on public.automation_jobs (locked_at)
where status = 'processing';

create index automation_executions_started_idx
on public.automation_executions (started_at desc);

create index automation_audit_workflow_idx
on public.automation_audit_logs (workflow_id, created_at desc);

-- =====================================================
-- UPDATED TIMESTAMP PROTECTION
-- =====================================================

create function private.automation_touch_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
    new.updated_at := now();
    return new;
end;
$$;

revoke all on function private.automation_touch_updated_at()
from public, anon, authenticated, service_role;

create trigger automation_settings_updated_at
before update on public.automation_settings
for each row
execute function private.automation_touch_updated_at();

create trigger automation_workflows_updated_at
before update on public.automation_workflows
for each row
execute function private.automation_touch_updated_at();

create trigger automation_versions_updated_at
before update on public.automation_workflow_versions
for each row
execute function private.automation_touch_updated_at();

create trigger automation_enrollments_updated_at
before update on public.automation_enrollments
for each row
execute function private.automation_touch_updated_at();

create trigger automation_jobs_updated_at
before update on public.automation_jobs
for each row
execute function private.automation_touch_updated_at();

-- =====================================================
-- PUBLISHED VERSION PROTECTION
-- =====================================================

create function private.automation_protect_version()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
    if tg_op = 'DELETE' then
        if old.status <> 'draft' then
            raise exception 'Published workflow history cannot be deleted';
        end if;

        return old;
    end if;

    if new.id is distinct from old.id
       or new.workflow_id is distinct from old.workflow_id
       or new.version_number is distinct from old.version_number
       or new.created_at is distinct from old.created_at
       or new.created_by is distinct from old.created_by
    then
        raise exception 'Workflow version identity cannot change';
    end if;

    if old.status = 'retired' then
        raise exception 'Retired workflow versions are immutable';
    end if;

    if old.status = 'published' then
        if new.status <> 'retired'
           or new.revision is distinct from old.revision
           or new.change_summary is distinct from old.change_summary
           or new.published_at is distinct from old.published_at
           or new.published_by is distinct from old.published_by
        then
            raise exception 'Published workflow versions are immutable';
        end if;
    end if;

    if old.status = 'draft'
       and new.status not in ('draft', 'published')
    then
        raise exception 'Invalid workflow version transition';
    end if;

    return new;
end;
$$;

revoke all on function private.automation_protect_version()
from public, anon, authenticated, service_role;

create trigger automation_version_protection
before update or delete
on public.automation_workflow_versions
for each row
execute function private.automation_protect_version();

create function private.automation_protect_graph()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
    v_version_id uuid;
    v_status text;
begin
    if tg_op = 'DELETE' then
        v_version_id := old.version_id;
    else
        v_version_id := new.version_id;
    end if;

    if tg_op = 'UPDATE' then
        if new.version_id is distinct from old.version_id then
            raise exception 'Workflow graph version cannot change';
        end if;
    end if;

    select status into v_status
    from public.automation_workflow_versions
    where id = v_version_id
    for update;

    if not found or v_status <> 'draft' then
        raise exception 'Only draft workflow graphs can be modified';
    end if;

    if tg_op = 'DELETE' then
        return old;
    end if;

    return new;
end;
$$;

revoke all on function private.automation_protect_graph()
from public, anon, authenticated, service_role;

create trigger automation_trigger_protection
before insert or update or delete
on public.automation_triggers
for each row
execute function private.automation_protect_graph();

create trigger automation_step_protection
before insert or update or delete
on public.automation_steps
for each row
execute function private.automation_protect_graph();

create trigger automation_edge_protection
before insert or update or delete
on public.automation_step_edges
for each row
execute function private.automation_protect_graph();

-- =====================================================
-- ROW LEVEL SECURITY AND EXPLICIT PRIVILEGES
-- =====================================================

do $$
declare
    v_table text;
begin
    foreach v_table in array array[
        'automation_settings',
        'automation_workflows',
        'automation_workflow_versions',
        'automation_triggers',
        'automation_steps',
        'automation_step_edges',
        'automation_events',
        'automation_enrollments',
        'automation_jobs',
        'automation_executions',
        'automation_audit_logs'
    ]
    loop
        execute format(
            'alter table public.%I enable row level security',
            v_table
        );

        execute format(
            'revoke all on table public.%I from public, anon, authenticated, service_role',
            v_table
        );

        execute format(
            'grant select on table public.%I to authenticated',
            v_table
        );

        execute format(
            'create policy automation_owner_read on public.%I
             for select to authenticated
             using ((select private.is_owner_administrator()))',
            v_table
        );
    end loop;
end;
$$;

-- Event payloads remain internal.
revoke select on public.automation_events from authenticated;

grant select (
    id,
    event_key,
    event_type,
    contact_id,
    source_entity_type,
    source_entity_id,
    status,
    occurred_at,
    processed_at,
    error_code,
    created_at
)
on public.automation_events
to authenticated;

-- Execution results remain internal.
revoke select on public.automation_executions from authenticated;

grant select (
    id,
    job_id,
    attempt_number,
    status,
    communication_id,
    error_code,
    started_at,
    completed_at
)
on public.automation_executions
to authenticated;

-- Lock tokens are internal worker credentials.
revoke select on public.automation_jobs from authenticated;

grant select (
    id,
    enrollment_id,
    version_id,
    step_id,
    status,
    scheduled_at,
    next_attempt_at,
    attempt_count,
    max_attempts,
    last_error_code,
    created_at,
    updated_at,
    completed_at
)
on public.automation_jobs
to authenticated;

-- Agent enrollment visibility is limited to assigned contacts.

create policy automation_agent_enrollment_read
on public.automation_enrollments
for select
to authenticated
using (
    private.communication_can_access_contact(contact_id)
);

-- No direct authenticated writes.
-- No service-role table access.
-- No scheduler or execution worker is installed.
-- Future operations must use restricted RPCs.

commit;