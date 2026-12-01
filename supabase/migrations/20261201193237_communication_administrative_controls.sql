begin;

create or replace function private.communication_update_safe_settings(
    p_hourly_limit integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_previous integer;
begin
    perform private.communication_require_owner();

    if p_hourly_limit is null
       or p_hourly_limit < 1
       or p_hourly_limit > 10000 then
        raise exception 'Invalid hourly communication limit';
    end if;

    select hourly_limit
      into v_previous
      from public.communication_settings
     where id = 1
       for update;

    if not found then
        raise exception 'Communication settings unavailable';
    end if;

    update public.communication_settings
       set hourly_limit = p_hourly_limit,
           updated_by = auth.uid(),
           updated_at = clock_timestamp()
     where id = 1;

    perform private.communication_audit(
        'communication_settings_updated',
        'communication_settings',
        '1',
        null,
        null,
        jsonb_build_object(
            'previous_hourly_limit', v_previous,
            'hourly_limit', p_hourly_limit
        )
    );
end;
$$;

create or replace function public.communication_update_safe_settings(
    p_hourly_limit integer
)
returns void
language sql
security invoker
set search_path = ''
as $$
    select private.communication_update_safe_settings(
        p_hourly_limit
    );
$$;

create or replace function private.communication_emergency_shutdown()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_previous jsonb;
begin
    perform private.communication_require_owner();

    perform pg_advisory_xact_lock(826105, 1);

    select jsonb_build_object(
        'outbound_enabled', outbound_enabled,
        'email_enabled', email_enabled,
        'sms_enabled', sms_enabled,
        'marketing_enabled', marketing_enabled,
        'development_mode', development_mode
    )
      into v_previous
      from public.communication_settings
     where id = 1
       for update;

    if not found then
        raise exception 'Communication settings unavailable';
    end if;

    update public.communication_settings
       set outbound_enabled = false,
           email_enabled = false,
           sms_enabled = false,
           marketing_enabled = false,
           development_mode = true,
           updated_by = auth.uid(),
           updated_at = clock_timestamp()
     where id = 1;

    update public.communication_channels
       set enabled = false,
           updated_at = clock_timestamp();

    perform private.communication_audit(
        'communication_emergency_shutdown',
        'communication_settings',
        '1',
        null,
        null,
        jsonb_build_object(
            'previous_settings', v_previous,
            'outbound_enabled', false,
            'development_mode', true
        )
    );
end;
$$;

create or replace function public.communication_emergency_shutdown()
returns void
language sql
security invoker
set search_path = ''
as $$
    select private.communication_emergency_shutdown();
$$;

revoke all on function
    private.communication_update_safe_settings(integer)
from public, anon, authenticated, service_role;

revoke all on function
    public.communication_update_safe_settings(integer)
from public, anon, authenticated, service_role;

revoke all on function
    private.communication_emergency_shutdown()
from public, anon, authenticated, service_role;

revoke all on function
    public.communication_emergency_shutdown()
from public, anon, authenticated, service_role;

grant execute on function
    private.communication_update_safe_settings(integer)
to authenticated;

grant execute on function
    public.communication_update_safe_settings(integer)
to authenticated;

grant execute on function
    private.communication_emergency_shutdown()
to authenticated;

grant execute on function
    public.communication_emergency_shutdown()
to authenticated;

commit;