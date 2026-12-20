-- =============================================================================
-- FocusGate – 0042 Energy check-ins (server-backed, timezone-aware daily)
-- =============================================================================

begin;

create table if not exists public.energy_checkins (
    id           uuid primary key default gen_random_uuid(),
    user_id      uuid not null references public.profiles (id) on delete cascade,
    local_date   date not null,
    energy_level text not null check (energy_level in ('high', 'medium', 'low')),
    created_at   timestamptz not null default now(),
    updated_at   timestamptz not null default now(),
    constraint energy_checkins_user_date_unique unique (user_id, local_date)
);

create index if not exists ix_energy_checkins_user_date
    on public.energy_checkins (user_id, local_date desc);

alter table public.energy_checkins enable row level security;

drop policy if exists energy_checkins_select on public.energy_checkins;
create policy energy_checkins_select on public.energy_checkins
    for select to authenticated using (user_id = auth.uid());

drop policy if exists energy_checkins_insert on public.energy_checkins;
create policy energy_checkins_insert on public.energy_checkins
    for insert to authenticated with check (user_id = auth.uid());

drop policy if exists energy_checkins_update on public.energy_checkins;
create policy energy_checkins_update on public.energy_checkins
    for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, update on public.energy_checkins to authenticated;
revoke delete on public.energy_checkins from authenticated;

-- Upsert RPC: authoritative daily record, updates existing row instead of duplicating.
create or replace function public.rpc_energy_checkin_set(
    p_local_date date,
    p_energy_level text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_row public.energy_checkins%rowtype;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;
    if p_energy_level not in ('high', 'medium', 'low') then
        raise exception 'invalid_energy_level' using errcode = '22023';
    end if;
    if p_local_date is null then
        raise exception 'invalid_local_date' using errcode = '22023';
    end if;

    insert into public.energy_checkins (user_id, local_date, energy_level)
    values (v_uid, p_local_date, p_energy_level)
    on conflict (user_id, local_date) do update
        set energy_level = excluded.energy_level,
            updated_at = now()
    returning * into v_row;

    return jsonb_build_object(
        'localDate', v_row.local_date,
        'energyLevel', v_row.energy_level,
        'updatedAtMs', (extract(epoch from v_row.updated_at) * 1000)::bigint
    );
end;
$$;

create or replace function public.rpc_energy_checkin_get(
    p_local_date date
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_row public.energy_checkins%rowtype;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;
    select * into v_row from public.energy_checkins
     where user_id = v_uid and local_date = p_local_date;
    if not found then
        return null;
    end if;
    return jsonb_build_object(
        'localDate', v_row.local_date,
        'energyLevel', v_row.energy_level,
        'updatedAtMs', (extract(epoch from v_row.updated_at) * 1000)::bigint
    );
end;
$$;

revoke all on function public.rpc_energy_checkin_set(date, text) from public, anon;
revoke all on function public.rpc_energy_checkin_get(date) from public, anon;
grant execute on function public.rpc_energy_checkin_set(date, text) to authenticated;
grant execute on function public.rpc_energy_checkin_get(date) to authenticated;

commit;