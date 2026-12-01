begin;

create function private.communication_add_manual_suppression(
    p_channel text,
    p_destination text,
    p_scope text,
    p_note text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_destination text;
    v_id uuid;
begin
    perform private.communication_require_owner();

    if p_channel is null
       or p_channel not in ('email', 'sms')
       or p_scope is null
       or p_scope not in ('all', 'marketing')
       or p_note is null
       or char_length(btrim(p_note)) not between 3 and 500
    then
        raise exception 'Invalid suppression request';
    end if;

    v_destination :=
        private.communication_normalize_destination(
            p_channel,
            p_destination
        );

    if v_destination is null then
        raise exception 'Invalid destination';
    end if;

    perform pg_advisory_xact_lock(
        hashtextextended(
            p_channel || ':' || v_destination,
            0
        )
    );

    select id into v_id
    from public.communication_suppressions
    where channel = p_channel
      and destination = v_destination
      and scope = p_scope
      and reason = 'manual'
      and active;

    if v_id is not null then
        return v_id;
    end if;

    insert into public.communication_suppressions (
        channel,
        destination,
        scope,
        reason,
        source,
        active
    )
    values (
        p_channel,
        v_destination,
        p_scope,
        'manual',
        'owner_manual',
        true
    )
    returning id into v_id;

    -- Cancel eligibility for pending deliveries.
    -- Processing attempts are handled by worker preflight.

    with blocked as (
        update public.communication_queue q
        set status = 'blocked',
            last_error = 'manual_suppression',
            completed_at = now()
        from public.communication_records r
        where r.id = q.communication_id
          and r.direction = 'outbound'
          and r.channel = p_channel
          and r.recipient_address = v_destination
          and (
              p_scope = 'all'
              or r.purpose = 'marketing'
          )
          and q.status in ('pending', 'retry')
        returning q.communication_id
    )
    update public.communication_records r
    set status = 'suppressed',
        error_code = 'manual_suppression'
    where r.id in (
        select communication_id from blocked
    )
      and r.status = 'queued';

    perform private.communication_audit(
        'manual_suppression_created',
        'communication_suppression',
        v_id::text,
        null,
        null,
        jsonb_build_object(
            'channel', p_channel,
            'scope', p_scope,
            'note', btrim(p_note)
        )
    );

    return v_id;
end;
$$;

create function public.communication_add_manual_suppression(
    p_channel text,
    p_destination text,
    p_scope text,
    p_note text
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
    select private.communication_add_manual_suppression(
        p_channel,
        p_destination,
        p_scope,
        p_note
    );
$$;

create function private.communication_lift_manual_suppression(
    p_suppression_id uuid,
    p_note text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_record public.communication_suppressions%rowtype;
begin
    perform private.communication_require_owner();

    if p_suppression_id is null
       or p_note is null
       or char_length(btrim(p_note)) not between 10 and 500
    then
        raise exception 'Invalid suppression review';
    end if;

    select * into v_record
    from public.communication_suppressions
    where id = p_suppression_id;

    if not found then
        raise exception 'Suppression not found';
    end if;

    perform pg_advisory_xact_lock(
        hashtextextended(
            v_record.channel || ':' || v_record.destination,
            0
        )
    );

    select * into v_record
    from public.communication_suppressions
    where id = p_suppression_id
    for update;

    if not found
       or v_record.reason <> 'manual'
       or v_record.source <> 'owner_manual'
       or not v_record.active
    then
        raise exception 'Suppression cannot be lifted';
    end if;

    update public.communication_suppressions
    set active = false,
        lifted_at = now(),
        lifted_by = auth.uid()
    where id = p_suppression_id;

    perform private.communication_audit(
        'manual_suppression_lifted',
        'communication_suppression',
        p_suppression_id::text,
        null,
        null,
        jsonb_build_object(
            'channel', v_record.channel,
            'scope', v_record.scope,
            'note', btrim(p_note)
        )
    );

    -- Do not restore consent, remove other restrictions,
    -- requeue blocked messages or enable outbound delivery.
end;
$$;

create function public.communication_lift_manual_suppression(
    p_suppression_id uuid,
    p_note text
)
returns void
language sql
security invoker
set search_path = ''
as $$
    select private.communication_lift_manual_suppression(
        p_suppression_id,
        p_note
    );
$$;

revoke all on function
    private.communication_add_manual_suppression(text,text,text,text)
    from public, anon, authenticated, service_role;

revoke all on function
    public.communication_add_manual_suppression(text,text,text,text)
    from public, anon, authenticated, service_role;

revoke all on function
    private.communication_lift_manual_suppression(uuid,text)
    from public, anon, authenticated, service_role;

revoke all on function
    public.communication_lift_manual_suppression(uuid,text)
    from public, anon, authenticated, service_role;

grant execute on function
    private.communication_add_manual_suppression(text,text,text,text)
    to authenticated;

grant execute on function
    public.communication_add_manual_suppression(text,text,text,text)
    to authenticated;

grant execute on function
    private.communication_lift_manual_suppression(uuid,text)
    to authenticated;

grant execute on function
    public.communication_lift_manual_suppression(uuid,text)
    to authenticated;

create index if not exists communication_suppression_review_idx
on public.communication_suppressions (
    active,
    channel,
    created_at desc
);

commit;