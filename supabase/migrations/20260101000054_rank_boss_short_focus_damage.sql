-- =============================================================================
-- FocusGate – 0054 LIFE RANK: Mood Recovery / short focus sessions damage Boss
--
-- Migration 0038 keeps short sessions (micro_focus_1m, quick_focus_2m,
-- momentum_focus_5m) out of legacy focus credit: they store time in
-- `active_seconds` with `is_valid = false` and `credited_minutes = 0`.
-- Migration 0053 made the challenge trigger fire for valid credited sessions
-- only, so Mood Recovery and Momentum minutes never damaged the Season Boss.
--
-- Rule after this migration:
--   1. A completed short session with active_seconds > 0 deals Boss damage.
--   2. Damage minutes = max(1, ceil(active_seconds / 60)), so a 59-second
--      session still counts as 1 minute.
--   3. Domain follows the same rule as 0053/0049: an unlinked session uses the
--      `personal` domain; a task-linked session uses the task's effective
--      domain. The 1.5x weakness multiplier still applies.
--   4. Short sessions stay out of standard focus XP and quests; they only deal
--      Boss damage. Idempotency key `focus:<session_id>` prevents duplicates.
--   5. Existing completed short sessions inside the current active Boss window
--      are backfilled once, in the same idempotent way.
-- =============================================================================

begin;

create or replace function public.fn_rank_challenge_focus_completion()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_task public.tasks%rowtype;
    v_domain text;
    v_minutes integer;
    v_season public.rank_seasons%rowtype;
    v_boss public.rank_bosses%rowtype;
    v_damage integer;
    v_is_standard boolean := coalesce(new.session_type, 'standard_focus') = 'standard_focus';
begin
    if new.status <> 'completed' then
        return new;
    end if;

    if v_is_standard then
        if not new.is_valid or new.credited_minutes <= 0 then
            return new;
        end if;
        v_minutes := new.credited_minutes;
    else
        if new.active_seconds is null or new.active_seconds <= 0 then
            return new;
        end if;
        -- A started minute counts: 59 seconds -> 1 minute.
        v_minutes := greatest(1, ceil(new.active_seconds / 60.0)::integer);
    end if;

    if new.task_id is null then
        -- Same domain rule as migration 0049's focus XP trigger.
        v_domain := 'personal';
    else
        select * into v_task from public.tasks
         where id = new.task_id and user_id = new.user_id;

        if not found then
            return new;
        end if;

        v_domain := public.fn_rank_effective_domain(v_task.rank_domain, v_task.category);
    end if;

    if v_is_standard then
        perform public.fn_rank_process_focus_completion(
            new.user_id, v_domain, new.id, new.credited_minutes, coalesce(new.ended_at, now())
        );
        return new;
    end if;

    -- Short session: Boss damage only, no standard focus XP or quest progress.
    v_season := public.fn_rank_ensure_season(new.user_id);
    perform public.fn_rank_ensure_boss(new.user_id, v_season.id);

    select * into v_boss from public.rank_bosses
     where user_id = new.user_id
       and season_id = v_season.id
       and status = 'active'
       and now() < ends_at;

    if found then
        v_damage := case
            when v_boss.domain = v_domain then
                greatest(v_minutes, round(v_minutes * 1.5)::integer)
            else
                v_minutes
        end;

        perform public.fn_rank_boss_contribute(
            v_boss.id, new.user_id, 'focus:' || new.id::text, v_damage
        );
    end if;

    return new;
end;
$$;

drop trigger if exists trg_rank_challenge_focus_completion on public.focus_sessions;
create trigger trg_rank_challenge_focus_completion
    after update on public.focus_sessions
    for each row
    when (
        old.status is distinct from 'completed'
        and new.status = 'completed'
        and (
            (
                coalesce(new.session_type, 'standard_focus') = 'standard_focus'
                and new.is_valid
                and new.credited_minutes > 0
            )
            or (
                coalesce(new.session_type, 'standard_focus') <> 'standard_focus'
                and new.active_seconds > 0
            )
        )
    )
    execute function public.fn_rank_challenge_focus_completion();

revoke all on function public.fn_rank_challenge_focus_completion()
    from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Backfill: completed short sessions during the current active Boss window
-- ---------------------------------------------------------------------------
do $$
declare
    r record;
    v_task public.tasks%rowtype;
    v_has_task boolean;
    v_domain text;
    v_minutes integer;
    v_damage integer;
begin
    for r in
        select s.id, s.user_id, s.task_id, s.active_seconds,
               b.id as boss_id, b.domain as boss_domain
          from public.rank_bosses b
          join public.focus_sessions s
            on s.user_id = b.user_id
           and s.ended_at >= b.starts_at
         where b.status = 'active'
           and now() < b.ends_at
           and s.status = 'completed'
           and coalesce(s.session_type, 'standard_focus') <> 'standard_focus'
           and s.active_seconds > 0
         order by s.ended_at, s.id
    loop
        v_has_task := false;
        if r.task_id is not null then
            select * into v_task from public.tasks
             where id = r.task_id and user_id = r.user_id;
            v_has_task := found;
        end if;

        if v_has_task then
            v_domain := public.fn_rank_effective_domain(v_task.rank_domain, v_task.category);
        else
            v_domain := 'personal';
        end if;

        v_minutes := greatest(1, ceil(r.active_seconds / 60.0)::integer);
        v_damage := case
            when r.boss_domain = v_domain then
                greatest(v_minutes, round(v_minutes * 1.5)::integer)
            else
                v_minutes
        end;

        perform public.fn_rank_boss_contribute(
            r.boss_id, r.user_id, 'focus:' || r.id::text, v_damage
        );
    end loop;
end $$;

commit;
