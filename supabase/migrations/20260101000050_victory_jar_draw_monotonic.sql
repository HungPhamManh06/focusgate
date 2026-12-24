-- ============================================================================
-- Migration 0050: make Victory Jar draws strictly ordered by draw time.
--
-- `clock_timestamp()` can return the same value for two fast draws (for
-- example with millisecond clock resolution). A tie in `last_drawn_at` then
-- made the "last drawn" lookup pick the wrong row and could repeat the
-- immediately previous note. The new timestamp is forced to be at least one
-- microsecond later than the user's latest draw.
-- ============================================================================

begin;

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
    v_drawn_at timestamptz;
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

    select greatest(
               clock_timestamp(),
               coalesce(max(e.last_drawn_at), to_timestamp(0)) + interval '1 microsecond'
           )
      into v_drawn_at
      from public.victory_jar_entries e
     where e.user_id = v_uid;

    update public.victory_jar_entries e
       set draw_count = e.draw_count + 1,
           last_drawn_at = v_drawn_at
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

revoke all on function public.rpc_draw_victory_note() from public, anon;
grant execute on function public.rpc_draw_victory_note() to authenticated;

commit;
