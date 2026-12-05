-- =============================================================================
-- FocusGate – 0024 LIFE RANK: verified quests and season boss challenges
--
-- Phase 5 scope: a database-backed challenge system on top of the existing rank
-- engine. Migrations 0022 and 0023 are not modified; everything here is
-- additive or a `create or replace` of an existing function.
--
-- Design rules enforced by this migration:
--   1. The client never decides progress and never sends an XP amount. Quest and
--      boss progress comes only from the same verified transitions that already
--      award rank XP: a `daily_plan_tasks.completed_at` NULL → NOT NULL change,
--      and a focus session becoming completed + valid + credited + task-linked.
--   2. Every reward goes through `fn_rank_award_xp`, so the 120 XP daily cap,
--      season assignment, idempotency and the ledger stay authoritative. There
--      is no separate XP ledger and no client-callable award function.
--   3. Quest and boss rows are SELECT-only for `authenticated`; a guard trigger
--      refuses every write that is not made by the challenge engine
--      (`focusgate.rank = 'on'`), mirroring migration 0022.
--   4. Assignments are deterministic per (user, period, period key). They are
--      created inside a per-period advisory lock with a unique index behind
--      them, so repeated reads and simultaneous requests cannot duplicate them.
--   5. A period is a *local calendar* window in the timezone snapshot taken at
--      assignment time. Changing the profile timezone never rewrites an active
--      assignment; only the next period uses the new zone.
--   6. The boss is personal: one row per (user, season), driven by verified
--      credited focus minutes in one domain. It is never global or multiplayer.
-- =============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. New XP source: boss
-- ---------------------------------------------------------------------------
-- The ledger `source` set is a CHECK constraint from 0022. Add `boss` without
-- touching existing rows: the vocabulary stays a closed list, it just grew.
alter table public.rank_xp_ledger
    drop constraint if exists rank_xp_ledger_source_check;

alter table public.rank_xp_ledger
    add constraint rank_xp_ledger_source_check
    check (
        source in (
            'quest', 'focus_session', 'task_completion', 'streak',
            'achievement', 'season', 'boss', 'adjustment'
        )
    );

-- Recreated from 0023 with exactly one behavioural change: `boss` is accepted
-- as an XP source. Every cap, idempotency and season rule is unchanged.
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
            'earnedOn', v_existing.earned_on
        );
    end if;

    -- Resolve (and if needed roll over) the season before computing the local day.
    v_season := public.fn_rank_ensure_season(p_user_id);
    v_tz := v_season.timezone_snapshot;
    v_earned_on := (now() at time zone v_tz)::date;

    -- Atomic daily cap: every award for the same user and local day is serialized.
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
        where user_id = p_user_id
          and earned_on = v_earned_on
          and timezone_snapshot = v_tz
          and xp > 0;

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
-- 2. rank_quest_templates – the fixed, system-defined catalog
-- ---------------------------------------------------------------------------
-- Small and balanced on purpose: three daily picks are taken from these eight,
-- two weekly picks from these four. `sort_order` interleaves domains so any
-- consecutive slice of the catalog spans different life areas. Rewards come
-- only from these rows; nothing lets a client choose one.
create table if not exists public.rank_quest_templates (
    id             uuid primary key default gen_random_uuid(),
    slug           text not null unique check (char_length(slug) between 3 and 80),
    period         text not null check (period in ('daily', 'weekly')),
    domain         text not null check (
        domain in ('knowledge', 'english', 'career', 'health', 'personal')
    ),
    difficulty     text not null check (difficulty in ('easy', 'medium', 'hard', 'epic')),
    metric         text not null check (
        metric in ('focus_minutes', 'tasks_completed', 'sessions', 'days')
    ),
    target         integer not null check (target > 0 and target <= 10000),
    xp_reward      integer not null check (xp_reward > 0 and xp_reward <= 10000),
    title_en       text not null check (char_length(title_en) between 1 and 120),
    title_vi       text not null check (char_length(title_vi) between 1 and 120),
    description_en text not null check (char_length(description_en) between 1 and 300),
    description_vi text not null check (char_length(description_vi) between 1 and 300),
    sort_order     integer not null default 0,
    is_active      boolean not null default true,
    created_at     timestamptz not null default now()
);

create index if not exists ix_rank_quest_templates_period
    on public.rank_quest_templates (period, sort_order)
    where is_active;

insert into public.rank_quest_templates
    (slug, period, domain, difficulty, metric, target, xp_reward,
     title_en, title_vi, description_en, description_vi, sort_order)
values
    -- Daily
    ('daily-study-sprint', 'daily', 'knowledge', 'easy', 'tasks_completed', 3, 20,
     'Study sprint', 'Chặng học tập',
     'Complete 3 study tasks today.', 'Hoàn thành 3 nhiệm vụ học tập hôm nay.', 10),
    ('daily-english-block', 'daily', 'english', 'medium', 'focus_minutes', 50, 40,
     'English focus block', 'Khối tập trung tiếng Anh',
     'Bank 50 verified focus minutes on English.', 'Tích 50 phút tập trung hợp lệ cho tiếng Anh.', 20),
    ('daily-two-sessions', 'daily', 'career', 'easy', 'sessions', 2, 20,
     'Two deep sessions', 'Hai phiên sâu',
     'Finish 2 valid focus sessions on career work.',
     'Hoàn thành 2 phiên tập trung hợp lệ cho công việc.', 30),
    ('daily-move-body', 'daily', 'health', 'easy', 'days', 1, 20,
     'Move your body', 'Vận động hôm nay',
     'Log any verified health activity today.', 'Ghi nhận hoạt động sức khỏe hợp lệ hôm nay.', 40),
    ('daily-personal-followthrough', 'daily', 'personal', 'easy', 'tasks_completed', 2, 20,
     'Personal follow-through', 'Hoàn thành việc cá nhân',
     'Complete 2 personal tasks today.', 'Hoàn thành 2 nhiệm vụ cá nhân hôm nay.', 50),
    ('daily-knowledge-deep-dive', 'daily', 'knowledge', 'hard', 'focus_minutes', 75, 70,
     'Knowledge deep dive', 'Đào sâu kiến thức',
     'Bank 75 verified focus minutes on knowledge work.',
     'Tích 75 phút tập trung hợp lệ cho việc học.', 60),
    ('daily-english-reps', 'daily', 'english', 'medium', 'tasks_completed', 2, 40,
     'English practice reps', 'Luyện tiếng Anh',
     'Complete 2 English tasks today.', 'Hoàn thành 2 nhiệm vụ tiếng Anh hôm nay.', 70),
    ('daily-career-momentum', 'daily', 'career', 'hard', 'focus_minutes', 100, 70,
     'Career momentum', 'Đà sự nghiệp',
     'Bank 100 verified focus minutes on career work.',
     'Tích 100 phút tập trung hợp lệ cho công việc.', 80),
    -- Weekly
    ('weekly-knowledge-marathon', 'weekly', 'knowledge', 'hard', 'focus_minutes', 300, 70,
     'Weekly knowledge marathon', 'Marathon kiến thức tuần',
     'Bank 300 verified focus minutes on knowledge this week.',
     'Tích 300 phút tập trung hợp lệ cho việc học trong tuần.', 110),
    ('weekly-english-volume', 'weekly', 'english', 'medium', 'tasks_completed', 10, 40,
     'Weekly English volume', 'Khối lượng tiếng Anh tuần',
     'Complete 10 English tasks this week.', 'Hoàn thành 10 nhiệm vụ tiếng Anh trong tuần.', 120),
    ('weekly-health-consistency', 'weekly', 'health', 'hard', 'days', 5, 70,
     'Weekly health consistency', 'Sức khỏe đều đặn tuần',
     'Be active on 5 different days this week.', 'Vận động vào 5 ngày khác nhau trong tuần.', 130),
    ('weekly-career-volume', 'weekly', 'career', 'epic', 'sessions', 10, 120,
     'Weekly career volume', 'Khối lượng sự nghiệp tuần',
     'Finish 10 valid focus sessions on career work this week.',
     'Hoàn thành 10 phiên tập trung hợp lệ cho công việc trong tuần.', 140)
on conflict (slug) do nothing;

-- ---------------------------------------------------------------------------
-- 3. rank_quests – one assigned instance per (user, period, period key)
-- ---------------------------------------------------------------------------
create table if not exists public.rank_quests (
    id                uuid primary key default gen_random_uuid(),
    user_id           uuid not null references public.profiles (id) on delete cascade,
    template_id       uuid not null references public.rank_quest_templates (id) on delete restrict,
    season_id         uuid not null,
    -- Snapshot of the template text so a later template edit never rewrites
    -- quests that were already assigned (or completed) in an earlier period.
    title_en          text not null check (char_length(title_en) between 1 and 120),
    title_vi          text not null check (char_length(title_vi) between 1 and 120),
    description_en    text not null check (char_length(description_en) between 1 and 300),
    description_vi    text not null check (char_length(description_vi) between 1 and 300),
    domain            text not null check (
        domain in ('knowledge', 'english', 'career', 'health', 'personal')
    ),
    difficulty        text not null check (difficulty in ('easy', 'medium', 'hard', 'epic')),
    metric            text not null check (
        metric in ('focus_minutes', 'tasks_completed', 'sessions', 'days')
    ),
    target            integer not null check (target > 0 and target <= 10000),
    progress          integer not null default 0 check (progress >= 0),
    xp_reward         integer not null check (xp_reward > 0 and xp_reward <= 10000),
    period            text not null check (period in ('daily', 'weekly')),
    period_key        text not null check (char_length(period_key) between 8 and 32),
    starts_at         timestamptz not null,
    expires_at        timestamptz not null,
    timezone_snapshot text not null check (char_length(timezone_snapshot) between 1 and 64),
    status            text not null default 'active'
        check (status in ('active', 'completed', 'expired')),
    completed_at      timestamptz,
    xp_granted        integer not null default 0 check (xp_granted >= 0),
    created_at        timestamptz not null default now(),
    updated_at        timestamptz not null default now(),
    constraint rank_quests_window check (starts_at < expires_at),
    constraint rank_quests_progress_bounded check (progress <= target),
    constraint rank_quests_completion_state check (
        (status = 'completed' and completed_at is not null)
        or (status <> 'completed' and completed_at is null)
    ),
    constraint rank_quests_period_unique unique (user_id, period, period_key, template_id),
    constraint rank_quests_id_user_unique unique (id, user_id),
    constraint rank_quests_season_owner
        foreign key (season_id, user_id) references public.rank_seasons (id, user_id)
        on delete restrict
);

create index if not exists ix_rank_quests_user_period
    on public.rank_quests (user_id, period, status, expires_at desc);
create index if not exists ix_rank_quests_user_history
    on public.rank_quests (user_id, expires_at desc)
    where status in ('completed', 'expired');
create index if not exists ix_rank_quests_season_domain
    on public.rank_quests (season_id, domain);

-- ---------------------------------------------------------------------------
-- 4. rank_quest_contributions – one row per verified source event per quest
-- ---------------------------------------------------------------------------
-- `source_key` is the idempotency identity of the verified event for this quest
-- (`task:<plan task id>`, `focus:<session id>`, `day:<local date>`), so the same
-- event can never move the progress bar twice.
create table if not exists public.rank_quest_contributions (
    id          uuid primary key default gen_random_uuid(),
    quest_id    uuid not null,
    user_id     uuid not null references public.profiles (id) on delete cascade,
    source_key  text not null check (char_length(source_key) between 8 and 200),
    amount      integer not null check (amount > 0),
    occurred_at timestamptz not null default now(),
    created_at  timestamptz not null default now(),
    constraint rank_quest_contributions_once unique (quest_id, source_key),
    constraint rank_quest_contributions_owner
        foreign key (quest_id, user_id) references public.rank_quests (id, user_id)
        on delete cascade
);

-- ---------------------------------------------------------------------------
-- 5. rank_bosses – one personal season boss per user
-- ---------------------------------------------------------------------------
create table if not exists public.rank_bosses (
    id                uuid primary key default gen_random_uuid(),
    user_id           uuid not null references public.profiles (id) on delete cascade,
    season_id         uuid not null,
    title_en          text not null check (char_length(title_en) between 1 and 120),
    title_vi          text not null check (char_length(title_vi) between 1 and 120),
    description_en    text not null check (char_length(description_en) between 1 and 300),
    description_vi    text not null check (char_length(description_vi) between 1 and 300),
    domain            text not null check (
        domain in ('knowledge', 'english', 'career', 'health', 'personal')
    ),
    metric            text not null default 'focus_minutes'
        check (metric in ('focus_minutes')),
    target            integer not null check (target > 0 and target <= 100000),
    progress          integer not null default 0 check (progress >= 0),
    xp_reward         integer not null check (xp_reward > 0 and xp_reward <= 10000),
    status            text not null default 'active'
        check (status in ('active', 'defeated', 'expired')),
    starts_at         timestamptz not null,
    ends_at           timestamptz not null,
    defeated_at       timestamptz,
    xp_granted        integer not null default 0 check (xp_granted >= 0),
    timezone_snapshot text not null check (char_length(timezone_snapshot) between 1 and 64),
    created_at        timestamptz not null default now(),
    updated_at        timestamptz not null default now(),
    constraint rank_bosses_window check (starts_at < ends_at),
    constraint rank_bosses_progress_bounded check (progress <= target),
    constraint rank_bosses_defeat_state check (
        (status = 'defeated' and defeated_at is not null)
        or (status <> 'defeated' and defeated_at is null)
    ),
    constraint rank_bosses_one_per_season unique (user_id, season_id),
    constraint rank_bosses_id_user_unique unique (id, user_id),
    constraint rank_bosses_season_owner
        foreign key (season_id, user_id) references public.rank_seasons (id, user_id)
        on delete restrict
);

create index if not exists ix_rank_bosses_user_status
    on public.rank_bosses (user_id, status);

create table if not exists public.rank_boss_contributions (
    id          uuid primary key default gen_random_uuid(),
    boss_id     uuid not null,
    user_id     uuid not null references public.profiles (id) on delete cascade,
    source_key  text not null check (char_length(source_key) between 8 and 200),
    amount      integer not null check (amount > 0),
    occurred_at timestamptz not null default now(),
    created_at  timestamptz not null default now(),
    constraint rank_boss_contributions_once unique (boss_id, source_key),
    constraint rank_boss_contributions_owner
        foreign key (boss_id, user_id) references public.rank_bosses (id, user_id)
        on delete cascade
);

-- ---------------------------------------------------------------------------
-- 6. Write guard, RLS and privileges
-- ---------------------------------------------------------------------------
-- Same mechanism as `rank_seasons`/`rank_xp_ledger` in 0022: only code that has
-- set the transaction-local `focusgate.rank` flag (the SECURITY DEFINER engine
-- functions below) may write these tables.
create or replace function public.fn_rank_challenge_write_guard()
returns trigger
language plpgsql
as $$
begin
    if coalesce(current_setting('focusgate.rank', true), '') <> 'on' then
        raise exception 'Rank challenge state is written by the FocusGate backend only.'
            using errcode = '42501';
    end if;
    if tg_op = 'DELETE' then
        return old;
    end if;
    return new;
end;
$$;

drop trigger if exists trg_rank_quests_no_direct_write on public.rank_quests;
create trigger trg_rank_quests_no_direct_write
    before insert or update or delete on public.rank_quests
    for each row execute function public.fn_rank_challenge_write_guard();

drop trigger if exists trg_rank_quest_contributions_no_direct_write
    on public.rank_quest_contributions;
create trigger trg_rank_quest_contributions_no_direct_write
    before insert or update or delete on public.rank_quest_contributions
    for each row execute function public.fn_rank_challenge_write_guard();

drop trigger if exists trg_rank_bosses_no_direct_write on public.rank_bosses;
create trigger trg_rank_bosses_no_direct_write
    before insert or update or delete on public.rank_bosses
    for each row execute function public.fn_rank_challenge_write_guard();

drop trigger if exists trg_rank_boss_contributions_no_direct_write
    on public.rank_boss_contributions;
create trigger trg_rank_boss_contributions_no_direct_write
    before insert or update or delete on public.rank_boss_contributions
    for each row execute function public.fn_rank_challenge_write_guard();

alter table public.rank_quests enable row level security;
alter table public.rank_quest_contributions enable row level security;
alter table public.rank_bosses enable row level security;
alter table public.rank_boss_contributions enable row level security;
alter table public.rank_quest_templates enable row level security;

drop policy if exists rank_quests_select on public.rank_quests;
create policy rank_quests_select on public.rank_quests
    for select to authenticated using (user_id = auth.uid());

drop policy if exists rank_quest_contributions_select on public.rank_quest_contributions;
create policy rank_quest_contributions_select on public.rank_quest_contributions
    for select to authenticated using (user_id = auth.uid());

drop policy if exists rank_bosses_select on public.rank_bosses;
create policy rank_bosses_select on public.rank_bosses
    for select to authenticated using (user_id = auth.uid());

drop policy if exists rank_boss_contributions_select on public.rank_boss_contributions;
create policy rank_boss_contributions_select on public.rank_boss_contributions
    for select to authenticated using (user_id = auth.uid());

grant select on
    public.rank_quests,
    public.rank_quest_contributions,
    public.rank_bosses,
    public.rank_boss_contributions,
    public.rank_quest_templates
to authenticated;

revoke insert, update, delete, truncate on
    public.rank_quests,
    public.rank_quest_contributions,
    public.rank_bosses,
    public.rank_boss_contributions,
    public.rank_quest_templates
from authenticated, anon;

-- ---------------------------------------------------------------------------
-- 7. Period resolution
-- ---------------------------------------------------------------------------
-- One place that decides a period window: local calendar boundaries in the given
-- zone, Monday-based weeks and a stable text key. `ends` is exclusive.
create or replace function public.fn_rank_period_window(
    p_period text,
    p_timezone text,
    p_now timestamptz
)
returns table (period_key text, starts_at timestamptz, expires_at timestamptz)
language plpgsql
stable
as $$
declare
    v_local_date date;
    v_start_date date;
    v_span integer;
begin
    if p_period not in ('daily', 'weekly') then
        raise exception 'invalid_input: unknown quest period' using errcode = '22023';
    end if;

    v_local_date := (p_now at time zone p_timezone)::date;

    if p_period = 'daily' then
        v_start_date := v_local_date;
        v_span := 1;
    else
        -- ISO weekday: Monday = 1 … Sunday = 7.
        v_start_date := v_local_date
            - (extract(isodow from v_local_date)::integer - 1);
        v_span := 7;
    end if;

    period_key := to_char(v_start_date, 'YYYY-MM-DD');
    starts_at := (v_start_date::timestamp) at time zone p_timezone;
    expires_at := ((v_start_date + v_span)::timestamp) at time zone p_timezone;
    return next;
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Deterministic assignment
-- ---------------------------------------------------------------------------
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

    -- This period is already assigned (for example every quest was completed):
    -- never generate a second batch for the same window.
    if exists (
        select 1 from public.rank_quests
         where user_id = p_user_id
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
        on conflict (user_id, period, period_key, template_id) do nothing;
    end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 9. Personal season boss
-- ---------------------------------------------------------------------------
create or replace function public.fn_rank_ensure_boss(p_user_id uuid, p_season_id uuid)
returns public.rank_bosses
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    c_target constant integer := 600;
    c_xp_reward constant integer := 150;
    v_boss public.rank_bosses%rowtype;
    v_domain text;
    v_domains text[] := array['knowledge', 'english', 'career', 'health', 'personal'];
    v_idx integer;
    v_title_en text;
    v_title_vi text;
    v_desc_en text;
    v_desc_vi text;
begin
    if p_user_id is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    perform set_config('focusgate.rank', 'on', true);
    perform pg_advisory_xact_lock(
        hashtextextended('rank-boss:' || p_user_id::text, 0)
    );

    select * into v_boss from public.rank_bosses
     where user_id = p_user_id and season_id = p_season_id;
    if found then
        return v_boss;
    end if;

    -- A boss that belongs to a finished season is closed, never carried over.
    update public.rank_bosses
       set status = 'expired', updated_at = now()
     where user_id = p_user_id
       and status = 'active'
       and season_id <> p_season_id;

    v_idx := (
        abs(hashtextextended(p_user_id::text || ':' || p_season_id::text || ':boss', 0))
        % array_length(v_domains, 1)
    )::integer;
    v_domain := v_domains[v_idx + 1];

    case v_domain
        when 'knowledge' then
            v_title_en := 'The Archive Warden';
            v_title_vi := 'Người Canh Thư Viện';
            v_desc_en := 'Guard the stacks. Every verified knowledge focus minute weakens it.';
            v_desc_vi := 'Canh giữ kệ sách. Mỗi phút tập trung kiến thức hợp lệ làm nó suy yếu.';
        when 'english' then
            v_title_en := 'The Tongue Tyrant';
            v_title_vi := 'Bạo Chúa Ngôn Ngữ';
            v_desc_en := 'Break its grip. Verified English focus minutes deal damage.';
            v_desc_vi := 'Phá vỡ gọng kìm. Phút tập trung tiếng Anh hợp lệ gây sát thương.';
        when 'career' then
            v_title_en := 'The Ivory Foreman';
            v_title_vi := 'Cai Thầu Ngà';
            v_desc_en := 'Outwork it. Verified career focus minutes deal damage.';
            v_desc_vi := 'Làm nhiều hơn nó. Phút tập trung công việc hợp lệ gây sát thương.';
        when 'health' then
            v_title_en := 'The Iron Guardian';
            v_title_vi := 'Vệ Binh Sắt';
            v_desc_en := 'Wear it down. Verified health focus minutes deal damage.';
            v_desc_vi := 'Bào mòn nó. Phút tập trung sức khỏe hợp lệ gây sát thương.';
        else
            v_title_en := 'The Hollow Twin';
            v_title_vi := 'Bản Thể Rỗng';
            v_desc_en := 'Face it daily. Verified personal focus minutes deal damage.';
            v_desc_vi := 'Đối mặt mỗi ngày. Phút tập trung cá nhân hợp lệ gây sát thương.';
    end case;

    insert into public.rank_bosses
        (user_id, season_id, title_en, title_vi, description_en, description_vi,
         domain, target, xp_reward, starts_at, ends_at, timezone_snapshot)
    select
        p_user_id, rs.id, v_title_en, v_title_vi, v_desc_en, v_desc_vi,
        v_domain, c_target, c_xp_reward, rs.starts_at, rs.ends_at, rs.timezone_snapshot
      from public.rank_seasons rs
     where rs.id = p_season_id and rs.user_id = p_user_id
    on conflict (user_id, season_id) do nothing
    returning * into v_boss;

    if not found then
        select * into v_boss from public.rank_bosses
         where user_id = p_user_id and season_id = p_season_id;
    end if;

    return v_boss;
end;
$$;

-- ---------------------------------------------------------------------------
-- 10. Progress and completion
-- ---------------------------------------------------------------------------
-- Advances one quest by one verified contribution. Locking the quest row and
-- inserting the contribution under a unique (quest, source_key) constraint is
-- what makes "completed exactly once" and "never counted twice" true, even when
-- two events arrive in the same transaction window.
create or replace function public.fn_rank_quest_contribute(
    p_quest_id uuid,
    p_user_id uuid,
    p_source_key text,
    p_amount integer
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_quest public.rank_quests%rowtype;
    v_inserted integer;
    v_award jsonb;
begin
    if p_amount is null or p_amount <= 0 then
        return;
    end if;

    perform set_config('focusgate.rank', 'on', true);

    select * into v_quest from public.rank_quests
     where id = p_quest_id and user_id = p_user_id
     for update;

    if not found then
        return;
    end if;
    if v_quest.status <> 'active' or now() >= v_quest.expires_at then
        return;
    end if;

    insert into public.rank_quest_contributions (quest_id, user_id, source_key, amount)
    values (p_quest_id, p_user_id, p_source_key, p_amount)
    on conflict (quest_id, source_key) do nothing;
    get diagnostics v_inserted = row_count;

    if v_inserted = 0 then
        return;
    end if;

    update public.rank_quests
       set progress = least(target, progress + p_amount), updated_at = now()
     where id = p_quest_id
     returning * into v_quest;

    if v_quest.progress < v_quest.target or v_quest.status <> 'active' then
        return;
    end if;

    update public.rank_quests
       set status = 'completed', completed_at = now(), progress = target, updated_at = now()
     where id = p_quest_id
     returning * into v_quest;

    v_award := public.fn_rank_award_xp(
        p_user_id,
        v_quest.domain,
        v_quest.xp_reward,
        'quest',
        v_quest.id,
        'rank_quest:' || v_quest.id::text,
        jsonb_build_object(
            'questId', v_quest.id,
            'metric', v_quest.metric,
            'target', v_quest.target,
            'period', v_quest.period,
            'periodKey', v_quest.period_key
        )
    );

    update public.rank_quests
       set xp_granted = coalesce((v_award ->> 'xp')::integer, 0), updated_at = now()
     where id = p_quest_id;
end;
$$;

create or replace function public.fn_rank_boss_contribute(
    p_boss_id uuid,
    p_user_id uuid,
    p_source_key text,
    p_amount integer
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_boss public.rank_bosses%rowtype;
    v_inserted integer;
    v_award jsonb;
begin
    if p_amount is null or p_amount <= 0 then
        return;
    end if;

    perform set_config('focusgate.rank', 'on', true);

    select * into v_boss from public.rank_bosses
     where id = p_boss_id and user_id = p_user_id
     for update;

    if not found then
        return;
    end if;
    if v_boss.status <> 'active' or now() >= v_boss.ends_at then
        return;
    end if;

    insert into public.rank_boss_contributions (boss_id, user_id, source_key, amount)
    values (p_boss_id, p_user_id, p_source_key, p_amount)
    on conflict (boss_id, source_key) do nothing;
    get diagnostics v_inserted = row_count;

    if v_inserted = 0 then
        return;
    end if;

    update public.rank_bosses
       set progress = least(target, progress + p_amount), updated_at = now()
     where id = p_boss_id
     returning * into v_boss;

    if v_boss.progress < v_boss.target or v_boss.status <> 'active' then
        return;
    end if;

    update public.rank_bosses
       set status = 'defeated', defeated_at = now(), progress = target, updated_at = now()
     where id = p_boss_id
     returning * into v_boss;

    v_award := public.fn_rank_award_xp(
        p_user_id,
        v_boss.domain,
        v_boss.xp_reward,
        'boss',
        v_boss.id,
        'rank_boss:' || v_boss.id::text,
        jsonb_build_object(
            'bossId', v_boss.id,
            'domain', v_boss.domain,
            'target', v_boss.target
        )
    );

    update public.rank_bosses
       set xp_granted = coalesce((v_award ->> 'xp')::integer, 0), updated_at = now()
     where id = p_boss_id;
end;
$$;

-- Verified task completion → quest progress. The domain always comes from the
-- stored task (override or category mapping), never from a caller.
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

-- Verified focus completion → quest progress and boss damage.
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
-- 11. Verified event triggers
-- ---------------------------------------------------------------------------
-- Added alongside the 0022 XP triggers: the same rows, the same WHEN clauses,
-- so a cancelled, invalid, unlinked or replayed event can never move a quest.
create or replace function public.fn_rank_challenge_task_completion()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_task public.tasks%rowtype;
    v_domain text;
begin
    select * into v_task from public.tasks
     where id = new.task_id and user_id = new.user_id;

    if not found then
        return new;
    end if;

    v_domain := public.fn_rank_effective_domain(v_task.rank_domain, v_task.category);

    perform public.fn_rank_process_task_completion(
        new.user_id, v_domain, new.id, new.completed_at
    );

    return new;
end;
$$;

drop trigger if exists trg_rank_challenge_task_completion on public.daily_plan_tasks;
create trigger trg_rank_challenge_task_completion
    after update on public.daily_plan_tasks
    for each row
    when (old.completed_at is null and new.completed_at is not null)
    execute function public.fn_rank_challenge_task_completion();

create or replace function public.fn_rank_challenge_focus_completion()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_task public.tasks%rowtype;
    v_domain text;
begin
    if new.task_id is null or not new.is_valid or new.credited_minutes <= 0 then
        return new;
    end if;

    select * into v_task from public.tasks
     where id = new.task_id and user_id = new.user_id;

    if not found then
        return new;
    end if;

    v_domain := public.fn_rank_effective_domain(v_task.rank_domain, v_task.category);

    perform public.fn_rank_process_focus_completion(
        new.user_id, v_domain, new.id, new.credited_minutes, coalesce(new.ended_at, now())
    );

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
        and new.is_valid
        and new.credited_minutes > 0
        and new.task_id is not null
    )
    execute function public.fn_rank_challenge_focus_completion();

-- ---------------------------------------------------------------------------
-- 12. Read API
-- ---------------------------------------------------------------------------
create or replace function public.fn_rank_quest_payload(q public.rank_quests)
returns jsonb
language sql
stable
as $$
    select jsonb_build_object(
        'id', q.id,
        'title', q.title_en,
        'titleVi', q.title_vi,
        'description', q.description_en,
        'descriptionVi', q.description_vi,
        'domain', q.domain,
        'difficulty', q.difficulty,
        'metric', q.metric,
        'target', q.target,
        'progress', q.progress,
        'xpReward', q.xp_reward,
        'period', q.period,
        'periodKey', q.period_key,
        'seasonId', q.season_id,
        'startsAt', q.starts_at,
        'expiresAt', q.expires_at,
        'status', q.status,
        'completedAt', q.completed_at,
        'xpGranted', q.xp_granted
    );
$$;

-- Read-only snapshot of the challenge sections for the caller.
--
-- Deliberate constraints:
--   * no parameters: the user comes from auth.uid(), never from the caller;
--   * it only ensures the user's *own* current assignments and boss, which is
--     idempotent and bounded, and never awards XP by itself;
--   * internal keys (`idempotency_key`, contribution source keys) are not
--     exposed;
--   * history is limited to the twelve most recent finished periods, so the
--     challenge ledger is never loaded whole.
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
        'dailyCap', 120,
        'updatedAt', now()
    );
end;
$$;

-- ---------------------------------------------------------------------------
-- 13. Function privileges
-- ---------------------------------------------------------------------------
-- Every helper is internal: it accepts a user id, a progress amount or an XP
-- amount, so exposing it would defeat the whole design.
revoke all on function public.fn_rank_period_window(text, text, timestamptz)
    from public, anon, authenticated;
revoke all on function public.fn_rank_ensure_quests(uuid, uuid, text)
    from public, anon, authenticated;
revoke all on function public.fn_rank_ensure_boss(uuid, uuid)
    from public, anon, authenticated;
revoke all on function public.fn_rank_quest_contribute(uuid, uuid, text, integer)
    from public, anon, authenticated;
revoke all on function public.fn_rank_boss_contribute(uuid, uuid, text, integer)
    from public, anon, authenticated;
revoke all on function public.fn_rank_process_task_completion(uuid, text, uuid, timestamptz)
    from public, anon, authenticated;
revoke all on function public.fn_rank_process_focus_completion(uuid, text, uuid, integer, timestamptz)
    from public, anon, authenticated;
revoke all on function public.fn_rank_quest_payload(public.rank_quests)
    from public, anon, authenticated;
revoke all on function public.fn_rank_challenge_task_completion()
    from public, anon, authenticated;
revoke all on function public.fn_rank_challenge_focus_completion()
    from public, anon, authenticated;
revoke all on function public.fn_rank_challenge_write_guard()
    from public, anon, authenticated;

revoke all on function public.rpc_get_rank_challenges() from public, anon;
grant execute on function public.rpc_get_rank_challenges() to authenticated;

commit;
