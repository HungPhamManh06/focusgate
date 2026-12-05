-- =============================================================================
-- FocusGate – 0025 LIFE RANK: challenge integrity fixes
--
-- Phase 6 pre-flight. Migrations 0022, 0023 and 0024 are already applied and
-- stay immutable; everything here is additive or a `create or replace`.
--
-- Three defects from Phase 5 are fixed:
--
--   1. Assignments used to be materialised only by `rpc_get_rank_challenges()`.
--      A user who completed work before opening /rank therefore had the event
--      dropped: the task/focus triggers only scanned rows that already existed.
--      The processing functions now ensure the current season's daily quests,
--      weekly quests (and, for focus, the personal boss) *before* they look for
--      challenges to advance, so the very first verified event can count.
--
--   2. `rank_quests` was unique on (user_id, period, period_key, template_id).
--      `period_key` encodes a local date, not a season, so a timezone change
--      could make a new season produce the same key as an old season and the
--      insert would collide. The unique key now includes `season_id` and the
--      assignment existence check is season-aware too.
--
--   3. Two Health quest templates implied that synced health metrics (steps,
--      sleep, calories) advance a quest. They do not: `daily_health_metrics` is
--      written by the client under an owner-all RLS policy and is never a
--      verified challenge source. The templates now describe exactly what the
--      backend processes — a Health-domain plan task or a valid linked Health
--      focus session. Existing quest instances keep their text snapshots.
-- =============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. Season-aware quest uniqueness
-- ---------------------------------------------------------------------------
-- Same rows, same history: only the constraint changes. `drop constraint if
-- exists` keeps this safe on a database that already ran the statement.
alter table public.rank_quests
    drop constraint if exists rank_quests_period_unique;

do $$
begin
    if not exists (
        select 1 from pg_constraint
        where conname = 'rank_quests_season_period_unique'
          and conrelid = 'public.rank_quests'::regclass
    ) then
        alter table public.rank_quests
            add constraint rank_quests_season_period_unique
            unique (user_id, season_id, period, period_key, template_id);
    end if;
end $$;

-- The history read filters on (user, period, status, expiry); season-scoped
-- lookups are covered by the unique index above plus this one.
create index if not exists ix_rank_quests_user_season_period
    on public.rank_quests (user_id, season_id, period, status);

-- ---------------------------------------------------------------------------
-- 2. Deterministic, season-aware assignment
-- ---------------------------------------------------------------------------
-- Recreated from 0024 with two changes:
--   * the "this period is already assigned" check includes `season_id`, so a
--     new season is never blocked by an old season's identical period key;
--   * the insert targets the new unique key.
--
-- Everything else is unchanged: the per-period advisory lock, the early return
-- for an existing active assignment, the deterministic hash rotation over the
-- ordered catalog, and the expiry of anything from a finished season.
create or replace function public.fn_rank_ensure_quests(
    p_user_id uuid,
    p_season_id uuid,
    p_period text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    c_daily_count constant integer := 3;
    c_weekly_count constant integer := 2;
    v_tz text;
    v_window record;
    v_total integer;
    v_count integer;
    v_offset bigint;
    v_has_active boolean;
    v_template public.rank_quest_templates%rowtype;
    i integer;
begin
    if p_user_id is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;
    if p_season_id is null then
        raise exception 'invalid_input: a season is required' using errcode = '22023';
    end if;
    if p_period not in ('daily', 'weekly') then
        raise exception 'invalid_input: unknown quest period' using errcode = '22023';
    end if;

    perform set_config('focusgate.rank', 'on', true);

    -- Serialize assignment per user and period so two page loads cannot race.
    perform pg_advisory_xact_lock(
        hashtextextended('rank-quests:' || p_user_id::text || ':' || p_period, 0)
    );

    -- Expire anything whose window is over, and anything bound to an old season:
    -- progress never carries into a new season.
    update public.rank_quests
       set status = 'expired', updated_at = now()
     where user_id = p_user_id
       and status = 'active'
       and (expires_at <= now() or season_id <> p_season_id);

    -- An active assignment stays as it is. A profile timezone change mid-period
    -- therefore never rewrites the quests the user is already working on.
    select exists (
        select 1 from public.rank_quests
         where user_id = p_user_id
           and season_id = p_season_id
           and period = p_period
           and status = 'active'
           and starts_at <= now()
           and expires_at > now()
    ) into v_has_active;
    if v_has_active then
        return;
    end if;

    select pr.timezone into v_tz from public.profiles pr where pr.id = p_user_id;
    if v_tz is null or not exists (
        select 1 from pg_timezone_names tz where tz.name = v_tz
    ) then
        v_tz := 'UTC';
    end if;

    select * into v_window
      from public.fn_rank_period_window(p_period, v_tz, now());

    -- This period is already assigned in *this* season (for example every quest
    -- was completed): never generate a second batch for the same window. A row
    -- from an earlier season with the same local period key is not this season.
    if exists (
        select 1 from public.rank_quests
         where user_id = p_user_id
           and season_id = p_season_id
           and period = p_period
           and period_key = v_window.period_key
    ) then
        return;
    end if;

    select count(*)::integer into v_total
      from public.rank_quest_templates
     where period = p_period and is_active;

    if v_total = 0 then
        return;
    end if;

    v_count := least(
        case when p_period = 'daily' then c_daily_count else c_weekly_count end,
        v_total
    );

    -- Deterministic per (user, period key): a birthday-free rotation over the
    -- ordered catalog, so the same user always receives the same set for a
    -- period and two users get different sets.
    v_offset := abs(
        hashtextextended(p_user_id::text || ':' || v_window.period_key || ':' || p_period, 0)
    );

    for i in 0..(v_count - 1) loop
        select * into v_template
          from (
              select t.*, row_number() over (order by t.sort_order, t.slug) as rn
                from public.rank_quest_templates t
               where t.period = p_period and t.is_active
          ) ordered
         where ordered.rn = ((v_offset + i) % v_total) + 1;

        if not found then
            continue;
        end if;

        insert into public.rank_quests
            (user_id, template_id, season_id,
             title_en, title_vi, description_en, description_vi,
             domain, difficulty, metric, target, xp_reward,
             period, period_key, starts_at, expires_at, timezone_snapshot)
        values
            (p_user_id, v_template.id, p_season_id,
             v_template.title_en, v_template.title_vi,
             v_template.description_en, v_template.description_vi,
             v_template.domain, v_template.difficulty, v_template.metric,
             v_template.target, v_template.xp_reward,
             p_period, v_window.period_key, v_window.starts_at, v_window.expires_at, v_tz)
        on conflict (user_id, season_id, period, period_key, template_id) do nothing;
    end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. First verified event materialises the challenges it can advance
-- ---------------------------------------------------------------------------
-- The remaining bodies are 0024's, unchanged; only the "ensure" preamble is new.
-- It runs inside the caller's transaction, uses the same deterministic
-- assignment, and cannot duplicate a batch (the per-period lock and the unique
-- key still guard it).

create or replace function public.fn_rank_process_task_completion(
    p_user_id uuid,
    p_domain text,
    p_source_id uuid,
    p_occurred_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_season public.rank_seasons%rowtype;
    v_quest record;
    v_local_date date;
begin
    if p_user_id is null or p_source_id is null then
        return;
    end if;

    v_season := public.fn_rank_ensure_season(p_user_id);

    -- Materialise this season's assignments before searching for one to move,
    -- so a task completed before the user ever opened /rank still counts.
    perform public.fn_rank_ensure_quests(p_user_id, v_season.id, 'daily');
    perform public.fn_rank_ensure_quests(p_user_id, v_season.id, 'weekly');

    for v_quest in
        select q.id, q.metric, q.timezone_snapshot
          from public.rank_quests q
         where q.user_id = p_user_id
           and q.season_id = v_season.id
           and q.status = 'active'
           and q.domain = p_domain
           and q.metric in ('tasks_completed', 'days')
           and now() < q.expires_at
         order by q.id
    loop
        if v_quest.metric = 'days' then
            v_local_date := (p_occurred_at at time zone v_quest.timezone_snapshot)::date;
            perform public.fn_rank_quest_contribute(
                v_quest.id, p_user_id, 'day:' || v_local_date::text, 1
            );
        else
            perform public.fn_rank_quest_contribute(
                v_quest.id, p_user_id, 'task:' || p_source_id::text, 1
            );
        end if;
    end loop;
end;
$$;

create or replace function public.fn_rank_process_focus_completion(
    p_user_id uuid,
    p_domain text,
    p_source_id uuid,
    p_credited_minutes integer,
    p_occurred_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_season public.rank_seasons%rowtype;
    v_quest record;
    v_boss public.rank_bosses%rowtype;
    v_local_date date;
begin
    if p_user_id is null or p_source_id is null then
        return;
    end if;
    if p_credited_minutes is null or p_credited_minutes <= 0 then
        return;
    end if;

    v_season := public.fn_rank_ensure_season(p_user_id);

    -- Same reasoning as the task path: the first valid session of a season must
    -- be able to hit the quests and the boss it just caused to exist.
    perform public.fn_rank_ensure_quests(p_user_id, v_season.id, 'daily');
    perform public.fn_rank_ensure_quests(p_user_id, v_season.id, 'weekly');
    perform public.fn_rank_ensure_boss(p_user_id, v_season.id);

    for v_quest in
        select q.id, q.metric, q.timezone_snapshot
          from public.rank_quests q
         where q.user_id = p_user_id
           and q.season_id = v_season.id
           and q.status = 'active'
           and q.domain = p_domain
           and q.metric in ('focus_minutes', 'sessions', 'days')
           and now() < q.expires_at
         order by q.id
    loop
        if v_quest.metric = 'focus_minutes' then
            perform public.fn_rank_quest_contribute(
                v_quest.id, p_user_id, 'focus:' || p_source_id::text, p_credited_minutes
            );
        elsif v_quest.metric = 'sessions' then
            perform public.fn_rank_quest_contribute(
                v_quest.id, p_user_id, 'focus:' || p_source_id::text, 1
            );
        else
            v_local_date := (p_occurred_at at time zone v_quest.timezone_snapshot)::date;
            perform public.fn_rank_quest_contribute(
                v_quest.id, p_user_id, 'day:' || v_local_date::text, 1
            );
        end if;
    end loop;

    select * into v_boss from public.rank_bosses
     where user_id = p_user_id
       and season_id = v_season.id
       and status = 'active'
       and now() < ends_at;

    if found and v_boss.domain = p_domain then
        perform public.fn_rank_boss_contribute(
            v_boss.id, p_user_id, 'focus:' || p_source_id::text, p_credited_minutes
        );
    end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Health quest text now matches the verified source
-- ---------------------------------------------------------------------------
-- `daily_health_metrics` (steps/sleep/calories) is client-written under an
-- owner-all policy in 0013 and is deliberately NOT a challenge source. Only the
-- two verified Health events exist: completing a Health-domain plan task, and a
-- valid linked focus session on a Health task. The templates say exactly that.
update public.rank_quest_templates
   set title_en = 'Health habit block',
       title_vi = 'Khối thói quen sức khỏe',
       description_en = 'Complete a Health plan task or a valid Health focus session today.',
       description_vi = 'Hoàn thành một nhiệm vụ sức khỏe trong kế hoạch hoặc một phiên tập trung sức khỏe hợp lệ hôm nay.'
 where slug = 'daily-move-body';

update public.rank_quest_templates
   set description_en = 'Stay active on 5 different days with Health plan tasks or valid Health focus sessions.',
       description_vi = 'Duy trì hoạt động vào 5 ngày khác nhau bằng nhiệm vụ sức khỏe hoặc phiên tập trung sức khỏe hợp lệ.'
 where slug = 'weekly-health-consistency';

-- Existing `rank_quests` rows keep their own text snapshot from 0024, so history
-- and any in-flight assignment read exactly as they did when assigned.

-- ---------------------------------------------------------------------------
-- 5. Privileges
-- ---------------------------------------------------------------------------
-- `create or replace` keeps the existing grants, but re-asserting them makes the
-- security boundary explicit and survives a future `drop function`.
revoke all on function public.fn_rank_ensure_quests(uuid, uuid, text)
    from public, anon, authenticated;
revoke all on function public.fn_rank_process_task_completion(uuid, text, uuid, timestamptz)
    from public, anon, authenticated;
revoke all on function public.fn_rank_process_focus_completion(uuid, text, uuid, integer, timestamptz)
    from public, anon, authenticated;

commit;
