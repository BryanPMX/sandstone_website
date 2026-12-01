begin transaction read only;

select
    c.relname as table_name,
    c.relrowsecurity as rls_enabled,
    has_table_privilege('anon', c.oid, 'SELECT') as anonymous_read,
    has_table_privilege('authenticated', c.oid, 'INSERT') as direct_insert,
    has_table_privilege('authenticated', c.oid, 'UPDATE') as direct_update,
    has_table_privilege('authenticated', c.oid, 'DELETE') as direct_delete
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind = 'r'
  and c.relname like 'communication_%'
order by c.relname;

do $$
declare
    v_count integer;
begin
    select count(*) into v_count
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'r'
      and c.relname like 'communication_%';

    if v_count < 12 then
        raise exception 'Communication tables missing';
    end if;

    if exists (
        select 1
        from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public'
          and c.relkind = 'r'
          and c.relname like 'communication_%'
          and (
              not c.relrowsecurity
              or has_any_column_privilege('anon', c.oid, 'SELECT')
              or has_any_column_privilege('anon', c.oid, 'INSERT')
              or has_any_column_privilege('anon', c.oid, 'UPDATE')
              or has_table_privilege('anon', c.oid, 'DELETE')
              or has_any_column_privilege('authenticated', c.oid, 'INSERT')
              or has_any_column_privilege('authenticated', c.oid, 'UPDATE')
              or has_table_privilege('authenticated', c.oid, 'DELETE')
              or has_table_privilege('authenticated', c.oid, 'TRUNCATE')
          )
    ) then
        raise exception 'Communication table security failure';
    end if;

    raise notice 'PASS: communication table security';
end;
$$;

select
    n.nspname as schema_name,
    p.proname as function_name,
    p.prosecdef as security_definer,
    has_function_privilege('anon', p.oid, 'EXECUTE') as anonymous_access,
    has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_access,
    has_function_privilege('service_role', p.oid, 'EXECUTE') as service_access
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname in ('public', 'private')
  and p.proname like 'communication_%'
order by n.nspname, p.proname;

do $$
begin
    if exists (
        select 1
        from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
        where n.nspname in ('public', 'private')
          and p.proname like 'communication_%'
          and has_function_privilege('anon', p.oid, 'EXECUTE')
    ) then
        raise exception 'Anonymous communication function access';
    end if;

    if exists (
        select 1
        from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public'
          and p.proname like 'communication_%'
          and p.prosecdef
    ) then
        raise exception 'Exposed security definer function';
    end if;

    if exists (
        select 1
        from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
        where n.nspname in ('public', 'private')
          and p.proname like 'communication_%'
          and p.prosecdef
          and not exists (
              select 1
              from unnest(p.proconfig) as config(value)
              where config.value in ('search_path=""', 'search_path=')
          )
    ) then
        raise exception 'Unsafe security definer search path';
    end if;

    raise notice 'PASS: communication function security';
end;
$$;

do $$
declare
    v_function text;
    v_oid oid;
begin
    foreach v_function in array array[
        'communication_worker_claim_channel(text,text)',
        'communication_worker_preflight(uuid,uuid)',
        'communication_worker_finish(uuid,uuid,text,text,text)',
        'communication_worker_recover()',
        'communication_ingest_email_event(text,text,text,timestamp with time zone,jsonb)',
        'communication_reconcile_pending_email()'
    ]
    loop
        v_oid := to_regprocedure('public.' || v_function);

        if v_oid is null then
            raise exception 'Missing worker RPC: %', v_function;
        end if;

        if has_function_privilege('anon', v_oid, 'EXECUTE')
           or has_function_privilege('authenticated', v_oid, 'EXECUTE')
           or not has_function_privilege('service_role', v_oid, 'EXECUTE')
        then
            raise exception 'Incorrect worker RPC privileges: %', v_function;
        end if;
    end loop;

    raise notice 'PASS: worker and email webhook RPC isolation';
end;
$$;

do $$
begin
    if exists (
        select 1
        from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
        where n.nspname in ('public', 'private')
          and p.proname like 'communication_%'
          and (
              p.proname like '%worker_%'
              or p.proname like '%ingest_%'
              or p.proname like '%reconcile_%'
          )
          and has_function_privilege('authenticated', p.oid, 'EXECUTE')
    ) then
        raise exception 'Staff access to internal delivery operations';
    end if;

    raise notice 'PASS: internal delivery operation isolation';
end;
$$;

select
    tablename,
    policyname,
    roles,
    cmd,
    qual,
    with_check
from pg_policies
where schemaname = 'public'
  and tablename like 'communication_%'
order by tablename, policyname;

do $$
begin
    if has_any_column_privilege(
        'authenticated',
        'public.communication_events',
        'SELECT'
    ) then
        raise exception 'Provider event payload exposure';
    end if;

    if has_column_privilege(
        'authenticated',
        'public.communication_consents',
        'evidence',
        'SELECT'
    ) then
        raise exception 'Consent evidence exposure';
    end if;

    raise notice 'PASS: sensitive provider and consent data isolation';
end;
$$;

select
    outbound_enabled,
    email_enabled,
    sms_enabled,
    marketing_enabled,
    development_mode,
    hourly_limit
from public.communication_settings
where id = 1;

select channel, provider, enabled
from public.communication_channels
order by channel;

do $$
begin
    if not exists (
        select 1
        from public.communication_settings
        where id = 1
          and not outbound_enabled
          and not email_enabled
          and not sms_enabled
          and not marketing_enabled
          and development_mode
    ) then
        raise exception 'Unsafe communication development settings';
    end if;

    if exists (
        select 1
        from public.communication_channels
        where enabled
    ) then
        raise exception 'A communication channel is enabled';
    end if;

    raise notice 'PASS: outbound delivery safety defaults';
end;
$$;

select
    status,
    count(*) as record_count
from public.communication_records
group by status
order by status;

select
    status,
    count(*) as queue_count
from public.communication_queue
group by status
order by status;

set local role service_role;

do $$
begin
    if public.communication_worker_claim_channel(
        'phase5-security-review',
        'email'
    ) is not null then
        raise exception 'Disabled email worker claimed a message';
    end if;

    if public.communication_worker_claim_channel(
        'phase5-security-review',
        'sms'
    ) is not null then
        raise exception 'Disabled SMS worker claimed a message';
    end if;

    raise notice 'PASS: disabled workers cannot claim messages';
end;
$$;

reset role;

rollback;