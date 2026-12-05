-- =============================================================================
-- FocusGate – 0026 LIFE RANK: achievements, cosmetics and equipped identity
--
-- Phase 6 scope: permanent achievements derived exclusively from verified
-- database history, plus a small cosmetic catalog (badges and titles) that a
-- user can equip on their own profile.
--
-- Design rules enforced here:
--   1. Achievements are never client-created and never client-graded. A closed
--      catalog of definitions lives in this migration; only
--      `fn_rank_evaluate_achievements` may create a user achievement.
--   2. Conditions are a closed vocabulary (`condition_type`) evaluated against
--      trusted tables: completed plan tasks, valid linked focus sessions, the
--      rank XP ledger, quests and bosses. No SQL expressions, formulas or
--      caller-supplied values are stored in a definition.
--   3. XP rewards go through `fn_rank_award_xp`, so the shared 120 XP daily cap,
--      season assignment and idempotency stay authoritative. The instance id is
--      the ledger source id and `rank_achievement:<id>` the idempotency key, so
--      a replayed evaluation can never pay twice. `xp_granted` stores what was
--      actually paid; the achievement still unlocks when the cap is exhausted.
--   4. One unlock catalog, one ownership table and one equipped-preference row
--      per user. Ownership is permanent and can only be granted by the
--      evaluator; a user can only equip an unlock they own, in its own slot.
--   5. Rank thresholds are NOT repeated here. `rank_reached` definitions carry
--      the tier they test plus a snapshot of its minimum XP; a test asserts the
--      snapshot equals `rank-config.ts`, the single source of thresholds.
--   6. Reward Wallet (`unlock_grants`, `reward_ledger`) is untouched: these are
--      cosmetics, not entertainment minutes.
-- =============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. Achievement definitions – the fixed, system-defined catalog
-- ---------------------------------------------------------------------------
create table if not exists public.rank_achievement_definitions (
    id              uuid primary key default gen_random_uuid(),
    key             text not null unique check (char_length(key) between 3 and 80),
    category        text not null check (
        category in (
            'productivity', 'focus', 'knowledge', 'english', 'career',
            'health', 'personal', 'quest', 'boss', 'rank'
        )
    ),
    title_en        text not null check (char_length(title_en) between 1 and 120),
    title_vi        text not null check (char_length(title_vi) between 1 and 120),
    description_en  text not null check (char_length(description_en) between 1 and 300),
    description_vi  text not null check (char_length(description_vi) between 1 and 300),
    domain          text check (
        domain is null
        or domain in ('knowledge', 'english', 'career', 'health', 'personal')
    ),
    scope           text not null check (scope in ('lifetime', 'season')),
    condition_type  text not null check (
        condition_type in (
            'tasks_completed', 'focus_sessions', 'focus_minutes',
            'lifetime_xp', 'season_xp', 'domain_xp',
            'quests_completed', 'bosses_defeated', 'rank_reached'
        )
    ),
    -- `target` is the amount of the condition. For `rank_reached` it is the
    -- tier's minimum XP, which is only ever read for display/comparison and is
    -- kept in sync with `rank-config.ts` by a regression test.
    target          integer not null check (target > 0 and target <= 1000000),
    xp_reward       integer not null default 0 check (xp_reward between 0 and 1000),
    required_tier   text check (
        required_tier is null
        or required_tier in (
            'iron', 'bronze', 'silver', 'gold',
            'platinum', 'diamond', 'master', 'grandmaster'
        )
    ),
    sort_order      integer not null default 0,
    is_active       boolean not null default true,
    created_at      timestamptz not null default now(),
    -- A domain condition needs a domain; no other condition may carry one.
    constraint rank_achievement_domain_shape check (
        (condition_type = 'domain_xp' and domain is not null)
        or (condition_type <> 'domain_xp' and domain is null)
    ),
    -- A rank condition needs a tier; no other condition may carry one.
    constraint rank_achievement_tier_shape check (
        (condition_type = 'rank_reached' and required_tier is not null)
        or (condition_type <> 'rank_reached' and required_tier is null)
    )
);

create index if not exists ix_rank_achievement_definitions_catalog
    on public.rank_achievement_definitions (sort_order, key)
    where is_active;

-- ---------------------------------------------------------------------------
-- 2. Unlock definitions – badges and titles
-- ---------------------------------------------------------------------------
create table if not exists public.rank_unlock_definitions (
    id              uuid primary key default gen_random_uuid(),
    key             text not null unique check (char_length(key) between 3 and 80),
    type            text not null check (type in ('badge', 'title')),
    title_en        text not null check (char_length(title_en) between 1 and 120),
    title_vi        text not null check (char_length(title_vi) between 1 and 120),
    description_en  text not null check (char_length(description_en) between 1 and 300),
    description_vi  text not null check (char_length(description_vi) between 1 and 300),
    rarity          text not null check (rarity in ('common', 'rare', 'epic', 'legendary')),
    -- A short glyph and an accent colour: enough visual identity for a badge,
    -- without letting a client invent one.
    icon            text not null check (char_length(icon) between 1 and 16),
    color           text not null check (color ~ '^#[0-9a-fA-F]{6}$'),
    sort_order      integer not null default 0,
    is_active       boolean not null default true,
    created_at      timestamptz not null default now()
);

create index if not exists ix_rank_unlock_definitions_type
    on public.rank_unlock_definitions (type, sort_order)
    where is_active;

-- One achievement may grant more than one cosmetic later; the initial catalog
-- grants exactly one, but the mapping keeps reward data out of both tables.
create table if not exists public.rank_achievement_unlocks (
    achievement_definition_id uuid not null
        references public.rank_achievement_definitions (id) on delete cascade,
    unlock_definition_id      uuid not null
        references public.rank_unlock_definitions (id) on delete restrict,
    primary key (achievement_definition_id, unlock_definition_id)
);

-- ---------------------------------------------------------------------------
-- 3. The achievement catalog
-- ---------------------------------------------------------------------------
-- Sixteen curated milestones. Thresholds are reachable under the rebalanced
-- ladder (Grandmaster at 3,200 season XP) and every condition is derived from
-- verified history only.
insert into public.rank_achievement_definitions
    (key, category, title_en, title_vi, description_en, description_vi,
     domain, scope, condition_type, target, xp_reward, required_tier, sort_order)
values
    ('first-step', 'productivity', 'First Step', 'Bước đầu tiên',
     'Complete your first plan task.', 'Hoàn thành nhiệm vụ đầu tiên trong kế hoạch.',
     null, 'lifetime', 'tasks_completed', 1, 20, null, 10),

    ('consistent-worker', 'productivity', 'Consistent Worker', 'Người làm việc bền bỉ',
     'Complete 50 plan tasks.', 'Hoàn thành 50 nhiệm vụ trong kế hoạch.',
     null, 'lifetime', 'tasks_completed', 50, 60, null, 20),

    ('focused-mind', 'focus', 'Focused Mind', 'Tâm trí tập trung',
     'Finish 10 valid linked focus sessions.',
     'Hoàn thành 10 phiên tập trung hợp lệ có gắn nhiệm vụ.',
     null, 'lifetime', 'focus_sessions', 10, 40, null, 30),

    ('deep-focus', 'focus', 'Deep Focus', 'Tập trung sâu',
     'Bank 1,000 credited focus minutes.',
     'Tích lũy 1.000 phút tập trung được tính.',
     null, 'lifetime', 'focus_minutes', 1000, 100, null, 40),

    ('knowledge-seeker', 'knowledge', 'Knowledge Seeker', 'Người tìm kiến thức',
     'Earn 500 lifetime Knowledge XP.', 'Kiếm 500 XP Kiến thức trọn đời.',
     'knowledge', 'lifetime', 'domain_xp', 500, 60, null, 50),

    ('english-learner', 'english', 'English Learner', 'Người học tiếng Anh',
     'Earn 500 lifetime English XP.', 'Kiếm 500 XP Tiếng Anh trọn đời.',
     'english', 'lifetime', 'domain_xp', 500, 60, null, 60),

    ('career-builder', 'career', 'Career Builder', 'Người xây sự nghiệp',
     'Earn 500 lifetime Career XP.', 'Kiếm 500 XP Sự nghiệp trọn đời.',
     'career', 'lifetime', 'domain_xp', 500, 60, null, 70),

    ('health-builder', 'health', 'Health Builder', 'Người xây sức khỏe',
     'Earn 500 lifetime Health XP.', 'Kiếm 500 XP Sức khỏe trọn đời.',
     'health', 'lifetime', 'domain_xp', 500, 60, null, 80),

    ('personal-growth', 'personal', 'Personal Growth', 'Trưởng thành cá nhân',
     'Earn 500 lifetime Personal XP.', 'Kiếm 500 XP Cá nhân trọn đời.',
     'personal', 'lifetime', 'domain_xp', 500, 60, null, 90),

    ('quest-hunter', 'quest', 'Quest Hunter', 'Thợ săn nhiệm vụ',
     'Complete 10 quests.', 'Hoàn thành 10 nhiệm vụ mùa.',
     null, 'lifetime', 'quests_completed', 10, 40, null, 100),

    ('quest-veteran', 'quest', 'Quest Veteran', 'Cựu binh nhiệm vụ',
     'Complete 50 quests.', 'Hoàn thành 50 nhiệm vụ mùa.',
     null, 'lifetime', 'quests_completed', 50, 90, null, 110),

    ('boss-slayer', 'boss', 'Boss Slayer', 'Kẻ hạ trùm',
     'Defeat your first season boss.', 'Hạ gục trùm mùa đầu tiên.',
     null, 'lifetime', 'bosses_defeated', 1, 50, null, 120),

    ('boss-veteran', 'boss', 'Boss Breaker', 'Kẻ phá trùm',
     'Defeat 5 season bosses.', 'Hạ gục 5 trùm mùa.',
     null, 'lifetime', 'bosses_defeated', 5, 120, null, 130),

    ('season-climber', 'rank', 'Season Climber', 'Người leo mùa',
     'Earn 1,000 XP in a single season.', 'Kiếm 1.000 XP trong một mùa.',
     null, 'season', 'season_xp', 1000, 60, null, 140),

    ('diamond-path', 'rank', 'Diamond Path', 'Con đường Kim cương',
     'Reach Diamond this season.', 'Đạt Kim cương trong mùa này.',
     null, 'season', 'rank_reached', 2100, 80, 'diamond', 150),

    ('grandmaster', 'rank', 'Grandmaster', 'Đại cao thủ',
     'Reach Grandmaster this season.', 'Đạt Đại cao thủ trong mùa này.',
     null, 'season', 'rank_reached', 3200, 120, 'grandmaster', 160)
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- 4. The cosmetic catalog
-- ---------------------------------------------------------------------------
insert into public.rank_unlock_definitions
    (key, type, title_en, title_vi, description_en, description_vi,
     rarity, icon, color, sort_order)
values
    ('first-spark', 'badge', 'First Spark', 'Tia lửa đầu',
     'A badge for the very first completed task.', 'Huy hiệu cho nhiệm vụ đầu tiên.',
     'common', '✦', '#c2452d', 10),
    ('steady-cog', 'badge', 'Steady Cog', 'Bánh răng bền',
     'A badge for fifty completed plan tasks.', 'Huy hiệu cho năm mươi nhiệm vụ đã xong.',
     'rare', '⚙', '#8a6a3f', 20),
    ('focus-orbit', 'badge', 'Focus Orbit', 'Quỹ đạo tập trung',
     'A badge for ten valid focus sessions.', 'Huy hiệu cho mười phiên tập trung hợp lệ.',
     'rare', '◎', '#3f6f8a', 30),
    ('deep-worker', 'title', 'Deep Worker', 'Người làm việc sâu',
     'A title for one thousand credited focus minutes.',
     'Danh hiệu cho một nghìn phút tập trung được tính.',
     'epic', '⌬', '#3f6f8a', 40),
    ('open-tome', 'badge', 'Open Tome', 'Sách mở',
     'A badge for five hundred Knowledge XP.', 'Huy hiệu cho năm trăm XP Kiến thức.',
     'rare', '▤', '#6b5b95', 50),
    ('two-tongues', 'badge', 'Two Tongues', 'Hai ngôn ngữ',
     'A badge for five hundred English XP.', 'Huy hiệu cho năm trăm XP Tiếng Anh.',
     'rare', '⇄', '#2f7d6b', 60),
    ('stone-ledger', 'badge', 'Stone Ledger', 'Sổ đá',
     'A badge for five hundred Career XP.', 'Huy hiệu cho năm trăm XP Sự nghiệp.',
     'rare', '▦', '#8a6a3f', 70),
    ('iron-heart', 'badge', 'Iron Heart', 'Tim sắt',
     'A badge for five hundred Health XP.', 'Huy hiệu cho năm trăm XP Sức khỏe.',
     'rare', '♥', '#a3403a', 80),
    ('green-shoot', 'badge', 'Green Shoot', 'Mầm xanh',
     'A badge for five hundred Personal XP.', 'Huy hiệu cho năm trăm XP Cá nhân.',
     'rare', '❧', '#4f7a46', 90),
    ('quest-mark', 'badge', 'Quest Mark', 'Dấu nhiệm vụ',
     'A badge for ten completed quests.', 'Huy hiệu cho mười nhiệm vụ mùa đã xong.',
     'rare', '◆', '#c2452d', 100),
    ('quest-veteran', 'title', 'Quest Veteran', 'Cựu binh nhiệm vụ',
     'A title for fifty completed quests.', 'Danh hiệu cho năm mươi nhiệm vụ mùa đã xong.',
     'epic', '❖', '#c2452d', 110),
    ('boss-fang', 'badge', 'Boss Fang', 'Nanh trùm',
     'A badge for defeating a season boss.', 'Huy hiệu cho việc hạ gục một trùm mùa.',
     'epic', '⚔', '#7a3b52', 120),
    ('boss-breaker', 'title', 'Boss Breaker', 'Kẻ phá trùm',
     'A title for defeating five season bosses.', 'Danh hiệu cho việc hạ gục năm trùm mùa.',
     'legendary', '☠', '#7a3b52', 130),
    ('season-peak', 'badge', 'Season Peak', 'Đỉnh mùa',
     'A badge for one thousand XP in one season.', 'Huy hiệu cho một nghìn XP trong một mùa.',
     'epic', '▲', '#8a6a3f', 140),
    ('diamond-shard', 'badge', 'Diamond Shard', 'Mảnh kim cương',
     'A badge for reaching Diamond.', 'Huy hiệu cho việc đạt Kim cương.',
     'epic', '◇', '#4a7c8c', 150),
    ('grandmaster', 'title', 'Grandmaster', 'Đại cao thủ',
     'The title of a Grandmaster season.', 'Danh hiệu của một mùa Đại cao thủ.',
     'legendary', '✹', '#b8862b', 160)
on conflict (key) do nothing;

insert into public.rank_achievement_unlocks (achievement_definition_id, unlock_definition_id)
select a.id, u.id
  from (values
      ('first-step', 'first-spark'),
      ('consistent-worker', 'steady-cog'),
      ('focused-mind', 'focus-orbit'),
      ('deep-focus', 'deep-worker'),
      ('knowledge-seeker', 'open-tome'),
      ('english-learner', 'two-tongues'),
      ('career-builder', 'stone-ledger'),
      ('health-builder', 'iron-heart'),
      ('personal-growth', 'green-shoot'),
      ('quest-hunter', 'quest-mark'),
      ('quest-veteran', 'quest-veteran'),
      ('boss-slayer', 'boss-fang'),
      ('boss-veteran', 'boss-breaker'),
      ('season-climber', 'season-peak'),
      ('diamond-path', 'diamond-shard'),
      ('grandmaster', 'grandmaster')
  ) as mapping (achievement_key, unlock_key)
  join public.rank_achievement_definitions a on a.key = mapping.achievement_key
  join public.rank_unlock_definitions u on u.key = mapping.unlock_key
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- 5. User achievement instances
-- ---------------------------------------------------------------------------
-- Only unlocked achievements are stored: a definition with no instance is
-- locked, which keeps the table a permanent record of what was actually earned
-- and avoids inventing progress the server cannot prove.
--
-- `scope_key` is `lifetime` or the season id, so the unique key handles the
-- nullable `season_id` correctly: an ordinary UNIQUE(user, definition, season)
-- would allow duplicate lifetime rows because NULLs are distinct.
create table if not exists public.rank_user_achievements (
    id              uuid primary key default gen_random_uuid(),
    user_id         uuid not null references public.profiles (id) on delete cascade,
    definition_id   uuid not null
        references public.rank_achievement_definitions (id) on delete restrict,
    season_id       uuid,
    scope           text not null check (scope in ('lifetime', 'season')),
    scope_key       text not null check (char_length(scope_key) between 1 and 64),
    -- Snapshot of the definition at unlock time, so a later catalog edit never
    -- rewrites what the user actually earned.
    title_en        text not null check (char_length(title_en) between 1 and 120),
    title_vi        text not null check (char_length(title_vi) between 1 and 120),
    description_en  text not null check (char_length(description_en) between 1 and 300),
    description_vi  text not null check (char_length(description_vi) between 1 and 300),
    progress        integer not null check (progress >= 0),
    target          integer not null check (target > 0),
    xp_reward       integer not null check (xp_reward between 0 and 1000),
    xp_granted      integer not null default 0 check (xp_granted >= 0),
    unlocked_at     timestamptz not null default now(),
    created_at      timestamptz not null default now(),
    constraint rank_user_achievements_once unique (user_id, definition_id, scope_key),
    constraint rank_user_achievements_id_user_unique unique (id, user_id),
    constraint rank_user_achievements_progress_bounded check (progress <= target),
    constraint rank_user_achievements_scope_shape check (
        (scope = 'lifetime' and season_id is null and scope_key = 'lifetime')
        or (scope = 'season' and season_id is not null and scope_key = season_id::text)
    ),
    constraint rank_user_achievements_season_owner
        foreign key (season_id, user_id) references public.rank_seasons (id, user_id)
        on delete restrict
);

create index if not exists ix_rank_user_achievements_user_recent
    on public.rank_user_achievements (user_id, unlocked_at desc);

-- ---------------------------------------------------------------------------
-- 6. User unlock inventory
-- ---------------------------------------------------------------------------
-- The composite foreign key on (achievement_id, user_id) is the ownership
-- proof: an unlock row physically cannot point at another user's achievement.
create table if not exists public.rank_user_unlocks (
    id              uuid primary key default gen_random_uuid(),
    user_id         uuid not null references public.profiles (id) on delete cascade,
    definition_id   uuid not null
        references public.rank_unlock_definitions (id) on delete restrict,
    achievement_id  uuid not null,
    unlock_type     text not null check (unlock_type in ('badge', 'title')),
    unlocked_at     timestamptz not null default now(),
    constraint rank_user_unlocks_once unique (user_id, definition_id),
    constraint rank_user_unlocks_user_id_unique unique (user_id, id),
    constraint rank_user_unlocks_achievement_owner
        foreign key (achievement_id, user_id)
        references public.rank_user_achievements (id, user_id)
        on delete cascade
);

create index if not exists ix_rank_user_unlocks_inventory
    on public.rank_user_unlocks (user_id, unlock_type, unlocked_at desc);

-- ---------------------------------------------------------------------------
-- 7. Equipped cosmetics
-- ---------------------------------------------------------------------------
-- One row per user, both slots nullable: the default identity is "nothing
-- equipped". The composite foreign keys make it impossible to equip another
-- user's unlock, and the guard below makes it impossible to put a title in the
-- badge slot (or the reverse).
create table if not exists public.rank_profile_cosmetics (
    user_id            uuid primary key references public.profiles (id) on delete cascade,
    equipped_badge_id  uuid,
    equipped_title_id  uuid,
    updated_at         timestamptz not null default now(),
    constraint rank_profile_cosmetics_badge_owner
        foreign key (user_id, equipped_badge_id)
        references public.rank_user_unlocks (user_id, id) on delete cascade,
    constraint rank_profile_cosmetics_title_owner
        foreign key (user_id, equipped_title_id)
        references public.rank_user_unlocks (user_id, id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- 8. Write guards
-- ---------------------------------------------------------------------------
-- Same `focusgate.rank` flag as 0022/0024. The generic guard protects the
-- system-owned catalog; the cosmetics guard additionally enforces slot types.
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

create or replace function public.fn_rank_cosmetics_guard()
returns trigger
language plpgsql
as $$
begin
    if coalesce(current_setting('focusgate.rank', true), '') <> 'on' then
        raise exception 'Equipped cosmetics are written by the FocusGate backend only.'
            using errcode = '42501';
    end if;

    if new.equipped_badge_id is not null and not exists (
        select 1 from public.rank_user_unlocks u
         where u.id = new.equipped_badge_id
           and u.user_id = new.user_id
           and u.unlock_type = 'badge'
    ) then
        raise exception 'invalid_input: the badge slot only accepts an owned badge'
            using errcode = '22023';
    end if;

    if new.equipped_title_id is not null and not exists (
        select 1 from public.rank_user_unlocks u
         where u.id = new.equipped_title_id
           and u.user_id = new.user_id
           and u.unlock_type = 'title'
    ) then
        raise exception 'invalid_input: the title slot only accepts an owned title'
            using errcode = '22023';
    end if;

    new.updated_at := now();
    return new;
end;
$$;

drop trigger if exists trg_rank_achievement_definitions_no_direct_write
    on public.rank_achievement_definitions;
create trigger trg_rank_achievement_definitions_no_direct_write
    before insert or update or delete on public.rank_achievement_definitions
    for each row execute function public.fn_rank_challenge_write_guard();

drop trigger if exists trg_rank_unlock_definitions_no_direct_write
    on public.rank_unlock_definitions;
create trigger trg_rank_unlock_definitions_no_direct_write
    before insert or update or delete on public.rank_unlock_definitions
    for each row execute function public.fn_rank_challenge_write_guard();

drop trigger if exists trg_rank_achievement_unlocks_no_direct_write
    on public.rank_achievement_unlocks;
create trigger trg_rank_achievement_unlocks_no_direct_write
    before insert or update or delete on public.rank_achievement_unlocks
    for each row execute function public.fn_rank_challenge_write_guard();

drop trigger if exists trg_rank_user_achievements_no_direct_write
    on public.rank_user_achievements;
create trigger trg_rank_user_achievements_no_direct_write
    before insert or update or delete on public.rank_user_achievements
    for each row execute function public.fn_rank_challenge_write_guard();

drop trigger if exists trg_rank_user_unlocks_no_direct_write on public.rank_user_unlocks;
create trigger trg_rank_user_unlocks_no_direct_write
    before insert or update or delete on public.rank_user_unlocks
    for each row execute function public.fn_rank_challenge_write_guard();

drop trigger if exists trg_rank_profile_cosmetics_no_direct_write
    on public.rank_profile_cosmetics;
create trigger trg_rank_profile_cosmetics_no_direct_write
    before insert or update or delete on public.rank_profile_cosmetics
    for each row execute function public.fn_rank_cosmetics_guard();

-- ---------------------------------------------------------------------------
-- 9. RLS and privileges
-- ---------------------------------------------------------------------------
alter table public.rank_achievement_definitions enable row level security;
alter table public.rank_unlock_definitions enable row level security;
alter table public.rank_achievement_unlocks enable row level security;
alter table public.rank_user_achievements enable row level security;
alter table public.rank_user_unlocks enable row level security;
alter table public.rank_profile_cosmetics enable row level security;

-- The catalog is public reference data: every authenticated user reads it,
-- nobody writes it.
drop policy if exists rank_achievement_definitions_select
    on public.rank_achievement_definitions;
create policy rank_achievement_definitions_select
    on public.rank_achievement_definitions
    for select to authenticated using (true);

drop policy if exists rank_unlock_definitions_select on public.rank_unlock_definitions;
create policy rank_unlock_definitions_select
    on public.rank_unlock_definitions
    for select to authenticated using (true);

drop policy if exists rank_achievement_unlocks_select on public.rank_achievement_unlocks;
create policy rank_achievement_unlocks_select
    on public.rank_achievement_unlocks
    for select to authenticated using (true);

drop policy if exists rank_user_achievements_select on public.rank_user_achievements;
create policy rank_user_achievements_select
    on public.rank_user_achievements
    for select to authenticated using (user_id = auth.uid());

drop policy if exists rank_user_unlocks_select on public.rank_user_unlocks;
create policy rank_user_unlocks_select
    on public.rank_user_unlocks
    for select to authenticated using (user_id = auth.uid());

drop policy if exists rank_profile_cosmetics_select on public.rank_profile_cosmetics;
create policy rank_profile_cosmetics_select
    on public.rank_profile_cosmetics
    for select to authenticated using (user_id = auth.uid());

grant select on
    public.rank_achievement_definitions,
    public.rank_unlock_definitions,
    public.rank_achievement_unlocks,
    public.rank_user_achievements,
    public.rank_user_unlocks,
    public.rank_profile_cosmetics
to authenticated;

revoke insert, update, delete, truncate on
    public.rank_achievement_definitions,
    public.rank_unlock_definitions,
    public.rank_achievement_unlocks,
    public.rank_user_achievements,
    public.rank_user_unlocks,
    public.rank_profile_cosmetics
from authenticated, anon;

-- ---------------------------------------------------------------------------
-- 10. Achievement evaluator
-- ---------------------------------------------------------------------------
-- Internal only. It derives every number from trusted tables, creates an
-- instance at most once per (user, definition, scope), pays the configured
-- reward through `fn_rank_award_xp` and grants the mapped cosmetics.
--
-- Re-entrancy: `focusgate.achievement_eval` guards the one path where the
-- evaluator could call itself (an achievement reward that would re-trigger
-- evaluation). The flag is transaction-local and restored on the way out.
--
-- Ordering is deterministic (`sort_order, key`), so a chain such as
-- Diamond → Grandmaster is evaluated in catalog order inside one pass.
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
            when 'lifetime_xp' then (
                select coalesce(sum(l.xp), 0)::integer
                  from public.rank_xp_ledger l
                 where l.user_id = p_user_id and l.xp > 0
            )
            when 'season_xp' then (
                select coalesce(sum(l.xp), 0)::integer
                  from public.rank_xp_ledger l
                 where l.user_id = p_user_id
                   and l.season_id = v_season.id
                   and l.xp > 0
            )
            when 'domain_xp' then (
                select coalesce(sum(l.xp), 0)::integer
                  from public.rank_xp_ledger l
                 where l.user_id = p_user_id
                   and l.domain = v_def.domain
                   and l.xp > 0
                   and (v_def.scope = 'lifetime' or l.season_id = v_season.id)
            )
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
            when 'rank_reached' then (
                select coalesce(sum(l.xp), 0)::integer
                  from public.rank_xp_ledger l
                 where l.user_id = p_user_id
                   and l.xp > 0
                   and (v_def.scope = 'lifetime' or l.season_id = v_season.id)
            )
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
             least(v_progress, v_def.target), v_def.target, v_def.xp_reward)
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

-- ---------------------------------------------------------------------------
-- 11. Verified-event checkpoints
-- ---------------------------------------------------------------------------
-- Evaluation runs after the whole verified statement: these AFTER UPDATE
-- triggers are named `trg_rank_zz_…` so PostgreSQL fires them after the 0022 XP
-- triggers (`…rank_task_completion`, `…rank_focus_completion`) and after the
-- 0024 challenge triggers, which are all on the same row and event. The
-- evaluator therefore sees the ledger rows those triggers wrote.
create or replace function public.fn_rank_achievement_checkpoint()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
    perform public.fn_rank_evaluate_achievements(new.user_id);
    return new;
end;
$$;

drop trigger if exists trg_rank_zz_achievement_task on public.daily_plan_tasks;
create trigger trg_rank_zz_achievement_task
    after update on public.daily_plan_tasks
    for each row
    when (old.completed_at is null and new.completed_at is not null)
    execute function public.fn_rank_achievement_checkpoint();

drop trigger if exists trg_rank_zz_achievement_focus on public.focus_sessions;
create trigger trg_rank_zz_achievement_focus
    after update on public.focus_sessions
    for each row
    when (
        old.status is distinct from 'completed'
        and new.status = 'completed'
        and new.is_valid
        and new.credited_minutes > 0
        and new.task_id is not null
    )
    execute function public.fn_rank_achievement_checkpoint();

-- ---------------------------------------------------------------------------
-- 12. Read / reconcile API
-- ---------------------------------------------------------------------------
-- No parameters: identity comes from auth.uid(). It reconciles achievements for
-- users who accumulated verified progress before Phase 6 existed, then returns
-- the catalog, the caller's state, their unlock inventory and equipped items.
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

    -- Recent unlocks stay a history view even for season-scoped achievements
    -- from a previous season.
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
        'dailyCap', 120,
        'updatedAt', now()
    );
end;
$$;

-- ---------------------------------------------------------------------------
-- 13. Equip API
-- ---------------------------------------------------------------------------
-- Cosmetic preference only: it never awards XP, never creates an unlock and
-- never accepts a user id. `p_unlock_id = null` unequips the slot.
create or replace function public.rpc_equip_rank_unlock(
    p_unlock_id uuid,
    p_slot text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_owned public.rank_user_unlocks%rowtype;
    v_cosmetics public.rank_profile_cosmetics%rowtype;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;
    if p_slot is null or p_slot not in ('badge', 'title') then
        raise exception 'invalid_input: slot must be badge or title' using errcode = '22023';
    end if;

    if p_unlock_id is not null then
        select * into v_owned
          from public.rank_user_unlocks u
         where u.id = p_unlock_id
           and u.user_id = v_uid
           and u.unlock_type = p_slot;

        if not found then
            raise exception 'unlock_not_owned' using errcode = '42501';
        end if;
    end if;

    perform set_config('focusgate.rank', 'on', true);

    insert into public.rank_profile_cosmetics
        (user_id, equipped_badge_id, equipped_title_id)
    values
        (v_uid,
         case when p_slot = 'badge' then p_unlock_id else null end,
         case when p_slot = 'title' then p_unlock_id else null end)
    on conflict (user_id) do update
       set equipped_badge_id = case
               when p_slot = 'badge' then p_unlock_id
               else public.rank_profile_cosmetics.equipped_badge_id
           end,
           equipped_title_id = case
               when p_slot = 'title' then p_unlock_id
               else public.rank_profile_cosmetics.equipped_title_id
           end,
           updated_at = now()
    returning * into v_cosmetics;

    return jsonb_build_object(
        'slot', p_slot,
        'badgeId', v_cosmetics.equipped_badge_id,
        'titleId', v_cosmetics.equipped_title_id,
        'updatedAt', v_cosmetics.updated_at
    );
end;
$$;

-- ---------------------------------------------------------------------------
-- 14. Function privileges
-- ---------------------------------------------------------------------------
revoke all on function public.fn_rank_evaluate_achievements(uuid)
    from public, anon, authenticated;
revoke all on function public.fn_rank_achievement_checkpoint()
    from public, anon, authenticated;
revoke all on function public.fn_rank_cosmetics_guard()
    from public, anon, authenticated;

revoke all on function public.rpc_get_rank_achievements() from public, anon;
grant execute on function public.rpc_get_rank_achievements() to authenticated;

revoke all on function public.rpc_equip_rank_unlock(uuid, text) from public, anon;
grant execute on function public.rpc_equip_rank_unlock(uuid, text) to authenticated;

commit;
