-- =============================================================================
-- FocusGate – 0047 Time Capsules (Lá thư tương lai)
--
-- Private, single-user letters that stay sealed until a local calendar date or
-- an amount of verified focus minutes is reached. The body is never returned by
-- the list RPC and direct table access is revoked: only rpc_open_time_capsule
-- can reveal a letter, after re-checking the unlock condition on the server.
-- =============================================================================

begin;

-- ------------------------------------------------------------ 1. time_capsules
create table if not exists public.time_capsules (
    id                    uuid primary key default gen_random_uuid(),
    user_id               uuid not null references public.profiles (id) on delete cascade,
    body                  text not null,
    unlock_kind           text not null check (unlock_kind in ('date', 'focus_minutes')),
    unlock_date           date,
    target_focus_minutes  integer,
    timezone              text not null,
    created_at            timestamptz not null default now(),
    opened_at             timestamptz,
    constraint time_capsules_body_length
        check (char_length(btrim(body)) between 20 and 1200),
    constraint time_capsules_timezone_nonempty
        check (char_length(btrim(timezone)) between 1 and 80),
    constraint time_capsules_unlock_shape check (
        (unlock_kind = 'date' and unlock_date is not null and target_focus_minutes is null)
        or
        (unlock_kind = 'focus_minutes' and unlock_date is null
            and target_focus_minutes between 30 and 5000)
    )
);

create index if not exists ix_time_capsules_user_created
    on public.time_capsules (user_id, created_at desc);

alter table public.time_capsules enable row level security;

-- No direct table privileges: letters are only reachable through the RPCs below.
revoke all on table public.time_capsules from public, anon, authenticated;

-- -------------------------------------------------------------- 2. create RPC
create or replace function public.rpc_create_time_capsule(
    p_body text,
    p_unlock_kind text,
    p_unlock_date date default null,
    p_target_focus_minutes integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_body text;
    v_tz text;
    v_today date;
    v_id uuid;
    v_created timestamptz;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    v_body := btrim(coalesce(p_body, ''));
    if char_length(v_body) < 20 or char_length(v_body) > 1200 then
        raise exception 'invalid_capsule_body' using errcode = '22023';
    end if;

    select nullif(btrim(timezone), '') into v_tz
      from public.profiles
     where id = v_uid;
    if v_tz is null or not exists (select 1 from pg_timezone_names where name = v_tz) then
        v_tz := 'UTC';
    end if;
    v_today := (now() at time zone v_tz)::date;

    if p_unlock_kind = 'date' then
        if p_target_focus_minutes is not null then
            raise exception 'invalid_unlock_condition' using errcode = '22023';
        end if;
        if p_unlock_date is null or p_unlock_date <= v_today or p_unlock_date > v_today + 730 then
            raise exception 'invalid_unlock_date' using errcode = '22023';
        end if;

        insert into public.time_capsules (
            user_id, body, unlock_kind, unlock_date, target_focus_minutes, timezone
        ) values (
            v_uid, v_body, 'date', p_unlock_date, null, v_tz
        )
        returning id, created_at into v_id, v_created;

        return jsonb_build_object(
            'id', v_id,
            'unlockKind', 'date',
            'unlockDate', p_unlock_date,
            'targetFocusMinutes', null,
            'currentFocusMinutes', null,
            'timezone', v_tz,
            'createdAt', v_created,
            'openedAt', null,
            'state', 'sealed'
        );
    elsif p_unlock_kind = 'focus_minutes' then
        if p_unlock_date is not null then
            raise exception 'invalid_unlock_condition' using errcode = '22023';
        end if;
        if p_target_focus_minutes is null
           or p_target_focus_minutes < 30
           or p_target_focus_minutes > 5000 then
            raise exception 'invalid_focus_target' using errcode = '22023';
        end if;

        insert into public.time_capsules (
            user_id, body, unlock_kind, unlock_date, target_focus_minutes, timezone
        ) values (
            v_uid, v_body, 'focus_minutes', null, p_target_focus_minutes, v_tz
        )
        returning id, created_at into v_id, v_created;

        return jsonb_build_object(
            'id', v_id,
            'unlockKind', 'focus_minutes',
            'unlockDate', null,
            'targetFocusMinutes', p_target_focus_minutes,
            'currentFocusMinutes', 0,
            'timezone', v_tz,
            'createdAt', v_created,
            'openedAt', null,
            'state', 'sealed'
        );
    else
        raise exception 'invalid_unlock_kind' using errcode = '22023';
    end if;
end;
$$;

-- ---------------------------------------------------------------- 3. list RPC
-- Returns metadata only. Deliberately omits `body` and `opened_at` content.
create or replace function public.rpc_list_time_capsules()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_items jsonb;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    select coalesce(jsonb_agg(item order by item_created desc), '[]'::jsonb)
      into v_items
      from (
        select
            tc.created_at as item_created,
            jsonb_build_object(
                'id', tc.id,
                'unlockKind', tc.unlock_kind,
                'unlockDate', tc.unlock_date,
                'targetFocusMinutes', tc.target_focus_minutes,
                'currentFocusMinutes',
                    case
                        when tc.unlock_kind = 'focus_minutes' then
                            least(
                                tc.target_focus_minutes,
                                coalesce((
                                    select sum(fs.credited_minutes)::integer
                                      from public.focus_sessions fs
                                     where fs.user_id = v_uid
                                       and fs.status = 'completed'
                                       and fs.is_valid
                                       and fs.started_at >= tc.created_at
                                ), 0)
                            )
                        else null
                    end,
                'timezone', tc.timezone,
                'createdAt', tc.created_at,
                'openedAt', tc.opened_at,
                'state',
                    case
                        when tc.opened_at is not null then 'opened'
                        when tc.unlock_kind = 'date'
                             and (now() at time zone tc.timezone)::date >= tc.unlock_date
                            then 'ready'
                        when tc.unlock_kind = 'focus_minutes'
                             and coalesce((
                                 select sum(fs.credited_minutes)::integer
                                   from public.focus_sessions fs
                                  where fs.user_id = v_uid
                                    and fs.status = 'completed'
                                    and fs.is_valid
                                    and fs.started_at >= tc.created_at
                             ), 0) >= tc.target_focus_minutes
                            then 'ready'
                        else 'sealed'
                    end
            ) as item
          from public.time_capsules tc
         where tc.user_id = v_uid
      ) rows;

    return jsonb_build_object('capsules', v_items);
end;
$$;

-- ---------------------------------------------------------------- 4. open RPC
create or replace function public.rpc_open_time_capsule(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_row public.time_capsules%rowtype;
    v_progress integer := 0;
    v_ready boolean := false;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    select * into v_row
      from public.time_capsules
     where id = p_id and user_id = v_uid
     for update;
    if not found then
        raise exception 'time_capsule_not_found' using errcode = 'P0002';
    end if;

    if v_row.opened_at is null then
        if v_row.unlock_kind = 'date' then
            v_ready := (now() at time zone v_row.timezone)::date >= v_row.unlock_date;
        else
            select coalesce(sum(fs.credited_minutes)::integer, 0)
              into v_progress
              from public.focus_sessions fs
             where fs.user_id = v_uid
               and fs.status = 'completed'
               and fs.is_valid
               and fs.started_at >= v_row.created_at;
            v_ready := v_progress >= v_row.target_focus_minutes;
        end if;

        if not v_ready then
            raise exception 'time_capsule_locked' using errcode = 'P0001';
        end if;

        update public.time_capsules
           set opened_at = now()
         where id = v_row.id
        returning * into v_row;
    end if;

    if v_row.unlock_kind = 'focus_minutes' then
        select coalesce(sum(fs.credited_minutes)::integer, 0)
          into v_progress
          from public.focus_sessions fs
         where fs.user_id = v_uid
           and fs.status = 'completed'
           and fs.is_valid
           and fs.started_at >= v_row.created_at;
        v_progress := least(v_row.target_focus_minutes, v_progress);
    end if;

    return jsonb_build_object(
        'id', v_row.id,
        'body', v_row.body,
        'unlockKind', v_row.unlock_kind,
        'unlockDate', v_row.unlock_date,
        'targetFocusMinutes', v_row.target_focus_minutes,
        'currentFocusMinutes',
            case when v_row.unlock_kind = 'focus_minutes' then v_progress else null end,
        'timezone', v_row.timezone,
        'createdAt', v_row.created_at,
        'openedAt', v_row.opened_at,
        'state', 'opened'
    );
end;
$$;

-- -------------------------------------------------------------- 5. delete RPC
create or replace function public.rpc_delete_time_capsule(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_count integer := 0;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    delete from public.time_capsules
     where id = p_id and user_id = v_uid;
    get diagnostics v_count = row_count;

    if v_count = 0 then
        raise exception 'time_capsule_not_found' using errcode = 'P0002';
    end if;

    return jsonb_build_object('deleted', true, 'id', p_id);
end;
$$;

-- -------------------------------------------------------------- 6. permissions
revoke all on function public.rpc_create_time_capsule(text, text, date, integer) from public, anon;
revoke all on function public.rpc_list_time_capsules() from public, anon;
revoke all on function public.rpc_open_time_capsule(uuid) from public, anon;
revoke all on function public.rpc_delete_time_capsule(uuid) from public, anon;

grant execute on function public.rpc_create_time_capsule(text, text, date, integer) to authenticated;
grant execute on function public.rpc_list_time_capsules() to authenticated;
grant execute on function public.rpc_open_time_capsule(uuid) to authenticated;
grant execute on function public.rpc_delete_time_capsule(uuid) to authenticated;

commit;
