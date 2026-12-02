begin;

create function private.crm_prepare_bulk_archive(
    p_contact_ids uuid[],
    p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_request_id uuid;
    v_count integer;
    v_reason text;
begin
    if auth.uid() is null
       or not coalesce(private.is_owner_administrator(), false)
       or not coalesce(private.account_access_allowed(), false)
    then
        raise exception 'Unauthorized'
            using errcode = '42501';
    end if;

    if p_contact_ids is null
       or cardinality(p_contact_ids) not between 1 and 100
       or array_position(p_contact_ids, null) is not null
    then
        raise exception 'Select between 1 and 100 contacts'
            using errcode = '22023';
    end if;

    v_reason := btrim(p_reason);

    if v_reason is null
       or char_length(v_reason) not between 5 and 500
    then
        raise exception 'A valid reason is required'
            using errcode = '22023';
    end if;

    if (
        select count(distinct item)
        from unnest(p_contact_ids) as selected(item)
    ) <> cardinality(p_contact_ids)
    then
        raise exception 'Duplicate contact selection'
            using errcode = '22023';
    end if;

    -- Serialize request preparation by the current owner.

    perform pg_advisory_xact_lock(
        hashtextextended(
            'crm_bulk_prepare:' || auth.uid()::text,
            0
        )
    );

    if (
        select count(*)
        from private.crm_bulk_requests
        where requested_by = auth.uid()
          and status = 'draft'
    ) >= 25
    then
        raise exception 'Draft request limit reached'
            using errcode = '22023';
    end if;

    -- Lock selected records in a consistent order.

    perform id
    from public.crm_contacts
    where id = any(p_contact_ids)
    order by id
    for update;

    select count(*)
    into v_count
    from public.crm_contacts
    where id = any(p_contact_ids)
      and status in ('active', 'inactive')
      and updated_at is not null;

    if v_count <> cardinality(p_contact_ids) then
        raise exception 'One or more contacts are unavailable'
            using errcode = '40001';
    end if;

    insert into private.crm_bulk_requests (
        operation,
        status,
        parameters,
        requested_by
    )
    values (
        'archive',
        'draft',
        jsonb_build_object('reason', v_reason),
        auth.uid()
    )
    returning id into v_request_id;

    insert into private.crm_bulk_request_items (
        request_id,
        contact_id,
        expected_updated_at
    )
    select
        v_request_id,
        id,
        updated_at
    from public.crm_contacts
    where id = any(p_contact_ids);

    return v_request_id;
end;
$$;

create function public.crm_prepare_bulk_archive(
    p_contact_ids uuid[],
    p_reason text
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
    select private.crm_prepare_bulk_archive(
        p_contact_ids,
        p_reason
    );
$$;

-- Read-only request history.

create function private.crm_list_bulk_requests(
    p_page integer default 1
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_page integer;
    v_total bigint;
    v_records jsonb;
begin
    if auth.uid() is null
       or not coalesce(private.is_owner_administrator(), false)
       or not coalesce(private.account_access_allowed(), false)
    then
        raise exception 'Unauthorized'
            using errcode = '42501';
    end if;

    v_page := greatest(
        1,
        least(coalesce(p_page, 1), 10000)
    );

    select count(*)
    into v_total
    from private.crm_bulk_requests;

    select coalesce(
        jsonb_agg(
            to_jsonb(records)
            order by records.created_at desc, records.id desc
        ),
        '[]'::jsonb
    )
    into v_records
    from (
        select
            r.id,
            r.operation,
            r.status,
            r.revision::text as revision,
            r.parameters->>'reason' as reason,
            r.created_at,
            r.completed_at,
            (
                select count(*)
                from private.crm_bulk_request_items i
                where i.request_id = r.id
            ) as contact_count
        from private.crm_bulk_requests r
        order by r.created_at desc, r.id desc
        limit 25
        offset ((v_page - 1) * 25)
    ) records;

    return jsonb_build_object(
        'page', v_page,
        'total', v_total,
        'records', v_records
    );
end;
$$;

create function public.crm_list_bulk_requests(
    p_page integer default 1
)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
    select private.crm_list_bulk_requests(p_page);
$$;

-- Request detail and contact version review.

create function private.crm_get_bulk_request(
    p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_request private.crm_bulk_requests%rowtype;
    v_items jsonb;
begin
    if auth.uid() is null
       or not coalesce(private.is_owner_administrator(), false)
       or not coalesce(private.account_access_allowed(), false)
    then
        raise exception 'Unauthorized'
            using errcode = '42501';
    end if;

    select *
    into v_request
    from private.crm_bulk_requests
    where id = p_request_id;

    if not found then
        return null;
    end if;

    select coalesce(
        jsonb_agg(
            jsonb_build_object(
                'contact_id', i.contact_id,
                'first_name', c.first_name,
                'last_name', c.last_name,
                'contact_status', c.status,
                'item_status', i.status,
                'changed',
                    c.id is null
                    or c.updated_at is distinct from
                       i.expected_updated_at
            )
            order by i.contact_id
        ),
        '[]'::jsonb
    )
    into v_items
    from private.crm_bulk_request_items i
    left join public.crm_contacts c
        on c.id = i.contact_id
    where i.request_id = p_request_id;

    return jsonb_build_object(
        'id', v_request.id,
        'operation', v_request.operation,
        'status', v_request.status,
        'revision', v_request.revision::text,
        'reason', v_request.parameters->>'reason',
        'created_at', v_request.created_at,
        'items', v_items
    );
end;
$$;

create function public.crm_get_bulk_request(
    p_request_id uuid
)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
    select private.crm_get_bulk_request(p_request_id);
$$;

-- Cancel draft requests using revision protection.

create function private.crm_cancel_bulk_request(
    p_request_id uuid,
    p_expected_revision bigint
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_id uuid;
begin
    if auth.uid() is null
       or not coalesce(private.is_owner_administrator(), false)
       or not coalesce(private.account_access_allowed(), false)
    then
        raise exception 'Unauthorized'
            using errcode = '42501';
    end if;

    update private.crm_bulk_requests
    set
        status = 'cancelled',
        revision = revision + 1,
        completed_at = clock_timestamp()
    where id = p_request_id
      and status = 'draft'
      and revision = p_expected_revision
    returning id into v_id;

    if v_id is null then
        raise exception 'Request changed or unavailable'
            using errcode = '40001';
    end if;

    update private.crm_bulk_request_items
    set
        status = 'skipped',
        result_code = 'request_cancelled',
        processed_at = clock_timestamp()
    where request_id = p_request_id
      and status = 'pending';

    return true;
end;
$$;

create function public.crm_cancel_bulk_request(
    p_request_id uuid,
    p_expected_revision bigint
)
returns boolean
language sql
security invoker
set search_path = ''
as $$
    select private.crm_cancel_bulk_request(
        p_request_id,
        p_expected_revision
    );
$$;

revoke all on function
    private.crm_prepare_bulk_archive(uuid[], text),
    public.crm_prepare_bulk_archive(uuid[], text),
    private.crm_list_bulk_requests(integer),
    public.crm_list_bulk_requests(integer),
    private.crm_get_bulk_request(uuid),
    public.crm_get_bulk_request(uuid),
    private.crm_cancel_bulk_request(uuid, bigint),
    public.crm_cancel_bulk_request(uuid, bigint)
from public, anon, authenticated, service_role;

grant execute on function
    private.crm_prepare_bulk_archive(uuid[], text),
    public.crm_prepare_bulk_archive(uuid[], text),
    private.crm_list_bulk_requests(integer),
    public.crm_list_bulk_requests(integer),
    private.crm_get_bulk_request(uuid),
    public.crm_get_bulk_request(uuid),
    private.crm_cancel_bulk_request(uuid, bigint),
    public.crm_cancel_bulk_request(uuid, bigint)
to authenticated;

commit;