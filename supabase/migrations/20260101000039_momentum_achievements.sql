-- =============================================================================
-- FocusGate – 0039 Momentum System achievements (Phase 2)
--
-- Extends the existing LIFE RANK achievement catalog with three server-verified
-- Momentum milestones. No second achievement system and no client reward path:
--   1. Stores one canonical planned-duration shape per short session type
--      (micro 1m / quick 2m / momentum 5,10,15,25m) as a NOT VALID check so
--      legacy rows are preserved while new writes are constrained.
--   2. Relaxes the closed condition_type vocabulary with three short-focus
--      counters evaluated from completed focus_sessions.active_seconds.
--   3. Adds First Spark (first 1m), Getting Started (first 5m Momentum) and
--      Momentum Builder (three short sessions) with their badge unlocks.
--   4. Replaces fn_rank_evaluate_achievements with the 0027 body plus the new
--      condition branches.
--   5. Adds an AFTER UPDATE checkpoint for completed short sessions, because
--      the 0026 trigger only fires for is_valid credited standard sessions.
--      XP still flows through fn_rank_award_xp and is idempotent per source.
-- =============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. Session-type-aware planned duration shape (new writes only)
-- ---------------------------------------------------------------------------
do $$
begin
    if not exists (
        select 1 from pg_constraint
        where conname = 'focus_sessions_session_type_planned_check'
          and conrelid = 'public.focus_sessions'::regclass
    ) then
        alter table public.focus_sessions
            add constraint focus_sessions_session_type_planned_check
            check (
                (session_type = 'micro_focus_1m' and planned_minutes = 1)
                or (session_type = 'quick_focus_2m' and planned_minutes = 2)
                or (
                    session_type = 'momentum_focus_5m'
                    and planned_minutes in (5, 10, 15, 25)
                )
                or session_type = 'standard_focus'
            ) not valid;
    end if;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Extend the closed condition vocabulary
-- ---------------------------------------------------------------------------
alter table public.rank_achievement_definitions
    drop constraint if exists rank_achievement_definitions_condition_type_check;
alter table public.rank_achievement_definitions
    add constraint rank_achievement_definitions_condition_type_check
    check (
        condition_type in (
            'tasks_completed', 'focus_sessions', 'focus_minutes',
            'lifetime_xp', 'season_xp', 'domain_xp',
            'quests_completed', 'bosses_defeated', 'rank_reached',
            'micro_focus_sessions', 'momentum_focus_sessions',
            'short_focus_sessions'
        )
    );

-- Catalog writes are backend-owned; the setting is transaction-local.
select set_config('focusgate.rank', 'on', true);

-- ---------------------------------------------------------------------------
-- 3. Momentum achievements and badge unlocks
-- ---------------------------------------------------------------------------
insert into public.rank_achievement_definitions
    (key, category, title_en, title_vi, description_en, description_vi,
     domain, scope, condition_type, target, xp_reward, required_tier, sort_order)
values
    ('momentum-first-spark', 'focus', 'First Spark', 'Tia lửa đầu tiên',
     'Complete your first 1-minute Micro Focus session.',
     'Hoàn thành phiên tập trung 1 phút đầu tiên.',
     null, 'lifetime', 'micro_focus_sessions', 1, 10, null, 170),

    ('momentum-getting-started', 'focus', 'Getting Started', 'Khởi động',
     'Complete a 5-minute Momentum session.',
     'Hoàn thành phiên tiếp đà 5 phút.',
     null, 'lifetime', 'momentum_focus_sessions', 1, 20, null, 180),

    ('momentum-builder', 'focus', 'Momentum Builder', 'Người xây tiếp đà',
     'Complete 3 short focus sessions (1–25 minutes).',
     'Hoàn thành 3 phiên tập trung ngắn (1–25 phút).',
     null, 'lifetime', 'short_focus_sessions', 3, 30, null, 190)
on conflict (key) do nothing;

insert into public.rank_unlock_definitions
    (key, type, title_en, title_vi, description_en, description_vi,
     rarity, icon, color, sort_order)
values
    ('momentum-micro-spark', 'badge', 'Micro Spark', 'Đốm lửa nhỏ',
     'A badge for the first completed 1-minute focus session.',
     'Huy hiệu cho phiên tập trung 1 phút đầu tiên.',
     'common', '✦', '#22d3ee', 170),
    ('momentum-starter', 'badge', 'Momentum Starter', 'Người khởi động',
     'A badge for the first completed 5-minute Momentum session.',
     'Huy hiệu cho phiên tiếp đà 5 phút đầu tiên.',
     'common', '⚡', '#8b5cf6', 180),
    ('momentum-builder', 'badge', 'Momentum Builder', 'Người xây tiếp đà',
     'A badge for completing three short focus sessions.',
     'Huy hiệu cho ba phiên tập trung ngắn đã hoàn thành.',
     'rare', '▲', '#10b981', 190)
on conflict (key) do nothing;

insert into public.rank_achievement_unlocks (achievement_definition_id, unlock_definition_id)
select a.id, u.id
  from (values
      ('momentum-first-spark', 'momentum-micro-spark'),
      ('momentum-getting-started', 'momentum-starter'),
      ('momentum-builder', 'momentum-builder')
  ) as mapping (achievement_key, unlock_key)
  join public.rank_achievement_definitions a on a.key = mapping.achievement_key
  join public.rank_unlock_definitions u on u.key = mapping.unlock_key
on conflict do nothing;

select set_config('focusgate.rank', '', true);

-- ---------------------------------------------------------------------------
-- 4. Evaluator: 0027 net-XP logic + short-focus counters
-- ---------------------------------------------------------------------------
create or replace function public.fn_rank_evaluate_achievements(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_previous_flag text := coalesce(current_setting('focusgate.achievement_eval', true), '');
    v_season public.rank_seasons%rowtype;
    v_def public.rank_achievement_definitions%rowtype;
    v_scope_key text;
    v_season_scope uuid;
    v_progress integer;
    v_instance public.rank_user_achievements%rowtype;
    v_award jsonb;
begin
    if p_user_id is null then
        return;
    end if;
    if v_previous_flag = 'on' then
        return;
    end if;

    perform set_config('focusgate.achievement_eval', 'on', true);
    perform set_config('focusgate.rank', 'on', true);

    v_season := public.fn_rank_ensure_season(p_user_id);

    for v_def in
        select * from public.rank_achievement_definitions
         where is_active
         order by sort_order, key
    loop
        v_scope_key := case when v_def.scope = 'season' then v_season.id::text else 'lifetime' end;
        -- NULL means "lifetime" for every aggregating condition.
        v_season_scope := case when v_def.scope = 'season' then v_season.id else null end;

        if exists (
            select 1 from public.rank_user_achievements ua
             where ua.user_id = p_user_id
               and ua.definition_id = v_def.id
               and ua.scope_key = v_scope_key
        ) then
            continue;
        end if;

        v_progress := case v_def.condition_type
            when 'tasks_completed' then (
                select count(*)::integer from public.daily_plan_tasks t
                 where t.user_id = p_user_id and t.completed_at is not null
            )
            when 'focus_sessions' then (
                select count(*)::integer from public.focus_sessions s
                 where s.user_id = p_user_id
                   and s.status = 'completed'
                   and s.is_valid
                   and s.credited_minutes > 0
                   and s.task_id is not null
            )
            when 'focus_minutes' then (
                select coalesce(sum(s.credited_minutes), 0)::integer
                  from public.focus_sessions s
                 where s.user_id = p_user_id
                   and s.status = 'completed'
                   and s.is_valid
                   and s.credited_minutes > 0
                   and s.task_id is not null
            )
            when 'micro_focus_sessions' then (
                select count(*)::integer from public.focus_sessions s
                 where s.user_id = p_user_id
                   and s.status = 'completed'
                   and s.session_type = 'micro_focus_1m'
                   and s.active_seconds > 0
            )
            when 'momentum_focus_sessions' then (
                select count(*)::integer from public.focus_sessions s
                 where s.user_id = p_user_id
                   and s.status = 'completed'
                   and s.session_type = 'momentum_focus_5m'
                   and s.active_seconds > 0
            )
            when 'short_focus_sessions' then (
                select count(*)::integer from public.focus_sessions s
                 where s.user_id = p_user_id
                   and s.status = 'completed'
                   and s.session_type in (
                       'micro_focus_1m', 'quick_focus_2m', 'momentum_focus_5m'
                   )
                   and s.active_seconds > 0
            )
            when 'lifetime_xp' then
                public.fn_rank_net_xp(p_user_id)
            when 'season_xp' then
                public.fn_rank_net_xp(p_user_id, v_season.id)
            when 'domain_xp' then
                public.fn_rank_net_xp(p_user_id, v_season_scope, v_def.domain)
            when 'quests_completed' then (
                select count(*)::integer from public.rank_quests q
                 where q.user_id = p_user_id
                   and q.status = 'completed'
                   and (v_def.scope = 'lifetime' or q.season_id = v_season.id)
            )
            when 'bosses_defeated' then (
                select count(*)::integer from public.rank_bosses b
                 where b.user_id = p_user_id
                   and b.status = 'defeated'
                   and (v_def.scope = 'lifetime' or b.season_id = v_season.id)
            )
            when 'rank_reached' then
                -- Exactly the season XP the ladder is derived from: the tier
                -- threshold in `target` is compared with net season XP, never
                -- with gross positive XP.
                public.fn_rank_net_xp(p_user_id, v_season_scope)
            else 0
        end;

        if v_progress is null or v_progress < v_def.target then
            continue;
        end if;

        insert into public.rank_user_achievements
            (user_id, definition_id, season_id, scope, scope_key,
             title_en, title_vi, description_en, description_vi,
             progress, target, xp_reward)
        values
            (p_user_id, v_def.id,
             case when v_def.scope = 'season' then v_season.id else null end,
             v_def.scope, v_scope_key,
             v_def.title_en, v_def.title_vi, v_def.description_en, v_def.description_vi,
             least(greatest(v_progress, 0), v_def.target), v_def.target, v_def.xp_reward)
        on conflict (user_id, definition_id, scope_key) do nothing
        returning * into v_instance;

        if not found then
            continue;
        end if;

        if v_def.xp_reward > 0 then
            v_award := public.fn_rank_award_xp(
                p_user_id,
                coalesce(v_def.domain, 'personal'),
                v_def.xp_reward,
                'achievement',
                v_instance.id,
                'rank_achievement:' || v_instance.id::text,
                jsonb_build_object(
                    'achievementId', v_instance.id,
                    'achievementKey', v_def.key,
                    'conditionType', v_def.condition_type
                )
            );

            update public.rank_user_achievements
               set xp_granted = coalesce((v_award ->> 'xp')::integer, 0)
             where id = v_instance.id;
        end if;

        insert into public.rank_user_unlocks
            (user_id, definition_id, achievement_id, unlock_type)
        select p_user_id, m.unlock_definition_id, v_instance.id, d.type
          from public.rank_achievement_unlocks m
          join public.rank_unlock_definitions d
            on d.id = m.unlock_definition_id and d.is_active
         where m.achievement_definition_id = v_def.id
        on conflict (user_id, definition_id) do nothing;
    end loop;

    perform set_config('focusgate.achievement_eval', v_previous_flag, true);
end;
$$;

revoke all on function public.fn_rank_evaluate_achievements(uuid)
    from public, anon, authenticated;

comment on function public.fn_rank_evaluate_achievements(uuid) is
    'Internal: unlocks at most one instance per (user, definition, scope) from net verified XP/history, including completed short focus sessions. Never revokes an existing instance.';

-- ---------------------------------------------------------------------------
-- 5. Short-session achievement checkpoint
-- ---------------------------------------------------------------------------
-- The 0026 focus checkpoint only covers valid credited standard sessions.
-- Short sessions stay is_valid = false / credited_minutes = 0 by design, so
-- they need their own AFTER UPDATE trigger. This trigger never awards XP
-- directly: it only calls the evaluator, which uses fn_rank_award_xp.
drop trigger if exists trg_rank_zz_achievement_short_focus on public.focus_sessions;
create trigger trg_rank_zz_achievement_short_focus
    after update on public.focus_sessions
    for each row
    when (
        old.status is distinct from 'completed'
        and new.status = 'completed'
        and new.session_type in (
            'micro_focus_1m', 'quick_focus_2m', 'momentum_focus_5m'
        )
        and new.active_seconds > 0
    )
    execute function public.fn_rank_achievement_checkpoint();

commit;
