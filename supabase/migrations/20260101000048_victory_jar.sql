-- =============================================================================
-- FocusGate – 0048 Victory Jar (Hũ Chiến Thắng)
--
-- Private, single-user notes about small wins. The table is never exposed
-- directly to clients: every read and write goes through RPCs that scope rows
-- to auth.uid(). Drawing a note is server-side, never repeats the immediately
-- previous draw when more than one note exists, and awards nothing.
-- =============================================================================

begin;

-- ---------------------------------------------------------- 1. victory_jar_entries
create table if not exists public.victory_jar_entries (
    id              uuid primary key default gen_random_uuid(),
    user_id         uuid not null references public.profiles (id) on delete cascade,
    body            text not null,
    is_pinned       boolean not null default false,
    draw_count      integer not null default 0,
    last_drawn_at   timestamptz,
    created_at      timestamptz not null default now(),
    constraint victory_jar_entries_body_length
        check (char_length(btrim(body)) between 1 and 280),
    constraint victory_jar_entries_draw_count_nonnegative
        check (draw_count >= 0)
);

create index if not exists ix_victory_jar_entries_user_created
    on public.victory_jar_entries (user_id, created_at desc);
create index if not exists ix_victory_jar_entries_user_pinned
    on public.victory_jar_entries (user_id, is_pinned, created_at desc);

alter table public.victory_jar_entries enable row level security;

-- No direct table privileges: all access is scoped by the RPCs below.
revoke all on table public.victory_jar_entries from public, anon, authenticated;

-- --------------------------------------------------------------- 2. add RPC
create or replace function public.rpc_add_victory_note(p_body text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_body text;
    v_row public.victory_jar_entries%rowtype;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    v_body := btrim(coalesce(p_body, ''));
    if char_length(v_body) < 1 or char_length(v_body) > 280 then
        raise exception 'invalid_victory_note_body' using errcode = '22023';
    end if;

    insert into public.victory_jar_entries (user_id, body)
    values (v_uid, v_body)
    returning * into v_row;

    return jsonb_build_object(
        'id', v_row.id,
        'body', v_row.body,
        'isPinned', v_row.is_pinned,
        'drawCount', v_row.draw_count,
        'lastDrawnAt', v_row.last_drawn_at,
        'createdAt', v_row.created_at
    );
end;
$$;

-- -------------------------------------------------------------- 3. list RPC
create or replace function public.rpc_list_victory_notes()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_notes jsonb;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    select coalesce(
        jsonb_agg(
            jsonb_build_object(
                'id', e.id,
                'body', e.body,
                'isPinned', e.is_pinned,
                'drawCount', e.draw_count,
                'lastDrawnAt', e.last_drawn_at,
                'createdAt', e.created_at
            )
            order by e.is_pinned desc, e.created_at desc, e.id desc
        ),
        '[]'::jsonb
    )
      into v_notes
      from public.victory_jar_entries e
     where e.user_id = v_uid;

    return jsonb_build_object('notes', v_notes);
end;
$$;

-- -------------------------------------------------------------- 4. draw RPC
create or replace function public.rpc_draw_victory_note()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_count integer := 0;
    v_last_id uuid;
    v_pick public.victory_jar_entries%rowtype;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    -- Serialize draws for this user so two concurrent draws cannot both claim
    -- the same "last drawn" note.
    perform 1
       from public.victory_jar_entries
      where user_id = v_uid
      for update;

    select count(*)::integer into v_count
      from public.victory_jar_entries
     where user_id = v_uid;

    if v_count = 0 then
        return null;
    end if;

    if v_count > 1 then
        select e.id into v_last_id
          from public.victory_jar_entries e
         where e.user_id = v_uid
           and e.last_drawn_at is not null
         order by e.last_drawn_at desc, e.id desc
         limit 1;
    end if;

    select e.* into v_pick
      from public.victory_jar_entries e
     where e.user_id = v_uid
       and (v_last_id is null or e.id <> v_last_id)
     order by random()
     limit 1;

    update public.victory_jar_entries e
       set draw_count = e.draw_count + 1,
           last_drawn_at = clock_timestamp()
     where e.id = v_pick.id
    returning e.* into v_pick;

    return jsonb_build_object(
        'id', v_pick.id,
        'body', v_pick.body,
        'isPinned', v_pick.is_pinned,
        'drawCount', v_pick.draw_count,
        'lastDrawnAt', v_pick.last_drawn_at,
        'createdAt', v_pick.created_at
    );
end;
$$;

-- -------------------------------------------------------------- 5. pin RPC
create or replace function public.rpc_toggle_victory_pin(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_row public.victory_jar_entries%rowtype;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    update public.victory_jar_entries e
       set is_pinned = not e.is_pinned
     where e.id = p_id
       and e.user_id = v_uid
    returning e.* into v_row;

    if not found then
        raise exception 'victory_note_not_found' using errcode = 'P0002';
    end if;

    return jsonb_build_object(
        'id', v_row.id,
        'body', v_row.body,
        'isPinned', v_row.is_pinned,
        'drawCount', v_row.draw_count,
        'lastDrawnAt', v_row.last_drawn_at,
        'createdAt', v_row.created_at
    );
end;
$$;

-- -------------------------------------------------------------- 6. delete RPC
create or replace function public.rpc_delete_victory_note(p_id uuid)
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

    delete from public.victory_jar_entries e
     where e.id = p_id
       and e.user_id = v_uid;
    get diagnostics v_count = row_count;

    if v_count = 0 then
        raise exception 'victory_note_not_found' using errcode = 'P0002';
    end if;

    return jsonb_build_object('deleted', true, 'id', p_id);
end;
$$;

-- -------------------------------------------------------------- 7. permissions
revoke all on function public.rpc_add_victory_note(text) from public, anon;
revoke all on function public.rpc_list_victory_notes() from public, anon;
revoke all on function public.rpc_draw_victory_note() from public, anon;
revoke all on function public.rpc_toggle_victory_pin(uuid) from public, anon;
revoke all on function public.rpc_delete_victory_note(uuid) from public, anon;

grant execute on function public.rpc_add_victory_note(text) to authenticated;
grant execute on function public.rpc_list_victory_notes() to authenticated;
grant execute on function public.rpc_draw_victory_note() to authenticated;
grant execute on function public.rpc_toggle_victory_pin(uuid) to authenticated;
grant execute on function public.rpc_delete_victory_note(uuid) to authenticated;

commit;
