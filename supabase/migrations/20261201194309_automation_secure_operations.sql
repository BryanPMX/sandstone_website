begin;

-- =====================================================
-- OWNER AUTHORIZATION
-- =====================================================

create function private.automation_require_owner()
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
    if auth.uid() is null
       or not coalesce(
           private.is_owner_administrator(),
           false
       )
    then
        raise exception 'Automation access denied'
            using errcode = '42501';
    end if;
end;
$$;

-- =====================================================
-- INTERNAL AUDIT HELPER
-- =====================================================

create function private.automation_audit(
    p_workflow_id uuid,
    p_enrollment_id uuid,
    p_action text,
    p_entity_type text,
    p_entity_id text,
    p_details jsonb
)
returns void
language sql
security invoker
set search_path = ''
as $$
    insert into public.automation_audit_logs (
        actor_id,
        workflow_id,
        enrollment_id,
        action,
        entity_type,
        entity_id,
        details
    )
    values (
        auth.uid(),
        p_workflow_id,
        p_enrollment_id,
        p_action,
        p_entity_type,
        p_entity_id,
        coalesce(p_details, '{}'::jsonb)
    );
$$;

-- =====================================================
-- WORKFLOW METADATA REVISION
-- =====================================================

alter table public.automation_workflows
add column revision integer not null default 1
check (revision > 0);

-- =====================================================
-- CREATE WORKFLOW
-- =====================================================

create function private.automation_create_workflow(
    p_name text,
    p_description text,
    p_category text,
    p_allow_reenrollment boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_workflow_id uuid;
    v_version_id uuid;
    v_start_id uuid;
    v_end_id uuid;
begin
    perform private.automation_require_owner();

    if p_name is null
       or char_length(btrim(p_name)) not between 1 and 150
       or char_length(coalesce(p_description, '')) > 5000
       or p_category is null
       or p_category not in (
           'general',
           'lead_nurture',
           'client_follow_up',
           'transaction',
           'marketing',
           'internal'
       )
       or p_allow_reenrollment is null
    then
        raise exception 'Invalid workflow information';
    end if;

    insert into public.automation_workflows (
        name,
        description,
        category,
        allow_reenrollment,
        created_by,
        updated_by
    )
    values (
        btrim(p_name),
        nullif(btrim(p_description), ''),
        p_category,
        p_allow_reenrollment,
        auth.uid(),
        auth.uid()
    )
    returning id into v_workflow_id;

    insert into public.automation_workflow_versions (
        workflow_id,
        version_number,
        created_by
    )
    values (
        v_workflow_id,
        1,
        auth.uid()
    )
    returning id into v_version_id;

    insert into public.automation_triggers (
        version_id,
        trigger_type,
        configuration
    )
    values (
        v_version_id,
        'manual',
        '{}'::jsonb
    );

    insert into public.automation_steps (
        version_id,
        step_key,
        name,
        step_type,
        position_x,
        position_y
    )
    values (
        v_version_id,
        'start',
        'Start',
        'start',
        0,
        0
    )
    returning id into v_start_id;

    insert into public.automation_steps (
        version_id,
        step_key,
        name,
        step_type,
        position_x,
        position_y
    )
    values (
        v_version_id,
        'end',
        'End',
        'end',
        0,
        180
    )
    returning id into v_end_id;

    insert into public.automation_step_edges (
        version_id,
        source_step_id,
        target_step_id,
        branch_key
    )
    values (
        v_version_id,
        v_start_id,
        v_end_id,
        'next'
    );

    perform private.automation_audit(
        v_workflow_id,
        null,
        'workflow_created',
        'workflow',
        v_workflow_id::text,
        jsonb_build_object(
            'version_id', v_version_id,
            'version_number', 1
        )
    );

    return v_workflow_id;
end;
$$;

-- =====================================================
-- UPDATE WORKFLOW METADATA
-- =====================================================

create function private.automation_update_workflow(
    p_workflow_id uuid,
    p_expected_revision integer,
    p_name text,
    p_description text,
    p_category text,
    p_allow_reenrollment boolean
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_workflow public.automation_workflows%rowtype;
    v_revision integer;
begin
    perform private.automation_require_owner();

    if p_workflow_id is null
       or p_expected_revision is null
       or p_expected_revision < 1
       or p_name is null
       or char_length(btrim(p_name)) not between 1 and 150
       or char_length(coalesce(p_description, '')) > 5000
       or p_category is null
       or p_category not in (
           'general',
           'lead_nurture',
           'client_follow_up',
           'transaction',
           'marketing',
           'internal'
       )
       or p_allow_reenrollment is null
    then
        raise exception 'Invalid workflow information';
    end if;

    select *
    into v_workflow
    from public.automation_workflows
    where id = p_workflow_id
    for update;

    if not found
       or v_workflow.status not in ('draft', 'paused')
    then
        raise exception 'Workflow cannot be edited';
    end if;

    if v_workflow.revision <> p_expected_revision then
        raise exception 'Workflow revision conflict';
    end if;

    update public.automation_workflows
    set name = btrim(p_name),
        description = nullif(btrim(p_description), ''),
        category = p_category,
        allow_reenrollment = p_allow_reenrollment,
        updated_by = auth.uid(),
        revision = revision + 1
    where id = p_workflow_id
    returning revision into v_revision;

    perform private.automation_audit(
        p_workflow_id,
        null,
        'workflow_metadata_updated',
        'workflow',
        p_workflow_id::text,
        jsonb_build_object(
            'revision', v_revision
        )
    );

    return v_revision;
end;
$$;

-- =====================================================
-- CREATE NEW DRAFT VERSION
-- =====================================================

create function private.automation_create_draft_version(
    p_workflow_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_workflow public.automation_workflows%rowtype;
    v_source_id uuid;
    v_draft_id uuid;
    v_next_version integer;
begin
    perform private.automation_require_owner();

    select *
    into v_workflow
    from public.automation_workflows
    where id = p_workflow_id
    for update;

    if not found or v_workflow.status = 'archived' then
        raise exception 'Workflow unavailable';
    end if;

    select id into v_draft_id
    from public.automation_workflow_versions
    where workflow_id = p_workflow_id
      and status = 'draft';

    if found then
        return v_draft_id;
    end if;

    select id into v_source_id
    from public.automation_workflow_versions
    where workflow_id = p_workflow_id
      and status in ('published', 'retired')
    order by version_number desc
    limit 1;

    if v_source_id is null then
        raise exception 'Source workflow version unavailable';
    end if;

    select coalesce(max(version_number), 0) + 1
    into v_next_version
    from public.automation_workflow_versions
    where workflow_id = p_workflow_id;

    insert into public.automation_workflow_versions (
        workflow_id,
        version_number,
        created_by
    )
    values (
        p_workflow_id,
        v_next_version,
        auth.uid()
    )
    returning id into v_draft_id;

    insert into public.automation_triggers (
        version_id,
        trigger_type,
        configuration,
        enabled
    )
    select
        v_draft_id,
        trigger_type,
        configuration,
        enabled
    from public.automation_triggers
    where version_id = v_source_id;

    insert into public.automation_steps (
        version_id,
        step_key,
        name,
        step_type,
        configuration,
        position_x,
        position_y
    )
    select
        v_draft_id,
        step_key,
        name,
        step_type,
        configuration,
        position_x,
        position_y
    from public.automation_steps
    where version_id = v_source_id;

    insert into public.automation_step_edges (
        version_id,
        source_step_id,
        target_step_id,
        branch_key
    )
    select
        v_draft_id,
        new_source.id,
        new_target.id,
        edge.branch_key
    from public.automation_step_edges edge
    join public.automation_steps old_source
        on old_source.id = edge.source_step_id
       and old_source.version_id = v_source_id
    join public.automation_steps old_target
        on old_target.id = edge.target_step_id
       and old_target.version_id = v_source_id
    join public.automation_steps new_source
        on new_source.version_id = v_draft_id
       and new_source.step_key = old_source.step_key
    join public.automation_steps new_target
        on new_target.version_id = v_draft_id
       and new_target.step_key = old_target.step_key
    where edge.version_id = v_source_id;

    perform private.automation_audit(
        p_workflow_id,
        null,
        'draft_version_created',
        'workflow_version',
        v_draft_id::text,
        jsonb_build_object(
            'source_version_id', v_source_id,
            'version_number', v_next_version
        )
    );

    return v_draft_id;
end;
$$;

-- =====================================================
-- PAUSE WORKFLOW
-- =====================================================

create function private.automation_pause_workflow(
    p_workflow_id uuid,
    p_expected_revision integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_workflow public.automation_workflows%rowtype;
begin
    perform private.automation_require_owner();

    select *
    into v_workflow
    from public.automation_workflows
    where id = p_workflow_id
    for update;

    if not found
       or v_workflow.status <> 'active'
       or p_expected_revision is distinct from v_workflow.revision
    then
        raise exception 'Workflow cannot be paused';
    end if;

    if exists (
        select 1
        from public.automation_jobs j
        join public.automation_enrollments e
            on e.id = j.enrollment_id
        where e.workflow_id = p_workflow_id
          and j.status = 'processing'
    ) then
        raise exception 'Workflow has processing jobs';
    end if;

    update public.automation_workflows
    set status = 'paused',
        updated_by = auth.uid(),
        revision = revision + 1
    where id = p_workflow_id;

    update public.automation_enrollments
    set status = 'paused'
    where workflow_id = p_workflow_id
      and status in ('pending', 'running', 'waiting');

    perform private.automation_audit(
        p_workflow_id,
        null,
        'workflow_paused',
        'workflow',
        p_workflow_id::text,
        '{}'::jsonb
    );
end;
$$;

-- =====================================================
-- ARCHIVE WORKFLOW
-- =====================================================

create function private.automation_archive_workflow(
    p_workflow_id uuid,
    p_expected_revision integer,
    p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_workflow public.automation_workflows%rowtype;
begin
    perform private.automation_require_owner();

    if p_reason is null
       or char_length(btrim(p_reason)) not between 3 and 500
    then
        raise exception 'Archive reason required';
    end if;

    select *
    into v_workflow
    from public.automation_workflows
    where id = p_workflow_id
    for update;

    if not found
       or v_workflow.status not in ('draft', 'paused')
       or p_expected_revision is distinct from v_workflow.revision
    then
        raise exception 'Workflow cannot be archived';
    end if;

    if exists (
        select 1
        from public.automation_jobs j
        join public.automation_enrollments e
            on e.id = j.enrollment_id
        where e.workflow_id = p_workflow_id
          and j.status in ('processing', 'uncertain')
    ) then
        raise exception 'Workflow has unresolved execution jobs';
    end if;

    update public.automation_jobs j
    set status = 'cancelled',
        completed_at = now(),
        last_error_code = 'workflow_archived'
    from public.automation_enrollments e
    where e.id = j.enrollment_id
      and e.workflow_id = p_workflow_id
      and j.status in ('pending', 'retry');

    update public.automation_enrollments
    set status = 'cancelled',
        cancelled_at = now()
    where workflow_id = p_workflow_id
      and status in (
          'pending',
          'running',
          'waiting',
          'paused'
      );

    update public.automation_workflow_versions
    set status = 'retired'
    where workflow_id = p_workflow_id
      and status = 'published';

    update public.automation_workflows
    set status = 'archived',
        archived_at = now(),
        updated_by = auth.uid(),
        revision = revision + 1
    where id = p_workflow_id;

    perform private.automation_audit(
        p_workflow_id,
        null,
        'workflow_archived',
        'workflow',
        p_workflow_id::text,
        jsonb_build_object(
            'reason', btrim(p_reason)
        )
    );
end;
$$;

-- =====================================================
-- PUBLIC RPC WRAPPERS
-- =====================================================

create function public.automation_create_workflow(
    p_name text,
    p_description text,
    p_category text,
    p_allow_reenrollment boolean
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
    select private.automation_create_workflow(
        p_name,
        p_description,
        p_category,
        p_allow_reenrollment
    );
$$;

create function public.automation_update_workflow(
    p_workflow_id uuid,
    p_expected_revision integer,
    p_name text,
    p_description text,
    p_category text,
    p_allow_reenrollment boolean
)
returns integer
language sql
security invoker
set search_path = ''
as $$
    select private.automation_update_workflow(
        p_workflow_id,
        p_expected_revision,
        p_name,
        p_description,
        p_category,
        p_allow_reenrollment
    );
$$;

create function public.automation_create_draft_version(
    p_workflow_id uuid
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
    select private.automation_create_draft_version(
        p_workflow_id
    );
$$;

create function public.automation_pause_workflow(
    p_workflow_id uuid,
    p_expected_revision integer
)
returns void
language sql
security invoker
set search_path = ''
as $$
    select private.automation_pause_workflow(
        p_workflow_id,
        p_expected_revision
    );
$$;

create function public.automation_archive_workflow(
    p_workflow_id uuid,
    p_expected_revision integer,
    p_reason text
)
returns void
language sql
security invoker
set search_path = ''
as $$
    select private.automation_archive_workflow(
        p_workflow_id,
        p_expected_revision,
        p_reason
    );
$$;

-- =====================================================
-- FUNCTION PERMISSIONS
-- =====================================================

revoke all on function
    private.automation_require_owner()
from public, anon, authenticated, service_role;

revoke all on function
    private.automation_audit(uuid,uuid,text,text,text,jsonb)
from public, anon, authenticated, service_role;

do $$
declare
    v_schema text;
    v_signature text;
begin
    foreach v_schema in array array['public', 'private']
    loop
        foreach v_signature in array array[
            'automation_create_workflow(text,text,text,boolean)',
            'automation_update_workflow(uuid,integer,text,text,text,boolean)',
            'automation_create_draft_version(uuid)',
            'automation_pause_workflow(uuid,integer)',
            'automation_archive_workflow(uuid,integer,text)'
        ]
        loop
            execute format(
                'revoke all on function %I.%s from public, anon, authenticated, service_role',
                v_schema,
                v_signature
            );

            execute format(
                'grant execute on function %I.%s to authenticated',
                v_schema,
                v_signature
            );
        end loop;
    end loop;
end;
$$;

commit;