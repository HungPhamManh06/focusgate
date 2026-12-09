-- ============================================================================
-- Migration 0033: Season Recap, Equippable Season Rank Avatar Frames, & Avatar Upload
-- ============================================================================
-- 1. Expands `public.profiles.avatar_url` check constraint from 2048 to 200000
--    chars so users can save either an `https://` URL or a client-compressed
--    160x160 WebP/JPEG/PNG data URL (~8–15 KB) with zero extra storage bucket
--    setup on Supabase Cloud or local PGlite.
-- 2. Adds `equipped_frame_tier` and `equipped_frame_season_number` to
--    `public.rank_profile_cosmetics` so users can equip a Season Rank Border
--    Frame earned from a completed season around their Web avatar.
-- 3. Adds `rpc_get_rank_season_recaps()` (read-only season history + active
--    season live preview), `rpc_equip_rank_frame(uuid)` (verified against
--    completed seasons owned by `auth.uid()`), and `rpc_update_user_avatar(text)`.
-- 4. Updates `rpc_get_rank_equipped_identity()` to also project `frame`.
-- ============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. Expand profiles.avatar_url length check for compressed WebP avatars
-- ---------------------------------------------------------------------------
do $$
declare
    v_conname text;
begin
    for v_conname in
        select c.conname
          from pg_constraint c
          join pg_class t on t.oid = c.conrelid
          join pg_namespace n on n.oid = t.relnamespace
         where n.nspname = 'public'
           and t.relname = 'profiles'
           and c.contype = 'c'
           and pg_get_constraintdef(c.oid) ilike '%avatar_url%'
    loop
        execute format('alter table public.profiles drop constraint %I', v_conname);
    end loop;
end;
$$;

alter table public.profiles
    add constraint profiles_avatar_url_length
    check (avatar_url is null or char_length(avatar_url) <= 200000);

-- ---------------------------------------------------------------------------
-- 2. Add equipped_frame_tier & equipped_frame_season_number to cosmetics
-- ---------------------------------------------------------------------------
alter table public.rank_profile_cosmetics
    add column if not exists equipped_frame_tier text
        check (
            equipped_frame_tier is null
            or equipped_frame_tier in (
                'iron', 'bronze', 'silver', 'gold', 'platinum',
                'emerald', 'diamond', 'master', 'grandmaster', 'challenger'
            )
        ),
    add column if not exists equipped_frame_season_number integer
        check (
            equipped_frame_season_number is null
            or equipped_frame_season_number >= 1
        );

-- ---------------------------------------------------------------------------
-- 3. rpc_update_user_avatar – validated avatar update for authenticated user
-- ---------------------------------------------------------------------------
create or replace function public.rpc_update_user_avatar(
    p_avatar_url text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_clean text;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    if p_avatar_url is null or btrim(p_avatar_url) = '' then
        v_clean := null;
    else
        v_clean := btrim(p_avatar_url);
        if char_length(v_clean) > 200000 then
            raise exception 'invalid_input: avatar payload exceeds 200 KB limit'
                using errcode = '22023';
        end if;
        if not (
            v_clean ~* '^https://[^\s]+$'
            or v_clean ~* '^data:image/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$'
        ) then
            raise exception 'invalid_input: avatar must be an https URL or WebP/JPEG/PNG data URI'
                using errcode = '22023';
        end if;
    end if;

    update public.profiles
       set avatar_url = v_clean,
           updated_at = now()
     where id = v_uid;

    return jsonb_build_object('avatarUrl', v_clean);
end;
$$;

comment on function public.rpc_update_user_avatar(text) is
    'Updates or clears the authenticated user''s avatar_url after validating format and size.';

revoke all on function public.rpc_update_user_avatar(text) from public, anon;
grant execute on function public.rpc_update_user_avatar(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. rpc_get_rank_season_recaps – authoritative recap for all user seasons
-- ---------------------------------------------------------------------------
create or replace function public.rpc_get_rank_season_recaps()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_seasons jsonb;
    v_frame jsonb;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    -- Ensure the user's current season exists (and rolls over any expired one).
    perform public.fn_rank_ensure_season(v_uid);

    select case
               when c.equipped_frame_tier is not null then jsonb_build_object(
                   'tier', c.equipped_frame_tier,
                   'seasonNumber', coalesce(c.equipped_frame_season_number, 1)
               )
               else null
           end
      into v_frame
      from public.rank_profile_cosmetics c
     where c.user_id = v_uid;

    select coalesce(
               jsonb_agg(
                   jsonb_build_object(
                       'seasonId', s.id,
                       'seasonNumber', s.season_number,
                       'label', s.label,
                       'status', s.status,
                       'startsAt', s.starts_at,
                       'endsAt', s.ends_at,
                       'completedAt', s.completed_at,
                       'timezone', s.timezone_snapshot,
                       'seasonXp', greatest(0, coalesce(xp_agg.net_xp, 0)),
                       'tasksCompleted', coalesce(xp_agg.tasks_completed, 0),
                       'focusSessions', coalesce(xp_agg.focus_sessions, 0),
                       'focusMinutes', coalesce(focus_agg.credited_minutes, 0),
                       'topDomain', top_dom.domain,
                       'topDomainXp', coalesce(top_dom.domain_xp, 0),
                       'bossDefeated', coalesce(boss_agg.defeated, false),
                       'bossTitle', boss_agg.title_en,
                       'bossTitleVi', boss_agg.title_vi
                   )
                   order by s.season_number desc
               ),
               '[]'::jsonb
           )
      into v_seasons
      from public.rank_seasons s
      left join lateral (
          select coalesce(sum(l.xp), 0)::integer as net_xp,
                 count(*) filter (where l.source = 'task_completion' and l.xp > 0)::integer as tasks_completed,
                 count(*) filter (where l.source = 'focus_session' and l.xp > 0)::integer as focus_sessions
            from public.rank_xp_ledger l
           where l.user_id = v_uid
             and l.season_id = s.id
      ) xp_agg on true
      left join lateral (
          select coalesce(sum(fs.credited_minutes), 0)::integer as credited_minutes
            from public.focus_sessions fs
           where fs.user_id = v_uid
             and fs.status = 'completed'
             and fs.is_valid
             and fs.ended_at >= s.starts_at
             and fs.ended_at < s.ends_at
      ) focus_agg on true
      left join lateral (
          select l.domain, sum(l.xp)::integer as domain_xp
            from public.rank_xp_ledger l
           where l.user_id = v_uid
             and l.season_id = s.id
           group by l.domain
          having sum(l.xp) > 0
           order by sum(l.xp) desc, l.domain asc
           limit 1
      ) top_dom on true
      left join lateral (
          select (b.status = 'defeated') as defeated,
                 b.title_en,
                 b.title_vi
            from public.rank_bosses b
           where b.user_id = v_uid
             and b.season_id = s.id
           order by b.created_at desc
           limit 1
      ) boss_agg on true
     where s.user_id = v_uid;

    return jsonb_build_object(
        'seasons', v_seasons,
        'equippedFrame', v_frame
    );
end;
$$;

comment on function public.rpc_get_rank_season_recaps() is
    'Returns authoritative season-by-season recaps and currently equipped Season Rank Frame for auth.uid().';

revoke all on function public.rpc_get_rank_season_recaps() from public, anon;
grant execute on function public.rpc_get_rank_season_recaps() to authenticated;

-- ---------------------------------------------------------------------------
-- 5. rpc_equip_rank_frame – equip a rank border earned from a completed season
-- ---------------------------------------------------------------------------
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
        when v_season_xp >= 3500 then 'challenger'
        when v_season_xp >= 3200 then 'grandmaster'
        when v_season_xp >= 2650 then 'master'
        when v_season_xp >= 2100 then 'diamond'
        when v_season_xp >= 1600 then 'emerald'
        when v_season_xp >= 1200 then 'platinum'
        when v_season_xp >= 800  then 'gold'
        when v_season_xp >= 450  then 'silver'
        when v_season_xp >= 200  then 'bronze'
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
    'Equips the Season Rank Frame earned from a completed season owned by auth.uid(), or clears it when null. Never awards XP.';

revoke all on function public.rpc_equip_rank_frame(uuid) from public, anon;
grant execute on function public.rpc_equip_rank_frame(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. rpc_get_rank_equipped_identity – include equipped Season Rank Frame
-- ---------------------------------------------------------------------------
create or replace function public.rpc_get_rank_equipped_identity()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_badge jsonb;
    v_title jsonb;
    v_frame jsonb;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    select jsonb_build_object(
               'title', d.title_en,
               'titleVi', d.title_vi,
               'icon', d.icon,
               'color', d.color
           )
      into v_badge
      from public.rank_profile_cosmetics c
      join public.rank_user_unlocks u on u.id = c.equipped_badge_id
      join public.rank_unlock_definitions d on d.id = u.definition_id
     where c.user_id = v_uid
       and u.user_id = v_uid
       and u.unlock_type = 'badge';

    select jsonb_build_object(
               'title', d.title_en,
               'titleVi', d.title_vi,
               'icon', d.icon,
               'color', d.color
           )
      into v_title
      from public.rank_profile_cosmetics c
      join public.rank_user_unlocks u on u.id = c.equipped_title_id
      join public.rank_unlock_definitions d on d.id = u.definition_id
     where c.user_id = v_uid
       and u.user_id = v_uid
       and u.unlock_type = 'title';

    select case
               when c.equipped_frame_tier is not null then jsonb_build_object(
                   'tier', c.equipped_frame_tier,
                   'seasonNumber', coalesce(c.equipped_frame_season_number, 1)
               )
               else null
           end
      into v_frame
      from public.rank_profile_cosmetics c
     where c.user_id = v_uid;

    return jsonb_build_object('badge', v_badge, 'title', v_title, 'frame', v_frame);
end;
$$;

revoke all on function public.rpc_get_rank_equipped_identity() from public, anon;
grant execute on function public.rpc_get_rank_equipped_identity() to authenticated;

commit;
