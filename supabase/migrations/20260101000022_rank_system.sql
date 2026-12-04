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

commit;
