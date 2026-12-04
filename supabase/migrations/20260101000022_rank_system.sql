-- =============================================================================
-- FocusGate – 0022 LIFE RANK: seasons, immutable XP ledger and XP awards
--
-- Phase 2 scope: database + server-side XP engine only. No dashboard, quest or
-- achievement UI is created here.
--
-- Design rules enforced by this migration:
--   1. XP is never written by a client. `rank_xp_ledger` and `rank_seasons` are
--      SELECT-only for `authenticated`, and a guard trigger refuses every write
--      that is not made by the rank engine (`focusgate.rank = 'on'`), mirroring
--      the reward guard introduced in 0001.
--   2. The ledger is append-only history. A new season never deletes or moves
--      older rows: season XP is a filtered SUM, lifetime XP is the full SUM.
--   3. XP is awarded only from backend-verified transitions (a daily plan task
--      being completed, a valid focus session being completed), never from a
--      client-supplied amount.
--   4. One active season per user, 30 local calendar days long, `ends_at`
--      exclusive, driven by the timezone snapshot stored on the season.
-- =============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. Task → RankDomain mapping
-- ---------------------------------------------------------------------------
-- `rank_domain` is an explicit override. When it is NULL the task's category is
-- mapped with `fn_rank_domain_from_category`. TaskCategory itself is unchanged,
-- so the existing Task API keeps working.
alter table public.tasks
    add column if not exists rank_domain text;

do $$
begin
    if not exists (
        select 1 from pg_constraint
        where conname = 'tasks_rank_domain_check'
          and conrelid = 'public.tasks'::regclass
    ) then
        alter table public.tasks
            add constraint tasks_rank_domain_check
            check (
                rank_domain is null
                or rank_domain in ('knowledge', 'english', 'career', 'health', 'personal')
            );
    end if;
end $$;

create or replace function public.fn_rank_domain_from_category(p_category public.task_category)
returns text
language sql
immutable
as $$
    select case p_category
        when 'study' then 'knowledge'
        when 'work' then 'career'
        when 'health' then 'health'
        else 'personal'   -- personal, finance, other
    end;
$$;

-- Single place that decides a task's domain: explicit override wins, otherwise
-- the category mapping. Used by both the task and the focus award triggers.
create or replace function public.fn_rank_effective_domain(
    p_rank_domain text,
    p_category public.task_category
)
returns text
language sql
immutable
as $$
    select coalesce(p_rank_domain, public.fn_rank_domain_from_category(p_category));
$$;

-- ---------------------------------------------------------------------------
-- 2. rank_seasons – one competitive window per user
-- ---------------------------------------------------------------------------
create table if not exists public.rank_seasons (
    id                uuid primary key default gen_random_uuid(),
    user_id           uuid not null references public.profiles (id) on delete cascade,
    season_number     integer not null check (season_number >= 1),
    label             text not null check (char_length(label) between 1 and 80),
    starts_at         timestamptz not null,
    ends_at           timestamptz not null,
    timezone_snapshot text not null check (char_length(timezone_snapshot) between 1 and 64),
    status            text not null default 'active' check (status in ('active', 'completed')),
    created_at        timestamptz not null default now(),
    completed_at      timestamptz,
    constraint rank_seasons_window check (starts_at < ends_at),
    constraint rank_seasons_completion_state check (
        (status = 'active' and completed_at is null)
        or (status = 'completed' and (completed_at is null or completed_at >= starts_at))
    ),
    constraint rank_seasons_user_number_unique unique (user_id, season_number),
    -- Supports the composite ownership foreign key from the ledger.
    constraint rank_seasons_id_user_unique unique (id, user_id)
);

-- At most one active season per user, enforced by storage, not convention.
create unique index if not exists ux_rank_seasons_one_active
    on public.rank_seasons (user_id)
    where status = 'active';

create index if not exists ix_rank_seasons_user_status
    on public.rank_seasons (user_id, status, starts_at desc);

-- ---------------------------------------------------------------------------
-- 3. rank_xp_ledger – append-only XP history
-- ---------------------------------------------------------------------------
create table if not exists public.rank_xp_ledger (
    id                uuid primary key default gen_random_uuid(),
    user_id           uuid not null references public.profiles (id) on delete cascade,
    season_id         uuid not null,
    domain            text not null check (
        domain in ('knowledge', 'english', 'career', 'health', 'personal')
    ),
    xp                integer not null check (xp <> 0 and xp between -10000 and 10000),
    source            text not null check (
        source in (
            'quest', 'focus_session', 'task_completion', 'streak',
            'achievement', 'season', 'adjustment'
        )
    ),
    source_id         uuid,
    idempotency_key   text not null check (char_length(idempotency_key) between 8 and 200),
    earned_on         date not null,
    timezone_snapshot text not null check (char_length(timezone_snapshot) between 1 and 64),
    metadata          jsonb not null default '{}'::jsonb,
    created_at        timestamptz not null default now(),
    -- Composite ownership: a ledger row can never point at another user's season.
    constraint rank_xp_ledger_season_owner
        foreign key (season_id, user_id) references public.rank_seasons (id, user_id)
        on delete restrict,
    constraint rank_xp_ledger_idempotent unique (user_id, idempotency_key),
    -- A verified source event can only ever be awarded once. NULL source_id
    -- (e.g. manual adjustments) is exempt because SQL treats NULLs as distinct.
    constraint rank_xp_ledger_source_event unique (user_id, source, source_id)
);

create index if not exists ix_rank_xp_ledger_user_season
    on public.rank_xp_ledger (user_id, season_id);
create index if not exists ix_rank_xp_ledger_user_earned_on
    on public.rank_xp_ledger (user_id, earned_on);
create index if not exists ix_rank_xp_ledger_user_created
    on public.rank_xp_ledger (user_id, created_at desc);
create index if not exists ix_rank_xp_ledger_season_domain
    on public.rank_xp_ledger (season_id, domain);

-- ---------------------------------------------------------------------------
-- 4. Write guard: only the rank engine may touch rank state
-- ---------------------------------------------------------------------------
create or replace function public.fn_rank_write_guard()
returns trigger
language plpgsql
as $$
begin
    if coalesce(current_setting('focusgate.rank', true), '') <> 'on' then
        raise exception 'Rank state is written by the FocusGate backend only.'
            using errcode = '42501';
    end if;
    if tg_op = 'DELETE' then
        return old;
    end if;
    return new;
end;
$$;

drop trigger if exists trg_rank_seasons_no_direct_write on public.rank_seasons;
create trigger trg_rank_seasons_no_direct_write
    before insert or update or delete on public.rank_seasons
    for each row execute function public.fn_rank_write_guard();

drop trigger if exists trg_rank_xp_ledger_no_direct_write on public.rank_xp_ledger;
create trigger trg_rank_xp_ledger_no_direct_write
    before insert or update or delete on public.rank_xp_ledger
    for each row execute function public.fn_rank_write_guard();

-- ---------------------------------------------------------------------------
-- 5. RLS and privileges
-- ---------------------------------------------------------------------------
alter table public.rank_seasons enable row level security;
alter table public.rank_xp_ledger enable row level security;

drop policy if exists rank_seasons_select on public.rank_seasons;
create policy rank_seasons_select on public.rank_seasons
    for select to authenticated using (user_id = auth.uid());

drop policy if exists rank_xp_ledger_select on public.rank_xp_ledger;
create policy rank_xp_ledger_select on public.rank_xp_ledger
    for select to authenticated using (user_id = auth.uid());

-- Read-only for clients. Seasons and XP are created exclusively inside
-- SECURITY DEFINER functions that re-validate every event.
grant select on public.rank_seasons, public.rank_xp_ledger to authenticated;
revoke insert, update, delete, truncate on public.rank_seasons from authenticated, anon;
revoke insert, update, delete, truncate on public.rank_xp_ledger from authenticated, anon;

-- ---------------------------------------------------------------------------
-- 6. Season lifecycle
-- ---------------------------------------------------------------------------
-- Returns the user's current season, creating it when the previous one ended.
--
-- Invariants:
--   * exactly one active season per user (partial unique index + per-user lock);
--   * a season lasts 30 local calendar days, starting at local midnight in the
--     timezone snapshot taken when the season is created;
--     `ends_at` is exclusive (`now() < ends_at`);
--   * the next season starts exactly at the previous `ends_at`, so an event that
--     happens just after a boundary can never fall into a gap;
--   * changing the profile timezone never rewrites an existing season's
--     boundaries – only new seasons use the current timezone;
--   * time spent away from FocusGate is covered by consecutive seasons, which
--     are completed immediately when they are already over.
create or replace function public.fn_rank_ensure_season(p_user_id uuid)
returns public.rank_seasons
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    c_season_days constant integer := 30;
    c_max_transitions constant integer := 240;
    v_tz text;
    v_season public.rank_seasons%rowtype;
    v_next_number integer;
    v_start timestamptz;
    v_end timestamptz;
    v_transitions integer := 0;
begin
    if p_user_id is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    -- Serialize season creation per user so two concurrent awards cannot create
    -- two active seasons.
    perform pg_advisory_xact_lock(hashtextextended('rank-season:' || p_user_id::text, 0));

    select pr.timezone into v_tz from public.profiles pr where pr.id = p_user_id;
    if v_tz is null or not exists (
        select 1 from pg_timezone_names tz where tz.name = v_tz
    ) then
        v_tz := 'UTC';
    end if;

    loop
        v_transitions := v_transitions + 1;
        if v_transitions > c_max_transitions then
            raise exception 'rank_season_overflow: too many expired seasons to close'
                using errcode = '55000';
        end if;

        select * into v_season from public.rank_seasons
        where user_id = p_user_id and status = 'active'
        for update;

        if found then
            if now() < v_season.ends_at then
                return v_season;
            end if;

            -- Close the expired season at its own boundary, not at now().
            perform set_config('focusgate.rank', 'on', true);
            update public.rank_seasons
            set status = 'completed', completed_at = v_season.ends_at
            where id = v_season.id;

            v_next_number := v_season.season_number + 1;
            v_start := v_season.ends_at;
        else
            select max(rs.season_number) into v_next_number
            from public.rank_seasons rs
            where rs.user_id = p_user_id;

            if v_next_number is null then
                v_next_number := 1;
                -- Local midnight "today" in the user's timezone.
                v_start := ((date_trunc('day', now() at time zone v_tz))::timestamp)
                    at time zone v_tz;
            else
                select rs.ends_at into v_start
                from public.rank_seasons rs
                where rs.user_id = p_user_id and rs.season_number = v_next_number;
                v_next_number := v_next_number + 1;
            end if;
        end if;

        -- 30 local calendar days from the local date of v_start.
        v_end := ((
            date_trunc('day', v_start at time zone v_tz)
                + make_interval(days => c_season_days)
        )::timestamp) at time zone v_tz;

        perform set_config('focusgate.rank', 'on', true);
        insert into public.rank_seasons
            (user_id, season_number, label, starts_at, ends_at, timezone_snapshot, status)
        values
            (p_user_id, v_next_number, 'Season ' || v_next_number, v_start, v_end, v_tz, 'active')
        returning * into v_season;

        if now() < v_season.ends_at then
            return v_season;
        end if;
    end loop;
end;
$$;

-- Public, authenticated entry point. It never accepts a user id or a
-- timezone: both are derived from the session and the stored profile.
create or replace function public.rpc_ensure_current_rank_season()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_season public.rank_seasons;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    v_season := public.fn_rank_ensure_season(v_uid);

    return jsonb_build_object(
        'seasonId', v_season.id,
        'seasonNumber', v_season.season_number,
        'label', v_season.label,
        'startsAt', v_season.starts_at,
        'endsAt', v_season.ends_at,
        'timezone', v_season.timezone_snapshot,
        'status', v_season.status,
        'lengthDays', 30
    );
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. XP award engine
-- ---------------------------------------------------------------------------
-- Internal helper. It is intentionally not callable by clients: a caller must
-- supply the XP amount, so exposing it would let an authenticated user mint XP.
-- Only the verified task/focus triggers below call it.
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
    c_daily_cap constant integer := 120;
    v_season public.rank_seasons%rowtype;
    v_tz text;
    v_earned_on date;
    v_existing public.rank_xp_ledger%rowtype;
    v_used integer;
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
        'achievement', 'season', 'adjustment'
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
            'earnedOn', v_existing.earned_on
        );
    end if;

    -- Resolve (and if needed roll over) the season before computing the local day.
    v_season := public.fn_rank_ensure_season(p_user_id);
    v_tz := v_season.timezone_snapshot;
    v_earned_on := (now() at time zone v_tz)::date;

    -- Atomic daily cap: every award for the same user and local day is serialized,
    -- so two devices completing events at the same time cannot both pass the check.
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
            'earnedOn', v_existing.earned_on
        );
    end if;

    v_award := p_xp;

    if p_xp > 0 then
        select coalesce(sum(xp), 0)::integer into v_used
        from public.rank_xp_ledger
        where user_id = p_user_id and earned_on = v_earned_on and xp > 0;

        v_award := least(p_xp, greatest(c_daily_cap - v_used, 0));

        if v_award <= 0 then
            return jsonb_build_object(
                'awarded', false, 'duplicate', false, 'capped', true, 'xp', 0,
                'requestedXp', p_xp, 'dailyXp', v_used, 'dailyCap', c_daily_cap,
                'seasonId', v_season.id, 'earnedOn', v_earned_on
            );
        end if;
    end if;

    perform set_config('focusgate.rank', 'on', true);

    insert into public.rank_xp_ledger
        (user_id, season_id, domain, xp, source, source_id, idempotency_key,
         earned_on, timezone_snapshot, metadata)
    values
        (p_user_id, v_season.id, p_domain, v_award, p_source, p_source_id,
         p_idempotency_key, v_earned_on, v_tz, p_metadata)
    returning * into v_ledger;

    return jsonb_build_object(
        'awarded', true, 'duplicate', false, 'capped', v_award <> p_xp,
        'xp', v_ledger.xp, 'requestedXp', p_xp,
        'ledgerId', v_ledger.id, 'seasonId', v_ledger.season_id,
        'earnedOn', v_ledger.earned_on, 'dailyCap', c_daily_cap
    );
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Function privileges
-- ---------------------------------------------------------------------------
revoke all on function public.fn_rank_ensure_season(uuid) from public, anon, authenticated;
revoke all on function public.fn_rank_award_xp(uuid, text, integer, text, uuid, text, jsonb)
    from public, anon, authenticated;

revoke all on function public.rpc_ensure_current_rank_season() from public, anon;
grant execute on function public.rpc_ensure_current_rank_season() to authenticated;

-- ---------------------------------------------------------------------------
-- 9. Verified event triggers
-- ---------------------------------------------------------------------------
-- XP is awarded from state transitions that only the audited RPCs can perform:
--   * a daily plan task going from not-completed to completed;
--   * a focus session going to completed with is_valid = true and credited time.
-- The triggers read the kind/domain/credited minutes from the stored row, so a
-- client cannot choose an XP amount. Cancellation, replays and invalid sessions
-- never fire the award path.

create or replace function public.fn_rank_award_task_completion()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_task public.tasks%rowtype;
    v_domain text;
    v_xp integer;
begin
    select * into v_task from public.tasks
    where id = new.task_id and user_id = new.user_id;

    if not found then
        return new;
    end if;

    v_domain := public.fn_rank_effective_domain(v_task.rank_domain, v_task.category);
    v_xp := case new.kind
        when 'must_do' then 15
        when 'should_do' then 10
        when 'bonus' then 5
        else 0
    end;

    if v_xp <= 0 then
        return new;
    end if;

    perform public.fn_rank_award_xp(
        new.user_id,
        v_domain,
        v_xp,
        'task_completion',
        new.id,
        'task_completion:' || new.id::text,
        jsonb_build_object(
            'planTaskId', new.id,
            'taskId', new.task_id,
            'planId', new.plan_id,
            'kind', new.kind,
            'domainOverride', v_task.rank_domain
        )
    );

    return new;
end;
$$;

drop trigger if exists trg_rank_task_completion on public.daily_plan_tasks;
create trigger trg_rank_task_completion
    after update on public.daily_plan_tasks
    for each row
    when (old.completed_at is null and new.completed_at is not null)
    execute function public.fn_rank_award_task_completion();

create or replace function public.fn_rank_award_focus_completion()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_task public.tasks%rowtype;
    v_domain text;
    v_xp integer;
begin
    -- Focus XP requires a linked task: it is the only verified domain source.
    if new.task_id is null then
        return new;
    end if;

    select * into v_task from public.tasks
    where id = new.task_id and user_id = new.user_id;

    if not found then
        return new;
    end if;

    -- One 5 XP block per started 25 credited minutes: floor(credited / 25) * 5.
    v_xp := (new.credited_minutes / 25) * 5;

    if v_xp <= 0 then
        return new;
    end if;

    v_domain := public.fn_rank_effective_domain(v_task.rank_domain, v_task.category);

    perform public.fn_rank_award_xp(
        new.user_id,
        v_domain,
        v_xp,
        'focus_session',
        new.id,
        'focus_session:' || new.id::text,
        jsonb_build_object(
            'sessionId', new.id,
            'taskId', new.task_id,
            'planId', new.daily_plan_id,
            'creditedMinutes', new.credited_minutes,
            'domainOverride', v_task.rank_domain
        )
    );

    return new;
end;
$$;

drop trigger if exists trg_rank_focus_completion on public.focus_sessions;
create trigger trg_rank_focus_completion
    after update on public.focus_sessions
    for each row
    when (
        old.status is distinct from 'completed'
        and new.status = 'completed'
        and new.is_valid
        and new.credited_minutes > 0
        and new.task_id is not null
    )
    execute function public.fn_rank_award_focus_completion();

-- Trigger functions are invoked by the trigger manager, never by a client.
revoke all on function public.fn_rank_award_task_completion() from public, anon, authenticated;
revoke all on function public.fn_rank_award_focus_completion() from public, anon, authenticated;
revoke all on function public.fn_rank_write_guard() from public, anon, authenticated;

commit;
