begin;

alter table public.agent_accounts
add column if not exists must_change_password boolean not null default true;

create table public.owner_administrators (
    user_id uuid primary key references auth.users(id),
    created_at timestamptz not null default now()
);

alter table public.owner_administrators enable row level security;

revoke all on public.owner_administrators from public, anon, authenticated;

create or replace function private.is_owner_administrator()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select auth.uid() is not null
    and exists (
        select 1
        from public.owner_administrators o
        join public.user_roles r on r.user_id = o.user_id
        join auth.users u on u.id = o.user_id
        where o.user_id = auth.uid()
          and r.role = 'admin'
          and u.email_confirmed_at is not null
          and coalesce(u.is_anonymous, false) = false
    );
$$;

create or replace function private.agent_can_access_client(target_client uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select auth.uid() is not null
    and exists (
        select 1
        from public.agent_accounts a
        join public.user_roles r on r.user_id = a.user_id
        join public.client_agent_assignments c
            on c.agent_slug = a.agent_slug
        join auth.users u on u.id = a.user_id
        where a.user_id = auth.uid()
          and a.active = true
          and a.must_change_password = false
          and r.role = 'agent'
          and c.user_id = target_client
          and u.email_confirmed_at is not null
          and coalesce(u.is_anonymous, false) = false
    );
$$;

revoke all on function private.is_owner_administrator()
from public, anon;

revoke all on function private.agent_can_access_client(uuid)
from public, anon;

grant usage on schema private to authenticated;

grant execute on function private.is_owner_administrator()
to authenticated;

grant execute on function private.agent_can_access_client(uuid)
to authenticated;

grant select on public.agent_accounts to authenticated;

create policy "Agents view own account mapping"
on public.agent_accounts
for select to authenticated
using (user_id = (select auth.uid()));

create policy "Agents view assigned clients"
on public.profiles
for select to authenticated
using (private.agent_can_access_client(id));

create policy "Agents view assigned client mappings"
on public.client_agent_assignments
for select to authenticated
using (private.agent_can_access_client(user_id));

create policy "Agents view assigned saved properties"
on public.saved_properties
for select to authenticated
using (private.agent_can_access_client(user_id));

create policy "Agents view assigned showing requests"
on public.showing_requests
for select to authenticated
using (private.agent_can_access_client(user_id));

create policy "Agents view assigned journeys"
on public.client_journeys
for select to authenticated
using (private.agent_can_access_client(user_id));

create policy "Agents view assigned document metadata"
on public.client_documents
for select to authenticated
using (private.agent_can_access_client(user_id));

-- Private notes

create table public.client_private_notes (
    id uuid primary key default gen_random_uuid(),
    client_id uuid not null references auth.users(id),
    author_id uuid not null default auth.uid()
        references auth.users(id),
    title text not null check (
        char_length(trim(title)) between 1 and 200
    ),
    body text not null check (
        char_length(trim(body)) between 1 and 10000
    ),
    category text not null default 'general'
        check (category in (
            'general',
            'financing',
            'property_preferences',
            'negotiations',
            'follow_up'
        )),
    pinned boolean not null default false,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.client_private_notes enable row level security;

revoke all on public.client_private_notes
from public, anon, authenticated;

grant select, delete on public.client_private_notes
to authenticated;

grant insert (client_id, title, body, category, pinned)
on public.client_private_notes to authenticated;

grant update (title, body, category, pinned)
on public.client_private_notes to authenticated;

create policy "Private notes authorized readers"
on public.client_private_notes
for select to authenticated
using (
    (select private.is_owner_administrator())
    or (
        author_id = (select auth.uid())
        and private.agent_can_access_client(client_id)
    )
);

create policy "Private notes authorized creation"
on public.client_private_notes
for insert to authenticated
with check (
    author_id = (select auth.uid())
    and (
        (select private.is_owner_administrator())
        or private.agent_can_access_client(client_id)
    )
);

create policy "Private notes authorized editing"
on public.client_private_notes
for update to authenticated
using (
    (select private.is_owner_administrator())
    or (
        author_id = (select auth.uid())
        and private.agent_can_access_client(client_id)
    )
)
with check (
    (select private.is_owner_administrator())
    or (
        author_id = (select auth.uid())
        and private.agent_can_access_client(client_id)
    )
);

create policy "Private notes authorized deletion"
on public.client_private_notes
for delete to authenticated
using (
    (select private.is_owner_administrator())
    or (
        author_id = (select auth.uid())
        and private.agent_can_access_client(client_id)
    )
);

create index client_private_notes_client_idx
on public.client_private_notes(client_id, created_at desc);

-- Shared property records

create table public.client_properties (
    id uuid primary key default gen_random_uuid(),
    client_id uuid not null references auth.users(id),
    created_by uuid not null default auth.uid()
        references auth.users(id),
    source text not null default 'manual'
        check (source in ('manual', 'website')),
    listing_id text,
    street_address text not null
        check (char_length(trim(street_address)) between 1 and 300),
    unit text,
    city text not null
        check (char_length(trim(city)) between 1 and 100),
    state text not null
        check (state ~ '^[A-Z]{2}$'),
    postal_code text not null
        check (postal_code ~ '^[0-9]{5}(-[0-9]{4})?$'),
    property_type text not null default 'single_family'
        check (property_type in (
            'single_family', 'condo', 'townhouse',
            'land', 'commercial', 'other'
        )),
    purpose text not null default 'selling'
        check (purpose in ('buying', 'selling', 'owned')),
    estimated_value numeric(14,2)
        check (estimated_value >= 0),
    notes text check (char_length(notes) <= 10000),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    check (source <> 'website' or listing_id is not null)
);

alter table public.client_properties enable row level security;

revoke all on public.client_properties
from public, anon, authenticated;

grant select on public.client_properties to authenticated;

grant insert (
    client_id, source, listing_id, street_address,
    unit, city, state, postal_code, property_type,
    purpose, estimated_value, notes
) on public.client_properties to authenticated;

grant update (
    street_address, unit, city, state, postal_code,
    property_type, purpose, estimated_value, notes
) on public.client_properties to authenticated;

create policy "Authorized staff view client properties"
on public.client_properties
for select to authenticated
using (
    (select private.is_owner_administrator())
    or private.agent_can_access_client(client_id)
);

create policy "Authorized staff create client properties"
on public.client_properties
for insert to authenticated
with check (
    created_by = (select auth.uid())
    and (
        (select private.is_owner_administrator())
        or private.agent_can_access_client(client_id)
    )
);

create policy "Authorized staff update client properties"
on public.client_properties
for update to authenticated
using (
    (select private.is_owner_administrator())
    or private.agent_can_access_client(client_id)
)
with check (
    (select private.is_owner_administrator())
    or private.agent_can_access_client(client_id)
);

create index client_properties_client_idx
on public.client_properties(client_id);

create or replace function private.set_staff_record_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

revoke all on function private.set_staff_record_updated_at()
from public, anon, authenticated;

create trigger update_private_note_timestamp
before update on public.client_private_notes
for each row execute function private.set_staff_record_updated_at();

create trigger update_client_property_timestamp
before update on public.client_properties
for each row execute function private.set_staff_record_updated_at();

commit;