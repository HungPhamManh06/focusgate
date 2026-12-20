begin;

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
    v_tz text;
    v_today date;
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

    select timezone into v_tz from public.profiles where id = v_uid;
    if v_tz is null or v_tz = '' then
        v_tz := 'UTC';
    end if;
    v_today := (now() at time zone v_tz)::date;
    if p_local_date <> v_today then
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
    v_tz text;
    v_today date;
    v_row public.energy_checkins%rowtype;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;
    if p_local_date is null then
        raise exception 'invalid_local_date' using errcode = '22023';
    end if;

    select timezone into v_tz from public.profiles where id = v_uid;
    if v_tz is null or v_tz = '' then
        v_tz := 'UTC';
    end if;
    v_today := (now() at time zone v_tz)::date;
    if p_local_date <> v_today then
        raise exception 'invalid_local_date' using errcode = '22023';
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

-- Server-backed bounded history read (RLS already restricts to owner).
create or replace function public.rpc_energy_checkin_history(
    p_days integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_tz text;
    v_today date;
    v_days integer := greatest(1, least(coalesce(p_days, 7), 30));
    v_cutoff date;
    v_rows jsonb;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;
    select timezone into v_tz from public.profiles where id = v_uid;
    if v_tz is null or v_tz = '' then v_tz := 'UTC'; end if;
    v_today := (now() at time zone v_tz)::date;
    v_cutoff := v_today - (v_days - 1);
    select coalesce(jsonb_agg(jsonb_build_object(
        'localDate', local_date,
        'energyLevel', energy_level
    ) order by local_date desc), '[]'::jsonb) into v_rows
      from public.energy_checkins
     where user_id = v_uid and local_date >= v_cutoff;
    return v_rows;
end;
$$;

revoke all on function public.rpc_energy_checkin_set(date, text) from public, anon;
revoke all on function public.rpc_energy_checkin_get(date) from public, anon;
revoke all on function public.rpc_energy_checkin_history(integer) from public, anon;
grant execute on function public.rpc_energy_checkin_set(date, text) to authenticated;
grant execute on function public.rpc_energy_checkin_get(date) to authenticated;
grant execute on function public.rpc_energy_checkin_history(integer) to authenticated;

commit;