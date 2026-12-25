-- ============================================================================
-- Migration 0051: distribute the 6,000 XP ladder evenly across named ranks.
--
-- The nine intervals from Iron (0 XP) through Challenger (6,000 XP) now each
-- span 666 or 667 XP. Existing XP is preserved; rank labels are recalculated
-- from the new thresholds by the application.
-- ============================================================================

begin;

select set_config('focusgate.rank', 'on', true);

update public.rank_achievement_definitions
   set target = case required_tier
       when 'diamond' then 4000
       when 'grandmaster' then 5333
       else target
   end
 where condition_type = 'rank_reached'
   and required_tier in ('diamond', 'grandmaster');

create or replace function public.rpc_equip_rank_frame(
    p_season_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_season public.rank_seasons%rowtype;
    v_season_xp integer;
    v_tier text;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    if p_season_id is null then
        perform set_config('focusgate.rank', 'on', true);
        insert into public.rank_profile_cosmetics
            (user_id, equipped_frame_tier, equipped_frame_season_number, updated_at)
        values (v_uid, null, null, now())
        on conflict (user_id) do update
            set equipped_frame_tier = null,
                equipped_frame_season_number = null,
                updated_at = now();

        return jsonb_build_object('frame', null);
    end if;

    select * into v_season
      from public.rank_seasons
     where id = p_season_id
       and user_id = v_uid;

    if not found then
        raise exception 'not_found: season does not belong to this user'
            using errcode = 'P0002';
    end if;

    if v_season.status <> 'completed' then
        raise exception 'invalid_input: only a completed season unlocks an equippable rank frame'
            using errcode = '22023';
    end if;

    select greatest(0, coalesce(sum(xp), 0))::integer
      into v_season_xp
      from public.rank_xp_ledger
     where user_id = v_uid
       and season_id = v_season.id;

    v_tier := case
        when v_season_xp >= 6000 then 'challenger'
        when v_season_xp >= 5333 then 'grandmaster'
        when v_season_xp >= 4667 then 'master'
        when v_season_xp >= 4000 then 'diamond'
        when v_season_xp >= 3333 then 'emerald'
        when v_season_xp >= 2667 then 'platinum'
        when v_season_xp >= 2000 then 'gold'
        when v_season_xp >= 1333 then 'silver'
        when v_season_xp >= 667 then 'bronze'
        else 'iron'
    end;

    perform set_config('focusgate.rank', 'on', true);

    insert into public.rank_profile_cosmetics
        (user_id, equipped_frame_tier, equipped_frame_season_number, updated_at)
    values (v_uid, v_tier, v_season.season_number, now())
    on conflict (user_id) do update
        set equipped_frame_tier = excluded.equipped_frame_tier,
            equipped_frame_season_number = excluded.equipped_frame_season_number,
            updated_at = now();

    return jsonb_build_object(
        'frame', jsonb_build_object(
            'tier', v_tier,
            'seasonNumber', v_season.season_number
        )
    );
end;
$$;

comment on function public.rpc_equip_rank_frame(uuid) is
    'Equips the Season Rank Frame earned from a completed season owned by auth.uid(), using the evenly spaced 6,000 XP ladder, or clears it when null. Never awards XP.';

revoke all on function public.rpc_equip_rank_frame(uuid) from public, anon;
grant execute on function public.rpc_equip_rank_frame(uuid) to authenticated;

commit;
