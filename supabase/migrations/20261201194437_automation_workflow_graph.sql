begin;

-- =====================================================
-- WORKFLOW GRAPH VALIDATION
-- =====================================================

create function private.automation_validate_graph(
    p_version_id uuid
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
    v_start_id uuid;
    v_step_count integer;
    v_reachable_count integer;
    v_step record;
    v_edge_count integer;
    v_branches text[];
    v_cycle boolean;
begin
    select count(*)
    into v_step_count
    from public.automation_steps
    where version_id = p_version_id;

    if v_step_count not between 2 and 100 then
        raise exception 'Workflow requires between 2 and 100 steps';
    end if;

    select id into v_start_id
    from public.automation_steps
    where version_id = p_version_id
      and step_type = 'start';

    if v_start_id is null then
        raise exception 'Workflow start step missing';
    end if;

    if not exists (
        select 1
        from public.automation_steps
        where version_id = p_version_id
          and step_type = 'end'
    ) then
        raise exception 'Workflow end step missing';
    end if;

    if exists (
        select 1
        from public.automation_step_edges
        where version_id = p_version_id
          and target_step_id = v_start_id
    ) then
        raise exception 'Start step cannot have incoming edges';
    end if;

    if (
        select count(*)
        from public.automation_triggers
        where version_id = p_version_id
    ) not between 1 and 10 then
        raise exception 'Workflow requires between 1 and 10 triggers';
    end if;

    if not exists (
        select 1
        from public.automation_triggers
        where version_id = p_version_id
          and enabled
    ) then
        raise exception 'Workflow requires an enabled trigger';
    end if;

    for v_step in
        select *
        from public.automation_steps
        where version_id = p_version_id
    loop
        select
            count(*),
            coalesce(
                array_agg(branch_key order by branch_key),
                array[]::text[]
            )
        into v_edge_count, v_branches
        from public.automation_step_edges
        where version_id = p_version_id
          and source_step_id = v_step.id;

        if v_step.step_type = 'end' then
            if v_edge_count <> 0 then
                raise exception 'End steps cannot have outgoing edges';
            end if;

        elsif v_step.step_type = 'condition' then
            if v_branches <> array['false', 'true']::text[] then
                raise exception 'Condition requires true and false branches';
            end if;

        else
            if v_branches <> array['next']::text[] then
                raise exception 'Step requires exactly one next branch';
            end if;
        end if;
    end loop;

    -- Deduplicated transitive closure avoids exponential
    -- path enumeration in branching workflow graphs.

    with recursive reach(source_id, target_id) as (
        select source_step_id, target_step_id
        from public.automation_step_edges
        where version_id = p_version_id

        union

        select r.source_id, e.target_step_id
        from reach r
        join public.automation_step_edges e
          on e.source_step_id = r.target_id
         and e.version_id = p_version_id
    )
    select exists (
        select 1
        from reach
        where source_id = target_id
    )
    into v_cycle;

    if v_cycle then
        raise exception 'Workflow cycles are not permitted';
    end if;

    with recursive reachable(step_id) as (
        select v_start_id

        union

        select e.target_step_id
        from reachable r
        join public.automation_step_edges e
          on e.source_step_id = r.step_id
         and e.version_id = p_version_id
    )
    select count(*)
    into v_reachable_count
    from reachable;

    if v_reachable_count <> v_step_count then
        raise exception 'Workflow contains unreachable steps';
    end if;
end;
$$;

-- =====================================================
-- ATOMIC DRAFT GRAPH REPLACEMENT
-- =====================================================

create function private.automation_save_graph(
    p_version_id uuid,
    p_expected_revision integer,
    p_steps jsonb,
    p_edges jsonb,
    p_triggers jsonb,
    p_change_summary text
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_workflow_id uuid;
    v_workflow_status text;
    v_version public.automation_workflow_versions%rowtype;
    v_item jsonb;
    v_source_id uuid;
    v_target_id uuid;
    v_revision integer;
begin
    perform private.automation_require_owner();

    if jsonb_typeof(p_steps) is distinct from 'array'
       or jsonb_typeof(p_edges) is distinct from 'array'
       or jsonb_typeof(p_triggers) is distinct from 'array'
    then
        raise exception 'Invalid workflow graph payload';
    end if;

    if jsonb_array_length(p_steps) not between 2 and 100
       or jsonb_array_length(p_edges) > 200
       or jsonb_array_length(p_triggers) not between 1 and 10
       or octet_length(p_steps::text) > 500000
       or octet_length(p_edges::text) > 100000
       or octet_length(p_triggers::text) > 100000
       or char_length(coalesce(p_change_summary, '')) > 2000
    then
        raise exception 'Workflow graph exceeds permitted limits';
    end if;

    select workflow_id into v_workflow_id
    from public.automation_workflow_versions
    where id = p_version_id;

    if not found then
        raise exception 'Workflow version unavailable';
    end if;

    select status into v_workflow_status
    from public.automation_workflows
    where id = v_workflow_id
    for update;

    if not found or v_workflow_status = 'archived' then
        raise exception 'Workflow unavailable';
    end if;

    select *
    into v_version
    from public.automation_workflow_versions
    where id = p_version_id
    for update;

    if not found
       or v_version.status <> 'draft'
       or p_expected_revision is distinct from v_version.revision
    then
        raise exception 'Workflow draft revision conflict';
    end if;

    delete from public.automation_step_edges
    where version_id = p_version_id;

    delete from public.automation_steps
    where version_id = p_version_id;

    delete from public.automation_triggers
    where version_id = p_version_id;

    for v_item in
        select value from jsonb_array_elements(p_steps)
    loop
        if jsonb_typeof(v_item) <> 'object'
           or v_item->>'key' is null
           or v_item->>'name' is null
           or v_item->>'type' is null
        then
            raise exception 'Invalid workflow step';
        end if;

        insert into public.automation_steps (
            version_id,
            step_key,
            name,
            step_type,
            configuration,
            position_x,
            position_y
        )
        values (
            p_version_id,
            v_item->>'key',
            btrim(v_item->>'name'),
            v_item->>'type',
            coalesce(
                v_item->'configuration',
                '{}'::jsonb
            ),
            coalesce(
                (v_item->>'x')::integer,
                0
            ),
            coalesce(
                (v_item->>'y')::integer,
                0
            )
        );
    end loop;

    for v_item in
        select value from jsonb_array_elements(p_edges)
    loop
        if jsonb_typeof(v_item) <> 'object' then
            raise exception 'Invalid workflow edge';
        end if;

        select id into v_source_id
        from public.automation_steps
        where version_id = p_version_id
          and step_key = v_item->>'source';

        select id into v_target_id
        from public.automation_steps
        where version_id = p_version_id
          and step_key = v_item->>'target';

        if v_source_id is null
           or v_target_id is null
        then
            raise exception 'Workflow edge references an unknown step';
        end if;

        insert into public.automation_step_edges (
            version_id,
            source_step_id,
            target_step_id,
            branch_key
        )
        values (
            p_version_id,
            v_source_id,
            v_target_id,
            coalesce(v_item->>'branch', 'next')
        );
    end loop;

    for v_item in
        select value from jsonb_array_elements(p_triggers)
    loop
        if jsonb_typeof(v_item) <> 'object'
           or v_item->>'type' is null
        then
            raise exception 'Invalid workflow trigger';
        end if;

        insert into public.automation_triggers (
            version_id,
            trigger_type,
            configuration,
            enabled
        )
        values (
            p_version_id,
            v_item->>'type',
            coalesce(
                v_item->'configuration',
                '{}'::jsonb
            ),
            coalesce(
                (v_item->>'enabled')::boolean,
                true
            )
        );
    end loop;

    perform private.automation_validate_graph(
        p_version_id
    );

    update public.automation_workflow_versions
    set revision = revision + 1,
        change_summary = nullif(
            btrim(p_change_summary),
            ''
        )
    where id = p_version_id
    returning revision into v_revision;

    perform private.automation_audit(
        v_workflow_id,
        null,
        'workflow_graph_saved',
        'workflow_version',
        p_version_id::text,
        jsonb_build_object(
            'revision', v_revision,
            'steps', jsonb_array_length(p_steps),
            'edges', jsonb_array_length(p_edges),
            'triggers', jsonb_array_length(p_triggers)
        )
    );

    return v_revision;
end;
$$;

-- =====================================================
-- CONFIGURATION PUBLICATION GATE
-- =====================================================

-- Additional executable step configurations will be
-- introduced with the condition and execution engine.
-- Until then, only start/end and manual triggers can
-- be published.

create function private.automation_validate_configuration(
    p_version_id uuid
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
    if exists (
        select 1
        from public.automation_steps
        where version_id = p_version_id
          and (
              step_type not in ('start', 'end')
              or configuration <> '{}'::jsonb
          )
    ) then
        raise exception 'Step configuration is not yet supported';
    end if;

    if exists (
        select 1
        from public.automation_triggers
        where version_id = p_version_id
          and (
              trigger_type <> 'manual'
              or configuration <> '{}'::jsonb
          )
    ) then
        raise exception 'Trigger configuration is not yet supported';
    end if;
end;
$$;

-- =====================================================
-- PUBLISH IMMUTABLE VERSION
-- =====================================================

create function private.automation_publish_version(
    p_version_id uuid,
    p_expected_revision integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_workflow_id uuid;
    v_workflow_status text;
    v_version public.automation_workflow_versions%rowtype;
begin
    perform private.automation_require_owner();

    select workflow_id into v_workflow_id
    from public.automation_workflow_versions
    where id = p_version_id;

    if not found then
        raise exception 'Workflow version unavailable';
    end if;

    select status into v_workflow_status
    from public.automation_workflows
    where id = v_workflow_id
    for update;

    if not found
       or v_workflow_status not in ('draft', 'paused')
    then
        raise exception 'Workflow must be draft or paused';
    end if;

    select *
    into v_version
    from public.automation_workflow_versions
    where id = p_version_id
    for update;

    if not found
       or v_version.status <> 'draft'
       or p_expected_revision is distinct from v_version.revision
    then
        raise exception 'Workflow draft revision conflict';
    end if;

    perform private.automation_validate_graph(
        p_version_id
    );

    perform private.automation_validate_configuration(
        p_version_id
    );

    update public.automation_workflow_versions
    set status = 'retired'
    where workflow_id = v_workflow_id
      and status = 'published';

    update public.automation_workflow_versions
    set status = 'published',
        published_at = now(),
        published_by = auth.uid()
    where id = p_version_id;

    update public.automation_workflows
    set status = 'paused',
        revision = revision + 1,
        updated_by = auth.uid()
    where id = v_workflow_id;

    perform private.automation_audit(
        v_workflow_id,
        null,
        'workflow_version_published',
        'workflow_version',
        p_version_id::text,
        jsonb_build_object(
            'version_number', v_version.version_number,
            'execution_activated', false
        )
    );
end;
$$;

-- =====================================================
-- PUBLIC RPC WRAPPERS
-- =====================================================

create function public.automation_save_graph(
    p_version_id uuid,
    p_expected_revision integer,
    p_steps jsonb,
    p_edges jsonb,
    p_triggers jsonb,
    p_change_summary text
)
returns integer
language sql
security invoker
set search_path = ''
as $$
    select private.automation_save_graph(
        p_version_id,
        p_expected_revision,
        p_steps,
        p_edges,
        p_triggers,
        p_change_summary
    );
$$;

create function public.automation_publish_version(
    p_version_id uuid,
    p_expected_revision integer
)
returns void
language sql
security invoker
set search_path = ''
as $$
    select private.automation_publish_version(
        p_version_id,
        p_expected_revision
    );
$$;

-- =====================================================
-- FUNCTION PERMISSIONS
-- =====================================================

revoke all on function
    private.automation_validate_graph(uuid)
from public, anon, authenticated, service_role;

revoke all on function
    private.automation_validate_configuration(uuid)
from public, anon, authenticated, service_role;

do $$
declare
    v_schema text;
    v_signature text;
begin
    foreach v_schema in array array['public', 'private']
    loop
        foreach v_signature in array array[
            'automation_save_graph(uuid,integer,jsonb,jsonb,jsonb,text)',
            'automation_publish_version(uuid,integer)'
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