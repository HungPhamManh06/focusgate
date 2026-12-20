-- =============================================================================
-- FocusGate – 0040 Momentum achievement eligibility
--
-- Clarifies the completion rule for Momentum achievements: a short focus
-- session counts only when it reached its full planned active duration
-- (active_seconds >= planned_minutes * 60). Stopping a 5-minute session after a
-- few seconds still records real active time for daily focus, but it must not
-- unlock "Getting Started" or add misleading progress to "Momentum Builder".
--
-- Replaces the 0039 evaluator and short-session checkpoint trigger only.
-- Standard Focus achievement conditions, XP formulas and RLS are unchanged.
-- =============================================================================

begin;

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
                   and s.active_seconds >= s.planned_minutes * 60
            )
            when 'momentum_focus_sessions' then (
                select count(*)::integer from public.focus_sessions s
                 where s.user_id = p_user_id
                   and s.status = 'completed'
                   and s.session_type = 'momentum_focus_5m'
                   and s.active_seconds >= s.planned_minutes * 60
            )
            when 'short_focus_sessions' then (
                select count(*)::integer from public.focus_sessions s
                 where s.user_id = p_user_id
                   and s.status = 'completed'
                   and s.session_type in (
                       'micro_focus_1m', 'quick_focus_2m', 'momentum_focus_5m'
                   )
                   and s.active_seconds >= s.planned_minutes * 60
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
    'Internal: unlocks at most one instance per (user, definition, scope) from net verified XP/history. Momentum achievements require a completed short session that reached its planned active duration. Never revokes an existing instance.';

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
        and new.active_seconds >= new.planned_minutes * 60
    )
    execute function public.fn_rank_achievement_checkpoint();

commit;
