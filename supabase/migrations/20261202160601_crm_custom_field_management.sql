begin;

create function private.crm_manage_custom_field(
    p_operation text,
    p_field_id uuid,
    p_expected_updated_at timestamptz,
    p_data jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_id uuid;
    v_key text;
    v_label text;
    v_type text;
    v_description text;
begin
    if auth.uid() is null
       or not coalesce(private.is_owner_administrator(), false)
       or not coalesce(private.account_access_allowed(), false)
    then
        raise exception 'Unauthorized'
            using errcode = '42501';
    end if;

    if p_data is null
       or jsonb_typeof(p_data) <> 'object'
       or octet_length(p_data::text) > 8192
    then
        raise exception 'Invalid field data'
            using errcode = '22023';
    end if;

    if p_operation = 'create' then
        v_key := lower(btrim(p_data->>'field_key'));
        v_label := btrim(p_data->>'label');
        v_type := p_data->>'field_type';
        v_description := nullif(
            btrim(p_data->>'description'),
            ''
        );

        if v_key is null
           or v_key !~ '^[a-z][a-z0-9_]{1,63}$'
           or v_label is null
           or char_length(v_label) not between 1 and 100
           or v_type is null
           or v_type not in (
               'text', 'number', 'date', 'boolean'
           )
           or char_length(v_description) > 500
        then
            raise exception 'Invalid field definition'
                using errcode = '22023';
        end if;

        insert into public.crm_custom_field_definitions (
            field_key,
            label,
            description,
            field_type,
            created_by
        )
        values (
            v_key,
            v_label,
            v_description,
            v_type,
            auth.uid()
        )
        returning id into v_id;

        return v_id;

    elsif p_operation in ('activate', 'deactivate') then

        update public.crm_custom_field_definitions
        set
            active = (p_operation = 'activate'),
            updated_at = clock_timestamp()
        where id = p_field_id
          and updated_at = p_expected_updated_at
        returning id into v_id;

        if v_id is null then
            raise exception 'Field changed or unavailable'
                using errcode = '40001';
        end if;

        return v_id;
    end if;

    raise exception 'Unsupported operation'
        using errcode = '22023';
end;
$$;

create function public.crm_manage_custom_field(
    p_operation text,
    p_field_id uuid,
    p_expected_updated_at timestamptz,
    p_data jsonb
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
    select private.crm_manage_custom_field(
        p_operation,
        p_field_id,
        p_expected_updated_at,
        p_data
    );
$$;

create function private.crm_manage_custom_field_value(
    p_operation text,
    p_contact_id uuid,
    p_field_id uuid,
    p_expected_updated_at timestamptz,
    p_value text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_field public.crm_custom_field_definitions%rowtype;
    v_contact_status text;
    v_existing_version timestamptz;
    v_exists boolean;
    v_text text;
    v_number numeric;
    v_date date;
    v_boolean boolean;
begin
    if auth.uid() is null
       or not coalesce(private.is_owner_administrator(), false)
       or not coalesce(private.account_access_allowed(), false)
    then
        raise exception 'Unauthorized'
            using errcode = '42501';
    end if;

    if p_operation is null
       or p_operation not in ('save', 'remove')
    then
        raise exception 'Unsupported operation'
            using errcode = '22023';
    end if;

    select *
    into v_field
    from public.crm_custom_field_definitions
    where id = p_field_id
    for share;

    if not found then
        raise exception 'Field unavailable'
            using errcode = '22023';
    end if;

    select status
    into v_contact_status
    from public.crm_contacts
    where id = p_contact_id
    for update;

    if not found
       or v_contact_status is distinct from 'active'
    then
        raise exception 'Contact unavailable'
            using errcode = '22023';
    end if;

    select updated_at
    into v_existing_version
    from public.crm_custom_field_values
    where contact_id = p_contact_id
      and field_id = p_field_id
    for update;

    v_exists := found;

    if v_exists then
        if v_existing_version
           is distinct from p_expected_updated_at
        then
            raise exception 'Value changed'
                using errcode = '40001';
        end if;
    elsif p_expected_updated_at is not null then
        raise exception 'Value no longer exists'
            using errcode = '40001';
    end if;

    if p_operation = 'remove' then

        delete from public.crm_custom_field_values
        where contact_id = p_contact_id
          and field_id = p_field_id;

        return true;
    end if;

    if not v_field.active then
        raise exception 'Field is inactive'
            using errcode = '22023';
    end if;

    if p_value is null
       or char_length(p_value) > 4000
    then
        raise exception 'Invalid value'
            using errcode = '22023';
    end if;

    case v_field.field_type
        when 'text' then
            v_text := p_value;

        when 'number' then
            if p_value !~ '^-?[0-9]{1,14}(\.[0-9]{1,6})?$'
            then
                raise exception 'Invalid number'
                    using errcode = '22023';
            end if;

            v_number := p_value::numeric;

        when 'date' then
            if p_value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
            then
                raise exception 'Invalid date'
                    using errcode = '22023';
            end if;

            v_date := p_value::date;

        when 'boolean' then
            if p_value not in ('true', 'false') then
                raise exception 'Invalid boolean'
                    using errcode = '22023';
            end if;

            v_boolean := p_value::boolean;

        else
            raise exception 'Unsupported field type'
                using errcode = '22023';
    end case;

    insert into public.crm_custom_field_values (
        contact_id,
        field_id,
        field_type,
        text_value,
        number_value,
        date_value,
        boolean_value,
        updated_by,
        updated_at
    )
    values (
        p_contact_id,
        p_field_id,
        v_field.field_type,
        v_text,
        v_number,
        v_date,
        v_boolean,
        auth.uid(),
        clock_timestamp()
    )
    on conflict (contact_id, field_id)
    do update set
        text_value = excluded.text_value,
        number_value = excluded.number_value,
        date_value = excluded.date_value,
        boolean_value = excluded.boolean_value,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at;

    return true;
end;
$$;

create function public.crm_manage_custom_field_value(
    p_operation text,
    p_contact_id uuid,
    p_field_id uuid,
    p_expected_updated_at timestamptz,
    p_value text
)
returns boolean
language sql
security invoker
set search_path = ''
as $$
    select private.crm_manage_custom_field_value(
        p_operation,
        p_contact_id,
        p_field_id,
        p_expected_updated_at,
        p_value
    );
$$;

revoke all on function
    private.crm_manage_custom_field(
        text, uuid, timestamptz, jsonb
    ),
    public.crm_manage_custom_field(
        text, uuid, timestamptz, jsonb
    ),
    private.crm_manage_custom_field_value(
        text, uuid, uuid, timestamptz, text
    ),
    public.crm_manage_custom_field_value(
        text, uuid, uuid, timestamptz, text
    )
from public, anon, authenticated, service_role;

grant execute on function
    private.crm_manage_custom_field(
        text, uuid, timestamptz, jsonb
    ),
    public.crm_manage_custom_field(
        text, uuid, timestamptz, jsonb
    ),
    private.crm_manage_custom_field_value(
        text, uuid, uuid, timestamptz, text
    ),
    public.crm_manage_custom_field_value(
        text, uuid, uuid, timestamptz, text
    )
to authenticated;

commit;