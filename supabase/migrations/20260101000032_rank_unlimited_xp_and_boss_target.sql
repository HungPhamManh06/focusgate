-- ============================================================================
-- Migration 0032: Unlimited daily XP & customizable Season Boss target time
-- ============================================================================
-- 1. Removes the 120 XP/day cap in `fn_rank_award_xp` so users earn full XP
--    for every verified task completion, focus session, quest, boss, and
--    achievement they complete in a day. Replay protection, idempotency, and
--    write guards remain unchanged.
-- 2. Updates `rpc_get_rank_challenges`, `rpc_get_rank_challenges_readonly`,
--    and `rpc_get_rank_achievements` to report `dailyCap: 0` (unlimited).
-- 3. Adds `rpc_set_rank_boss_target(p_target_minutes)` so users can customize
--    their active Season Boss's focus-minute HP target (60–6000 min, strictly
--    above current progress so lowering target cannot instantly defeat the
--    boss for free XP).
-- ============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. fn_rank_award_xp – unlimited daily XP (keeps replay & lock integrity)
-- ---------------------------------------------------------------------------
create or replace function public.fn_rank_award_xp(
    p_user_id uuid,
    p_domain text,
    p_xp integer,
    p_source text,
    p_source_id uuid,
    p_idempotency_key text,
    p_metadata jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_season public.rank_seasons%rowtype;
    v_tz text;
    v_earned_on date;
    v_existing public.rank_xp_ledger%rowtype;
    v_award integer;
    v_ledger public.rank_xp_ledger%rowtype;
begin
    if p_user_id is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;
    if p_domain is null or p_domain not in (
        'knowledge', 'english', 'career', 'health', 'personal'
    ) then
        raise exception 'invalid_input: unknown rank domain' using errcode = '22023';
    end if;
    if p_source is null or p_source not in (
        'quest', 'focus_session', 'task_completion', 'streak',
        'achievement', 'season', 'boss', 'adjustment'
    ) then
        raise exception 'invalid_input: unknown XP source' using errcode = '22023';
    end if;
    if p_xp is null or p_xp = 0 or p_xp < -10000 or p_xp > 10000 then
        raise exception 'invalid_input: XP must be a non-zero integer within the ledger range'
            using errcode = '22023';
    end if;
    if p_idempotency_key is null or char_length(p_idempotency_key) not between 8 and 200 then
        raise exception 'invalid_input: idempotency key must be 8–200 characters'
            using errcode = '22023';
    end if;
    if p_metadata is null or jsonb_typeof(p_metadata) <> 'object' then
        p_metadata := '{}'::jsonb;
    end if;

    -- Replay detection: the same key, or the same verified source event.
    select * into v_existing from public.rank_xp_ledger
    where user_id = p_user_id
      and (
          idempotency_key = p_idempotency_key
          or (p_source_id is not null and source = p_source and source_id = p_source_id)
      )
    limit 1;

    if found then
        return jsonb_build_object(
            'awarded', false, 'duplicate', true, 'capped', false, 'xp', 0,
            'ledgerId', v_existing.id, 'seasonId', v_existing.season_id,
            'earnedOn', v_existing.earned_on, 'dailyCap', 0
        );
    end if;

    -- Resolve (and if needed roll over) the season before computing the local day.
    v_season := public.fn_rank_ensure_season(p_user_id);
    v_tz := v_season.timezone_snapshot;
    v_earned_on := (now() at time zone v_tz)::date;

    -- Serialize awards per user and local day so concurrent replays cannot double-award.
    perform pg_advisory_xact_lock(
        hashtextextended('rank-xp:' || p_user_id::text || ':' || v_earned_on::text, 0)
    );

    -- Re-check under the lock: another transaction may have awarded this event.
    select * into v_existing from public.rank_xp_ledger
    where user_id = p_user_id
      and (
          idempotency_key = p_idempotency_key
          or (p_source_id is not null and source = p_source and source_id = p_source_id)
      )
    limit 1;

    if found then
        return jsonb_build_object(
            'awarded', false, 'duplicate', true, 'capped', false, 'xp', 0,
            'ledgerId', v_existing.id, 'seasonId', v_existing.season_id,
            'earnedOn', v_existing.earned_on, 'dailyCap', 0
        );
    end if;

    v_award := p_xp;

    perform set_config('focusgate.rank', 'on', true);

    insert into public.rank_xp_ledger
        (user_id, season_id, domain, xp, source, source_id, idempotency_key,
         earned_on, timezone_snapshot, metadata)
    values
        (p_user_id, v_season.id, p_domain, v_award, p_source, p_source_id,
         p_idempotency_key, v_earned_on, v_tz, p_metadata)
    returning * into v_ledger;

    return jsonb_build_object(
        'awarded', true, 'duplicate', false, 'capped', false,
        'xp', v_ledger.xp, 'requestedXp', p_xp,
        'ledgerId', v_ledger.id, 'seasonId', v_ledger.season_id,
        'earnedOn', v_ledger.earned_on, 'dailyCap', 0
    );
end;
$$;

revoke all on function public.fn_rank_award_xp(uuid, text, integer, text, uuid, text, jsonb)
    from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. rpc_get_rank_challenges – report dailyCap = 0 (unlimited)
-- ---------------------------------------------------------------------------
create or replace function public.rpc_get_rank_challenges()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    c_history_limit constant integer := 12;
    v_uid uuid := auth.uid();
    v_season public.rank_seasons;
    v_boss public.rank_bosses%rowtype;
    v_daily jsonb;
    v_weekly jsonb;
    v_history jsonb;
    v_daily_xp integer;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    v_season := public.fn_rank_ensure_season(v_uid);

    perform public.fn_rank_ensure_quests(v_uid, v_season.id, 'daily');
    perform public.fn_rank_ensure_quests(v_uid, v_season.id, 'weekly');
    v_boss := public.fn_rank_ensure_boss(v_uid, v_season.id);

    select coalesce(
               jsonb_agg(
                   public.fn_rank_quest_payload(q)
                   order by q.starts_at, q.target, q.id
               ),
               '[]'::jsonb
           )
      into v_daily
      from public.rank_quests q
     where q.user_id = v_uid
       and q.period = 'daily'
       and q.status in ('active', 'completed')
       and q.starts_at <= now()
       and q.expires_at > now();

    select coalesce(
               jsonb_agg(
                   public.fn_rank_quest_payload(q)
                   order by q.starts_at, q.target, q.id
               ),
               '[]'::jsonb
           )
      into v_weekly
      from public.rank_quests q
     where q.user_id = v_uid
       and q.period = 'weekly'
       and q.status in ('active', 'completed')
       and q.starts_at <= now()
       and q.expires_at > now();

    select coalesce(
               jsonb_agg(
                   public.fn_rank_quest_payload(q)
                   order by coalesce(q.completed_at, q.expires_at) desc, q.id desc
               ),
               '[]'::jsonb
           )
      into v_history
      from (
          select *
            from public.rank_quests
           where user_id = v_uid
             and status in ('completed', 'expired')
             and expires_at <= now()
           order by coalesce(completed_at, expires_at) desc, id desc
           limit c_history_limit
      ) q;

    select coalesce(sum(xp), 0)::integer
      into v_daily_xp
      from public.rank_xp_ledger
     where user_id = v_uid
       and earned_on = (now() at time zone v_season.timezone_snapshot)::date
       and timezone_snapshot = v_season.timezone_snapshot
       and xp > 0;

    return jsonb_build_object(
        'seasonId', v_season.id,
        'timezone', v_season.timezone_snapshot,
        'daily', v_daily,
        'weekly', v_weekly,
        'boss', case when v_boss.id is null then null else jsonb_build_object(
            'id', v_boss.id,
            'title', v_boss.title_en,
            'titleVi', v_boss.title_vi,
            'description', v_boss.description_en,
            'descriptionVi', v_boss.description_vi,
            'domain', v_boss.domain,
            'metric', v_boss.metric,
            'target', v_boss.target,
            'progress', v_boss.progress,
            'xpReward', v_boss.xp_reward,
            'status', v_boss.status,
            'startsAt', v_boss.starts_at,
            'endsAt', v_boss.ends_at,
            'defeatedAt', v_boss.defeated_at,
            'xpGranted', v_boss.xp_granted
        ) end,
        'history', v_history,
        'dailyXp', v_daily_xp,
        'dailyCap', 0,
        'updatedAt', now()
    );
end;
$$;

revoke all on function public.rpc_get_rank_challenges() from public, anon;
grant execute on function public.rpc_get_rank_challenges() to authenticated;

-- ---------------------------------------------------------------------------
-- 3. rpc_get_rank_challenges_readonly – report dailyCap = 0 (unlimited)
-- ---------------------------------------------------------------------------
create or replace function public.rpc_get_rank_challenges_readonly()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    c_history_limit constant integer := 12;
    v_uid uuid := auth.uid();
    v_season public.rank_seasons;
    v_boss public.rank_bosses%rowtype;
    v_tz text := 'UTC';
    v_daily jsonb;
    v_weekly jsonb;
    v_history jsonb;
    v_daily_xp integer := 0;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    select *
      into v_season
      from public.rank_seasons
     where user_id = v_uid
       and starts_at <= now()
       and ends_at > now()
     order by starts_at desc
     limit 1;

    if v_season.id is not null then
        v_tz := v_season.timezone_snapshot;

        select *
          into v_boss
          from public.rank_bosses
         where user_id = v_uid
           and season_id = v_season.id
         order by created_at desc
         limit 1;

        select coalesce(sum(xp), 0)::integer
          into v_daily_xp
          from public.rank_xp_ledger
         where user_id = v_uid
           and earned_on = (now() at time zone v_tz)::date
           and timezone_snapshot = v_tz
           and xp > 0;
    else
        select coalesce(nullif(timezone, ''), 'UTC')
          into v_tz
          from public.profiles
         where id = v_uid;
        v_tz := coalesce(v_tz, 'UTC');
    end if;

    select coalesce(
               jsonb_agg(
                   public.fn_rank_quest_payload(q)
                   order by q.starts_at, q.target, q.id
               ),
               '[]'::jsonb
           )
      into v_daily
      from public.rank_quests q
     where q.user_id = v_uid
       and q.period = 'daily'
       and q.status in ('active', 'completed')
       and q.starts_at <= now()
       and q.expires_at > now();

    select coalesce(
               jsonb_agg(
                   public.fn_rank_quest_payload(q)
                   order by q.starts_at, q.target, q.id
               ),
               '[]'::jsonb
           )
      into v_weekly
      from public.rank_quests q
     where q.user_id = v_uid
       and q.period = 'weekly'
       and q.status in ('active', 'completed')
       and q.starts_at <= now()
       and q.expires_at > now();

    select coalesce(
               jsonb_agg(
                   public.fn_rank_quest_payload(q)
                   order by coalesce(q.completed_at, q.expires_at) desc, q.id desc
               ),
               '[]'::jsonb
           )
      into v_history
      from (
          select *
            from public.rank_quests
           where user_id = v_uid
             and status in ('completed', 'expired')
             and expires_at <= now()
           order by coalesce(completed_at, expires_at) desc, id desc
           limit c_history_limit
      ) q;

    return jsonb_build_object(
        'seasonId', coalesce(v_season.id::text, 'none'),
        'timezone', v_tz,
        'daily', v_daily,
        'weekly', v_weekly,
        'boss', case when v_boss.id is null then null else jsonb_build_object(
            'id', v_boss.id,
            'title', v_boss.title_en,
            'titleVi', v_boss.title_vi,
            'description', v_boss.description_en,
            'descriptionVi', v_boss.description_vi,
            'domain', v_boss.domain,
            'metric', v_boss.metric,
            'target', v_boss.target,
            'progress', v_boss.progress,
            'xpReward', v_boss.xp_reward,
            'status', v_boss.status,
            'startsAt', v_boss.starts_at,
            'endsAt', v_boss.ends_at,
            'defeatedAt', v_boss.defeated_at,
            'xpGranted', v_boss.xp_granted
        ) end,
        'history', v_history,
        'dailyXp', v_daily_xp,
        'dailyCap', 0,
        'updatedAt', now()
    );
end;
$$;

revoke all on function public.rpc_get_rank_challenges_readonly() from public, anon;
grant execute on function public.rpc_get_rank_challenges_readonly() to authenticated;

-- ---------------------------------------------------------------------------
-- 4. rpc_get_rank_achievements – report dailyCap = 0 (unlimited)
-- ---------------------------------------------------------------------------
create or replace function public.rpc_get_rank_achievements()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    c_recent_limit constant integer := 4;
    v_uid uuid := auth.uid();
    v_season public.rank_seasons;
    v_achievements jsonb;
    v_recent jsonb;
    v_unlocks jsonb;
    v_cosmetics public.rank_profile_cosmetics%rowtype;
    v_total integer;
    v_unlocked integer;
    v_daily_xp integer;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    v_season := public.fn_rank_ensure_season(v_uid);
    perform public.fn_rank_evaluate_achievements(v_uid);

    select coalesce(
               jsonb_agg(
                   jsonb_build_object(
                       'definition', jsonb_build_object(
                           'id', d.id,
                           'key', d.key,
                           'category', d.category,
                           'title', d.title_en,
                           'titleVi', d.title_vi,
                           'description', d.description_en,
                           'descriptionVi', d.description_vi,
                           'domain', d.domain,
                           'scope', d.scope,
                           'conditionType', d.condition_type,
                           'target', d.target,
                           'xpReward', d.xp_reward,
                           'tier', d.required_tier,
                           'sortOrder', d.sort_order
                       ),
                       'progress', jsonb_build_object(
                           'definitionId', d.id,
                           'status', case when ua.id is null then 'locked' else 'unlocked' end,
                           'progress', ua.progress,
                           'target', d.target,
                           'unlockedAt', ua.unlocked_at,
                           'xpReward', d.xp_reward,
                           'xpGranted', coalesce(ua.xp_granted, 0)
                       ),
                       'unlock', case when uu.id is null then null else jsonb_build_object(
                           'id', uu.id,
                           'definitionId', ud.id,
                           'key', ud.key,
                           'type', ud.type,
                           'title', ud.title_en,
                           'titleVi', ud.title_vi,
                           'description', ud.description_en,
                           'descriptionVi', ud.description_vi,
                           'rarity', ud.rarity,
                           'icon', ud.icon,
                           'color', ud.color,
                           'unlockedAt', uu.unlocked_at
                       ) end
                   )
                   order by d.sort_order, d.key
               ),
               '[]'::jsonb
           )
      into v_achievements
      from public.rank_achievement_definitions d
      left join public.rank_user_achievements ua
             on ua.definition_id = d.id
            and ua.user_id = v_uid
            and ua.scope_key = case
                    when d.scope = 'season' then v_season.id::text
                    else 'lifetime'
                end
      left join public.rank_achievement_unlocks m
             on m.achievement_definition_id = d.id
      left join public.rank_unlock_definitions ud
             on ud.id = m.unlock_definition_id and ud.is_active
      left join public.rank_user_unlocks uu
             on uu.user_id = v_uid and uu.definition_id = ud.id
     where d.is_active;

    with recent_rows as (
        select ua.id, ua.unlocked_at
          from public.rank_user_achievements ua
         where ua.user_id = v_uid
         order by ua.unlocked_at desc, ua.id desc
         limit c_recent_limit
    )
    select coalesce(
               jsonb_agg(entry.payload order by entry.unlocked_at desc, entry.id desc),
               '[]'::jsonb
           )
      into v_recent
      from (
          select r.id, r.unlocked_at,
                 jsonb_build_object(
                     'definition', jsonb_build_object(
                         'id', d.id,
                         'key', d.key,
                         'category', d.category,
                         'title', d.title_en,
                         'titleVi', d.title_vi,
                         'description', d.description_en,
                         'descriptionVi', d.description_vi,
                         'domain', d.domain,
                         'scope', d.scope,
                         'conditionType', d.condition_type,
                         'target', d.target,
                         'xpReward', d.xp_reward,
                         'tier', d.required_tier,
                         'sortOrder', d.sort_order
                     ),
                     'progress', jsonb_build_object(
                         'definitionId', d.id,
                         'status', 'unlocked',
                         'progress', ua.progress,
                         'target', ua.target,
                         'unlockedAt', ua.unlocked_at,
                         'xpReward', ua.xp_reward,
                         'xpGranted', ua.xp_granted
                     ),
                     'unlock', case when uu.id is null then null else jsonb_build_object(
                         'id', uu.id,
                         'definitionId', ud.id,
                         'key', ud.key,
                         'type', ud.type,
                         'title', ud.title_en,
                         'titleVi', ud.title_vi,
                         'description', ud.description_en,
                         'descriptionVi', ud.description_vi,
                         'rarity', ud.rarity,
                         'icon', ud.icon,
                         'color', ud.color,
                         'unlockedAt', uu.unlocked_at
                     ) end
                 ) as payload
            from recent_rows r
            join public.rank_user_achievements ua on ua.id = r.id
            join public.rank_achievement_definitions d on d.id = ua.definition_id
            left join public.rank_achievement_unlocks m
                   on m.achievement_definition_id = d.id
            left join public.rank_unlock_definitions ud
                   on ud.id = m.unlock_definition_id and ud.is_active
            left join public.rank_user_unlocks uu
                   on uu.user_id = v_uid and uu.definition_id = ud.id
      ) entry;

    select coalesce(
               jsonb_agg(
                   jsonb_build_object(
                       'id', uu.id,
                       'definitionId', ud.id,
                       'key', ud.key,
                       'type', ud.type,
                       'title', ud.title_en,
                       'titleVi', ud.title_vi,
                       'description', ud.description_en,
                       'descriptionVi', ud.description_vi,
                       'rarity', ud.rarity,
                       'icon', ud.icon,
                       'color', ud.color,
                       'unlockedAt', uu.unlocked_at
                   )
                   order by ud.type, ud.sort_order, ud.key
               ),
               '[]'::jsonb
           )
      into v_unlocks
      from public.rank_user_unlocks uu
      join public.rank_unlock_definitions ud on ud.id = uu.definition_id
     where uu.user_id = v_uid;

    select * into v_cosmetics
      from public.rank_profile_cosmetics c
     where c.user_id = v_uid;

    select count(*)::integer into v_total
      from public.rank_achievement_definitions
     where is_active;

    select count(distinct ua.definition_id)::integer into v_unlocked
      from public.rank_user_achievements ua
     where ua.user_id = v_uid;

    select coalesce(sum(l.xp), 0)::integer
      into v_daily_xp
      from public.rank_xp_ledger l
     where l.user_id = v_uid
       and l.earned_on = (now() at time zone v_season.timezone_snapshot)::date
       and l.timezone_snapshot = v_season.timezone_snapshot
       and l.xp > 0;

    return jsonb_build_object(
        'seasonId', v_season.id,
        'timezone', v_season.timezone_snapshot,
        'unlockedCount', least(v_unlocked, v_total),
        'totalCount', v_total,
        'completionPercent',
            case when v_total > 0
                 then least(100, floor((least(v_unlocked, v_total)::numeric / v_total) * 100)::integer)
                 else 0
            end,
        'achievements', v_achievements,
        'recent', v_recent,
        'unlocks', v_unlocks,
        'equipped', jsonb_build_object(
            'badgeId', v_cosmetics.equipped_badge_id,
            'titleId', v_cosmetics.equipped_title_id
        ),
        'dailyXp', v_daily_xp,
        'dailyCap', 0,
        'updatedAt', now()
    );
end;
$$;

revoke all on function public.rpc_get_rank_achievements() from public, anon;
grant execute on function public.rpc_get_rank_achievements() to authenticated;

-- ---------------------------------------------------------------------------
-- 5. rpc_set_rank_boss_target – user-customizable Season Boss HP target
-- ---------------------------------------------------------------------------
-- Lets the signed-in user set their own focus-minute goal (60..6000 min) for
-- their active Season Boss to push past their own limits. Strictly requires
-- `p_target_minutes > progress` so lowering the target can never instantly
-- defeat a boss to farm XP.
create or replace function public.rpc_set_rank_boss_target(
    p_target_minutes integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_season public.rank_seasons;
    v_boss public.rank_bosses%rowtype;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    if p_target_minutes is null or p_target_minutes < 60 or p_target_minutes > 6000 then
        raise exception 'invalid_input: boss target must be between 60 and 6000 minutes'
            using errcode = '22023';
    end if;

    v_season := public.fn_rank_ensure_season(v_uid);
    v_boss := public.fn_rank_ensure_boss(v_uid, v_season.id);

    select * into v_boss
      from public.rank_bosses
     where id = v_boss.id
       and user_id = v_uid
     for update;

    if not found then
        raise exception 'not_found: season boss does not exist' using errcode = 'P0002';
    end if;

    if v_boss.status <> 'active' then
        raise exception 'invalid_input: only an active season boss target can be updated'
            using errcode = '22023';
    end if;

    if p_target_minutes <= v_boss.progress then
        raise exception 'invalid_input: boss target must be greater than current progress (% minutes)', v_boss.progress
            using errcode = '22023';
    end if;

    perform set_config('focusgate.rank', 'on', true);

    update public.rank_bosses
       set target = p_target_minutes,
           updated_at = now()
     where id = v_boss.id
     returning * into v_boss;

    return jsonb_build_object(
        'bossId', v_boss.id,
        'target', v_boss.target,
        'progress', v_boss.progress,
        'remaining', greatest(0, v_boss.target - v_boss.progress),
        'status', v_boss.status
    );
end;
$$;

comment on function public.rpc_set_rank_boss_target(integer) is
    'Updates the active Season Boss focus-minute target (60–6000 min, strictly above current progress). Never awards XP.';

revoke all on function public.rpc_set_rank_boss_target(integer) from public, anon;
grant execute on function public.rpc_set_rank_boss_target(integer) to authenticated;

commit;
