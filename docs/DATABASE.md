# FocusGate – Database

PostgreSQL 15+ (Supabase). Forty-eight migrations, executed and tested against
real PostgreSQL semantics.

```
supabase/migrations/20260101000001_init.sql                                    schema, RLS, views
supabase/migrations/20260101000002_plan_and_reward.sql                         plan + reward RPCs
supabase/migrations/20260101000003_backend_hardening.sql                       server-owned focus, constraints
supabase/migrations/20260101000004_focus_session_integrity.sql                 actual vs credited focus minutes
supabase/migrations/20260101000005_focus_validity_snapshot.sql                 session-level min_valid_minutes snapshot
supabase/migrations/20260101000006_legacy_snapshot_and_insert_hardening.sql    immutable historical migration (superseded by 0007 on 0005 upgrades; see docs/SUPABASE_MIGRATION_RUNBOOK.md)
supabase/migrations/20260101000007_focus_snapshot_backfill_safety.sql          timestamp-guarded safe backfill for active sessions
supabase/migrations/20260101000008_focus_migration_compatibility.sql           idempotent constraint & trigger sync for 0006-bypassed upgrades
supabase/migrations/20260101000009_focus_pause_resume.sql                      pause/resume and paused-time exclusion
supabase/migrations/20260101000010_optional_task_focus_requirement.sql         optional focus requirement + direct completion RPC
supabase/migrations/20260101000011..00021_*.sql                                habits, v2/v3/v4/v5 tables, settings RPCs, device commands
supabase/migrations/20260101000022_rank_system.sql                             LIFE RANK seasons, XP ledger, XP engine
supabase/migrations/20260101000023..00046_*.sql                                rank read/challenges/achievements, coin wallet, shop, energy, unified focus, guard/momentum
supabase/migrations/20260101000047_time_capsules.sql                           Discover Suite: sealed future-self letters (RPC-only, RLS)
supabase/migrations/20260101000048_victory_jar.sql                             Discover Suite: private victory notes (RPC-only, RLS)
supabase/seed.sql                                                              development data
```

> **Hosted Supabase Deployments:** Hosted databases currently at `0005` must follow [docs/SUPABASE_MIGRATION_RUNBOOK.md](file:///c:/Users/hungv/Downloads/focusgate/docs/SUPABASE_MIGRATION_RUNBOOK.md) (`supabase migration repair --status applied 20260101000006` before `supabase db push`) so the unguarded `0006` backfill is bypassed safely. Hosted Supabase does **not** use the local PGlite runner (`apps/web/lib/db/migrations.ts`).

## 1. Tables

| Table | Purpose | Key columns |
|---|---|---|
| `profiles` | Public user profile, 1:1 with `auth.users` | `id` → auth.users, validated IANA `timezone` |
| `user_settings` | Per-user reward configuration | `user_id` PK, reward fields; read-only to clients |
| `devices` | Registered devices | `user_id`, `platform`, `status`, unique `(id, user_id)` |
| `tasks` | Task catalogue | `user_id`, `kind`, `priority`, `required_focus_minutes`, `status` |
| `daily_plans` | One plan per user per date | unique `(user_id, plan_date)`, `status` |
| `daily_plan_tasks` | Commitment snapshot | `plan_id`, `task_id`, `kind`, `required_focus_minutes`, `completed_at` |
| `daily_plan_events` | Append-only audit history | `event_type`, `reason`, `payload`; RPC-only insert |
| `focus_sessions` | Server-owned focus evidence | `device_id`, `client_id`, `planned/min_valid/actual/credited_minutes`, `is_valid` |
| `block_rules` | Per-device app policy | `rule_type` block/allow, `identifier`, `category`, `action` |
| `unlock_grants` | Earned unlock windows | `granted/consumed/remaining`, `status`, `expires_at`, `idempotency_key` |
| `reward_ledger` | Append-only minute history | `delta_minutes`, `reason`, unique idempotency key |
| `usage_events` | Entertainment usage facts | `device_id`, `client_event_id`, `duration_seconds`, `was_blocked` |
| `device_sync_states` | Offline cursors | `last_pulled_at`, `last_pushed_at`, `pending_changes` |
| `rank_seasons` | LIFE RANK competitive windows | `season_number`, `starts_at`, `ends_at` (exclusive), `timezone_snapshot`, `status` |
| `rank_xp_ledger` | Append-only XP history | `season_id`, `domain`, signed `xp`, `source`, `source_id`, unique `idempotency_key`, `earned_on` |
| `rank_quest_templates` | Fixed system quest catalog (8 daily, 4 weekly) | `period`, `domain`, `metric`, `target`, `xp_reward`, `sort_order` |
| `rank_quests` | Assigned quest instances | `user_id`, `season_id`, `period`, `period_key`, `progress`, `status`, `xp_granted`, unique `(user_id, season_id, period, period_key, template_id)` |
| `rank_quest_contributions` | Verified source events per quest | unique `(quest_id, source_key)`, `amount` |
| `rank_bosses` | One personal boss per user per season | unique `(user_id, season_id)`, `domain`, `target`, `progress`, `status`, `xp_granted` |
| `rank_boss_contributions` | Verified focus events per boss | unique `(boss_id, source_key)`, `amount` |
| `rank_achievement_definitions` | Fixed system achievement catalog (16) | closed `category`, `scope`, `condition_type`, `target`, `xp_reward`, optional `domain` / `required_tier` |
| `rank_unlock_definitions` | Fixed cosmetic catalog (16 badges/titles) | `type`, `rarity`, `icon`, `color`; system-owned |
| `rank_achievement_unlocks` | Achievement → cosmetic mapping | PK `(achievement_definition_id, unlock_definition_id)` |
| `rank_user_achievements` | Unlocked achievements per user | unique `(user_id, definition_id, scope_key)`, `season_id` nullable, snapshot text, `xp_granted` |
| `rank_user_unlocks` | Permanent cosmetic inventory | unique `(user_id, definition_id)`, FK `(achievement_id, user_id)` |
| `rank_profile_cosmetics` | Equipped badge/title | `user_id` PK, both slots nullable, FK `(user_id, unlock_id)` |
| `time_capsules` | Private letters to a future self, sealed until a local date or verified focus-minute target | `user_id`, `body`, `unlock_kind`, `unlock_date`, `target_focus_minutes`, `timezone`, `opened_at`; RPC-only |
| `victory_jar_entries` | Private small-win notes with random draw history | `user_id`, `body`, `is_pinned`, `draw_count`, `last_drawn_at`; RPC-only |

`tasks.rank_domain` (nullable, five LIFE RANK domains) is an explicit domain
override; when it is NULL the task category is mapped (see §14).

### Relationships and tenant integrity

```
auth.users 1─1 profiles 1─1 user_settings
profiles 1─* devices
profiles 1─* tasks
profiles 1─* daily_plans 1─* daily_plan_tasks *─1 tasks
daily_plans 1─* daily_plan_events
profiles 1─* focus_sessions *─1 tasks / daily_plans (nullable)
devices 1─* focus_sessions / block_rules / usage_events
daily_plans 1─* unlock_grants 1─* reward_ledger
unlock_grants 1─* usage_events (nullable)
profiles 1─* rank_seasons 1─* rank_xp_ledger (composite ownership)
profiles 1─* time_capsules
profiles 1─* victory_jar_entries
```

Migration `0003` adds `(id, user_id)` unique keys and composite foreign keys so
a row cannot reference another tenant's task, plan, device, grant or block rule
even when RLS is bypassed. `ON DELETE SET NULL (column)` keeps the owner column
intact when a nullable reference is cleared.

`daily_plan_tasks.task_id` uses `ON DELETE RESTRICT`: a task referenced by a plan
cannot be deleted, preserving history.

## 2. Enums

`task_kind` (must_do, should_do, bonus), `task_priority`, `task_category`,
`task_status`, `plan_status`, `plan_event_type`, `focus_mode`,
`focus_session_status`, `block_rule_type`, `block_category`, `block_action`,
`device_platform` (windows, android, web), `device_status`, `grant_status`,
`unlock_source`, `ledger_reason`.

## 3. Authentication bootstrap and profile validation

An `auth.users` insert creates `profiles` and `user_settings` rows. Display names
are trimmed, blank values fall back to the email local part and then to
"FocusGate user", and names are truncated to 80 characters, so sign-up cannot
fail on oversized metadata.

`profiles` inserts/updates reject blank display names and timezones that are not
present in `pg_timezone_names`.

## 4. Server-owned focus sessions

Clients have `SELECT` only on `focus_sessions`. Insert, update and delete are
revoked; the RPCs below are the only write path.

`rpc_start_focus_session(device, client_id, planned_minutes, mode, task?, plan?)`:

- requires an authenticated user and an active device owned by that user;
- `client_id` is 8–100 characters and idempotent per `(device_id, client_id)`;
- serializes starts per user with an advisory lock;
- reads the user's current `min_valid_focus_minutes`, snapshots it into
  `focus_sessions.min_valid_minutes`, and requires `planned_minutes * 2 >= min_valid_minutes`
  (rejecting impossible durations whose 2× credit cap is below the minimum threshold);
- refuses a second open session; a partial unique index
  `ux_focus_sessions_one_open` enforces this at the storage layer;
- refuses another user's task or plan, a completed/cancelled task, a closed
  plan, or a task that is not part of the plan;
- sets `started_at = now()` on the server.

`rpc_complete_focus_session(session)`:

- locks the session and checks ownership and an active device;
- derives `actual_minutes` from `floor((now() - started_at) / 60)`, clamped to
  0–600, so a client cannot claim time that did not elapse;
- `is_valid` and `credited_minutes` are recomputed by the trigger from
  server-derived minutes against the session's snapshotted `min_valid_minutes`
  (`credited_minutes = min(actual_minutes, planned_minutes * 2)` when `is_valid`);
- replay on an already completed session returns the stored result.

`rpc_cancel_focus_session(session)` records a cancelled session with zero
minutes. Completed/cancelled sessions are immutable via trigger.

Pause/resume is not exposed because the server clock cannot verify paused time.

## 5. Derived values

- `unlock_grants.remaining_minutes` = generated stored column
  `granted_minutes - consumed_minutes`.
- `tasks.completed_at` is set/cleared by trigger from `status`.
- `focus_sessions.is_valid` and `focus_sessions.credited_minutes` are recomputed
  on every insert/update:
  - `status = 'completed'` and `ended_at` present and ≥ `started_at`;
  - `actual_minutes ≥ focus_sessions.min_valid_minutes` (snapshotted at session
    start so mid-session settings changes do not alter active session rules),
    `planned_minutes * 2 ≥ focus_sessions.min_valid_minutes`, and
    `actual_minutes > 0`;
  - overtime beyond `planned_minutes × 2` does **not** invalidate the session;
    instead, `credited_minutes = least(actual_minutes, planned_minutes * 2)` when
    `is_valid = true` (and `0` when invalid or cancelled);
  - claimed minutes longer than wall-clock are clamped to elapsed minutes.
- Client-supplied `is_valid = true` or `credited_minutes` is overwritten.
  Validity and focus credit are never trusted from the client.

## 6. Focus and completion rules

A task can be completed through `rpc_complete_plan_task` only when:

1. the plan is `active`,
2. the plan task is not already completed,
3. the sum of `credited_minutes` across `is_valid` focus sessions for this exact
   `(task, plan)` is at least the plan task's `required_focus_minutes`.

Completing a focus session never marks a task done. The timer is evidence, not
the decision. `rpc_complete_plan` then requires every Must Do task to be complete.

## 7. Reward math

Defaults in `user_settings`:

| Setting | Default |
|---|---|
| `base_minutes` | 30 |
| `bonus_minutes_per_task` | 5 |
| `extra_focus_block_minutes` | 50 |
| `extra_focus_reward_minutes` | 5 |
| `max_bonus_minutes` | 30 |
| `daily_cap_minutes` | 60 |
| `min_valid_focus_minutes` | 1 |

`rpc_evaluate_unlock(plan, device, idempotency_key)`:

```
require auth, ownership, completed plan, plan_date <= today, active device
require every Must Do plan task completed (completed_at not null)
require per-task valid focus coverage for every completed plan task
bonus    = min(completed bonus tasks × bonus_minutes_per_task, max_bonus_minutes)
extra    = min(floor((valid must-do focus − required must-do focus) / 50) × 5,
               max_bonus_minutes − bonus)
granted  = min(base + bonus + extra, daily_cap_minutes)
expires  = (plan_date + 1 day) 04:00 in the user's timezone
```

A plan that is only `active` cannot be rewarded; it must be completed first.
Claiming is idempotent: the same key returns the same grant, a different key for
the same plan returns the existing base grant, and reusing a key for another
plan raises `idempotency_conflict`.

## 8. Idempotency and concurrency

| Risk | Control |
|---|---|
| Double grant via retry | unique `(user_id, idempotency_key)`; replay returns existing grant |
| Double grant via two devices | partial unique index on `daily_plan_id` where source = `daily_plan_base`; advisory lock per plan |
| Key reused with another plan | explicit `idempotency_conflict` check |
| Double spend via two devices | `SELECT … FOR UPDATE` on the grant row plus per-key advisory lock |
| Double spend via retry | unique `(user_id, idempotency_key)` on `reward_ledger` with `:consume` suffix |
| Key reused for another grant/minutes/device | explicit parameter-binding check raises `idempotency_conflict` |
| Offline duplicate focus session | unique `(device_id, client_id)` |
| Offline duplicate usage event | unique `(device_id, client_event_id)` |
| Client writes focus/rewards | table privileges revoked + guard triggers + one-open index |

RPC keys accept 8–150 characters. Ledger keys append `:grant` / `:consume` and
still fit the 200-character column constraint.

## 9. RLS and privileges

| Table | SELECT | INSERT | UPDATE | DELETE |
|---|---|---|---|---|
| profiles | own | own | own (validated) | — |
| user_settings | own | — (trigger) | **revoked** | — |
| devices | own | own | own | own |
| tasks | own | own | own | own |
| daily_plans | own | own, draft only | own (lifecycle via RPC) | own, draft only |
| daily_plan_tasks | own | own, draft plan | own (guarded) | own, draft plan |
| daily_plan_events | own | **revoked** | — | — |
| focus_sessions | own | **revoked** | **revoked** | **revoked** |
| block_rules | own | own | own | own |
| unlock_grants | own | **no client path** | **no client path** | **no client path** |
| reward_ledger | own | **no client path** | **no client path** | **no client path** |
| usage_events | own | own | — | — |
| device_sync_states | own | own | own | — |
| rank_seasons | own | **no client path** | **no client path** | **no client path** |
| rank_xp_ledger | own | **no client path** | **no client path** | **no client path** |

Plan and reward state can only be changed inside audited RPC transactions. The
reward guard requires the transaction-local `focusgate.rpc = on` flag, which only
SECURITY DEFINER functions set after validating every condition.

## 10. RPCs

| Function | Who | Effect |
|---|---|---|
| `rpc_create_daily_plan(date)` | authenticated | Get/create draft plan (idempotent). |
| `rpc_add_plan_task(plan, task, kind, start, minutes)` | authenticated | Draft only; snapshots kind + focus requirement. |
| `rpc_remove_plan_task(plan_task)` | authenticated | Draft only. |
| `rpc_confirm_plan(plan)` | authenticated | Requires ≥1 Must Do. |
| `rpc_activate_plan(plan)` | authenticated | Confirmed → active. |
| `rpc_amend_plan_task(plan_task, kind, reason)` | authenticated | Committed Must Do downgrade requires reason; writes history. |
| `rpc_complete_plan_task(plan_task)` | authenticated | Requires focus coverage; completes task + plan task. |
| `rpc_complete_plan(plan)` | authenticated | All Must Do done. |
| `rpc_start_focus_session(device, client_id, minutes, mode, task?, plan?)` | authenticated | Creates a server-timestamped running session. |
| `rpc_complete_focus_session(session)` | authenticated | Derives elapsed minutes and validity server-side. |
| `rpc_cancel_focus_session(session)` | authenticated | Cancels a running session with zero minutes. |
| `rpc_evaluate_unlock(plan, device, key)` | authenticated | Validates a completed plan and creates grant + ledger. |
| `rpc_consume_unlock_minutes(grant, device, minutes, key)` | authenticated | Row-locked, idempotent spend + ledger. |
| `rpc_revoke_device(device)` | authenticated | Revokes device, cancels its open sessions and revokes its grants. |
| `fn_expire_unlock_grants()` | owner/scheduler | Marks expired grants. |
| `rpc_ensure_current_rank_season()` | authenticated | Returns the active season, closing an expired one and opening the next. |

All `SECURITY DEFINER` functions set `search_path = public, pg_temp`, check
`auth.uid()`, and filter every query by the caller's user id. Execute is granted
to `authenticated` only; `public` and `anon` are revoked.

## 11. Views

- `v_plan_progress` (`security_invoker`): Must Do total/completed, required and
  recorded focus, completed bonus count.
- `v_reward_wallet` (`security_invoker`): earned, consumed, currently remaining.

## 12. Indexes

Covering indexes exist for user+status, user+due date, plan tasks by plan and
kind, focus sessions by user/time and task/plan (valid only), one open session
per user (partial unique), active grants by expiry, ledger by user/time, usage by
user and device/time, and events by plan/time.

## 13. Running and verifying

```bash
# Hosted/local Supabase
supabase start
supabase db reset          # migrations + seed.sql

# Verification without Docker (PGlite, real PostgreSQL semantics)
npm install
npm run db:verify
```

Verification result on this workspace: **389/389 checks passed** — every migration
applies in order, profile/auth bootstrap, RLS isolation, cross-account denial,
RPC-only plan and focus writes, server-derived focus time, one-open-session rule,
completed-plan reward gating, grant/consume idempotency, key-conflict detection,
odraft, expiry, device revocation, composite tenant constraints, full RLS
coverage, the LIFE RANK suite described in §14 (including a profile timezone
change between seasons, a rollover that inherits a boundary from another zone,
and a 30-day season crossing a real DST transition), the read API in §15, and the
Discover Suite tables/RPCs described in §21.

The hosted Supabase project, `supabase db reset` and `seed.sql` have **not** been
executed in this environment: Docker Desktop is installed but WSL is not
registered, the Docker daemon is unavailable, and no Supabase access token or
project credentials exist. The schema and RPC contracts were verified with
PGlite, a real PostgreSQL build; they still need `supabase db reset` against a
real Supabase stack before production.

## 14. LIFE RANK – seasons and XP (migration 0022)

Phase 2 adds the competitive layer. There is no rank dashboard yet: this section
describes only the storage and the server-side XP engine.

### 14.1 Tables

`rank_seasons`

| Column | Notes |
|---|---|
| `id` | uuid PK |
| `user_id` | owner; composite unique `(id, user_id)` for ownership FKs |
| `season_number` | 1, 2, 3… unique per user |
| `label` | `Season <n>` (1–80 chars) |
| `starts_at`, `ends_at` | `starts_at < ends_at`; `ends_at` is exclusive |
| `timezone_snapshot` | IANA zone used when the season was created |
| `status` | `active` or `completed` |
| `completed_at` | set when the season is closed, never before `starts_at` |

`rank_xp_ledger`

| Column | Notes |
|---|---|
| `id` | uuid PK |
| `user_id` | owner |
| `season_id` | composite FK `(season_id, user_id)` → `rank_seasons (id, user_id)`, `ON DELETE RESTRICT` |
| `domain` | one of `knowledge`, `english`, `career`, `health`, `personal` |
| `xp` | signed integer, `<> 0`, magnitude ≤ 10000 |
| `source` | `quest`, `focus_session`, `task_completion`, `streak`, `achievement`, `season`, `adjustment` |
| `source_id` | id of the verified event (nullable for manual adjustments) |
| `idempotency_key` | 8–200 chars, unique per user |
| `earned_on` | local date derived from the season timezone snapshot |
| `timezone_snapshot` | zone used for that local date |
| `metadata` | jsonb event detail (kind, minutes, ids) |

Unique constraints: `(user_id, idempotency_key)` and
`(user_id, source, source_id)` — the latter treats NULL `source_id` as distinct,
so manual adjustments are not blocked while verified events can never repeat.

### 14.2 Season lifecycle

`rpc_ensure_current_rank_season()` is the only season entry point. It derives the
user from `auth.uid()`, reads `profiles.timezone` (falling back to `UTC` when the
zone is invalid), and:

1. locks the user (`pg_advisory_xact_lock`) so two awards cannot create two seasons;
2. returns the active season while `now() < ends_at`;
3. otherwise closes it with `status = 'completed'`, `completed_at = ends_at`;
4. creates the next season starting exactly at the previous `ends_at`;
5. repeats if the user was away long enough for later windows to be over too.

A season is **30 local calendar days**: it starts at local midnight in the
snapshot timezone, and `ends_at` is the local midnight 30 calendar days later
(exclusive). A partial unique index `ux_rank_seasons_one_active` enforces one
active season per user. Changing the profile timezone never rewrites an existing
season; only the next season uses the new zone.

Because the next season starts at the exact `ends_at` of the previous one, an
event that happens just after a boundary always has a season to land in.

### 14.3 Task → domain mapping

`tasks.rank_domain` is an optional override. Effective domain:

```
coalesce(tasks.rank_domain,
         case category
           when 'study'   then 'knowledge'
           when 'work'    then 'career'
           when 'health'  then 'health'
           else 'personal'          -- personal, finance, other
         end)
```

`TaskCategory` is unchanged; the column is nullable, so existing inserts keep
working.

### 14.4 XP rules

| Event | XP |
|---|---:|
| `daily_plan_tasks` completed, kind `must_do` | 15 |
| `daily_plan_tasks` completed, kind `should_do` | 10 |
| `daily_plan_tasks` completed, kind `bonus` | 5 |
| valid completed focus session | `floor(credited_minutes / 25) * 5` |

Focus XP requires `status = 'completed'`, `is_valid = true`,
`credited_minutes > 0` and a linked task (the only verified domain source).
Sessions without a task, invalid sessions and cancelled sessions award nothing.

Awards are `AFTER UPDATE` triggers on the exact verified transition, using the
source row id as the idempotency key, so a retried RPC, a replayed plan task or a
second device cannot award the same event twice. The XP amount is never accepted
from a client: the trigger reads kind, domain and credited minutes from the
stored rows.

### 14.5 Daily cap and concurrency

120 XP per user per local day. `fn_rank_award_xp` takes a per-user, per-local-day
advisory lock, re-checks the event under the lock, sums the day's positive XP and
stores `least(requested, remaining)`. A partial award stores the XP actually
granted; when nothing remains, no row is written.

`earned_on` is a *local* date in the row's `timezone_snapshot`, so the cap only
sums rows written under the same snapshot (migration 0023). A date from another
zone describes a different 24-hour window and must not consume this one. The sum
is deliberately not scoped to a season: a rollover during the same local day
still shares one allowance. Signed adjustments (`xp < 0`) never reduce the used
amount, so a correction cannot unlock extra earnings.

The `pg_advisory_xact_lock` is what makes two concurrent devices safe. PGlite
runs the verification suite on a single connection, so those checks prove the
re-check happens per award - **not** real parallel execution. Genuine
concurrency still needs a PostgreSQL server with independent sessions.

### 14.6 Season XP vs lifetime XP

```
seasonXp   = SUM(xp) WHERE user_id = … AND season_id = <active season>
lifetimeXp = SUM(xp) WHERE user_id = …
rank       = rank engine over seasonXp
```

Starting a new season never deletes or rewrites ledger rows: season XP simply
starts at 0 while lifetime XP keeps growing. Domain stats for the rank dashboard
must filter by the active `season_id`; `RankOverview` names both values
explicitly (`seasonXp`, `lifetimeXp`) and has no ambiguous `totalXp`.

### 14.7 Security

- `rank_seasons` / `rank_xp_ledger`: RLS `SELECT` own rows only; `INSERT`,
  `UPDATE`, `DELETE` and `TRUNCATE` are revoked from `authenticated` and `anon`.
- `fn_rank_write_guard` raises unless `focusgate.rank = 'on'`, so even a future
  policy mistake or a privileged writer must go through the rank engine.
- `fn_rank_ensure_season`, `fn_rank_award_xp` and both award trigger functions
  have `EXECUTE` revoked from `public`, `anon` and `authenticated`;
  `rpc_ensure_current_rank_season` is the only client-callable rank function.
- A verified event awarded exactly once, cross-user reads blocked, cross-tenant
  season references rejected by the composite foreign key.
- Reward wallet tables (`unlock_grants`, `reward_ledger`) are untouched.

## 15. LIFE RANK read API (migration 0023)

Phase 3 adds read-only access. Migration 0022 is untouched; `0023` recreates
`fn_rank_award_xp` with the timezone-scoped cap (§14.5), adds the pagination
index and adds the overview RPC.

### 15.1 `rpc_get_rank_overview()`

`security definer`, `search_path = public, pg_temp`, no parameters. It derives
`auth.uid()`, materialises the current season through `fn_rank_ensure_season`
(the same entry point the award engine uses), then aggregates in SQL:

| Field | Source |
|---|---|
| `season` | the active `rank_seasons` row: id, number, label, window, timezone, status, length |
| `seasonXp` | `coalesce(sum(xp), 0)` filtered by `season_id` |
| `lifetimeXp` | `coalesce(sum(xp), 0)` for the user |
| `domains` | `sum(xp)` and `count(*) filter (where xp > 0)` per domain, current season only |
| `recentEvents` | the ten newest rows by `(created_at DESC, id DESC)`, all seasons |
| `updatedAt` | `max(created_at)` of the user's ledger, or the season start when empty |

`domains` is built from a `values` list of the five canonical domains, so it
always has five entries in order even when a domain has no XP. The response
carries no `idempotency_key` and no `metadata`; only the user-facing `note` is
projected out of the metadata blob.

Privileges: `EXECUTE` is granted to `authenticated` and revoked from `public`
and `anon`. The function is read-only - it never inserts, updates or deletes XP
and never touches the reward wallet.

### 15.2 Pagination

`ix_rank_xp_ledger_user_created_id` on `(user_id, created_at DESC, id DESC)`
backs history paging. The server data layer (`apps/web/lib/data/rank.ts`) pages
with a keyset comparison on `(created_at, id)` and reads `limit + 1` rows so it
knows whether another page exists. The cursor carries the full-precision
timestamp plus the row id; truncating to milliseconds could skip or repeat rows
that share a millisecond. The overview never loads the whole ledger.

### 15.3 Contract mapping

`apps/web/lib/data/rank-local.ts` maps the payload onto `RankOverview`: numeric
values are accepted as numbers or numeric strings and rejected when they are
NaN, infinite, fractional or garbage; an unknown domain or source, a malformed
timestamp or a non-array `domains`/`recentEvents` throws. A failed read
therefore throws instead of rendering invented XP. Domain totals are rebuilt
through `buildRankDomainStats`, the same aggregate helper the in-memory engine
uses, so the SQL and event-list paths cannot drift apart.

## 16. LIFE RANK quests and bosses (migration 0024)

Additive: 0022 and 0023 are untouched. The only change to existing objects is
`rank_xp_ledger_source_check`, which now also accepts `boss`, and a
`create or replace` of `fn_rank_award_xp` that accepts it. Every cap and
idempotency rule is identical.

### 16.1 Tables

| Table | Purpose |
|---|---|
| `rank_quest_templates` | The fixed catalog the engine assigns from. Rewards and targets exist only here; no client can choose one. |
| `rank_quests` | One instance per `(user, period, period_key, template)`. Snapshots the template text so edits never rewrite history. |
| `rank_quest_contributions` | Append-only verified source events; `unique (quest_id, source_key)` is the deduplication boundary. |
| `rank_bosses` | One personal boss per `(user, season)`; `unique (user_id, season_id)`. |
| `rank_boss_contributions` | Append-only boss damage; `unique (boss_id, source_key)`. |

Key constraints: `progress <= target`, `starts_at < expires_at`, a completed
row must have `completed_at` and a non-completed row must not, one active season
per user still holds, and the composite `(season_id, user_id)` foreign key keeps
a quest or boss from pointing at another user's season.

### 16.2 Assignment

`fn_rank_ensure_quests(user, season, period)`:

1. takes a per-user/per-period advisory lock;
2. expires rows whose window ended and rows bound to an older season;
3. returns if an active assignment already covers `now()` — so a timezone change
   mid-period never rewrites what the user is working on;
4. derives the period window with `fn_rank_period_window` (local calendar
   boundaries, Monday-based weeks) and returns if that `period_key` is already
   assigned;
5. rotates deterministically through the ordered catalog with
   `hash(user, period_key, period)` and inserts `on conflict do nothing`.

`fn_rank_ensure_boss(user, season)` inserts one boss per season, derived from a
hash of `(user, season)`, and expires any active boss from another season.

### 16.3 Progress

`fn_rank_process_task_completion` and `fn_rank_process_focus_completion` run
from AFTER triggers (`trg_rank_challenge_task_completion`,
`trg_rank_challenge_focus_completion`) with the same WHEN clauses as the 0022 XP
triggers. They select the active quests of the verified domain and metric, then
call `fn_rank_quest_contribute` / `fn_rank_boss_contribute`.

Each contribution function locks its row `FOR UPDATE`, inserts the source event
under the unique key, and only then advances `progress`. Reaching the target
flips the status, records `completed_at` / `defeated_at`, calls
`fn_rank_award_xp` with source `quest` / `boss` and the row id, and stores the
actual `xp` from the result in `xp_granted`. All of it is one transaction: a
failed award rolls the completion back.

### 16.4 Security

- RLS on every new table; `authenticated` can `SELECT` its own rows only.
- `INSERT/UPDATE/DELETE` is revoked from `authenticated` and `anon`, and a guard
trigger rejects any write that did not set the transaction-local
`focusgate.rank` flag.
- `rpc_get_rank_challenges()` is the only client entry point: no arguments,
`authenticated` only, reads and materialises the caller's own rows.
- Every helper (`fn_rank_ensure_*`, `fn_rank_*_contribute`,
`fn_rank_process_*`, `fn_rank_quest_payload`, the trigger functions) is revoked
from `public`, `anon` and `authenticated`, and uses
`set search_path = public, pg_temp`.
- Rewards come only from `rank_quest_templates` / the boss constants; there is
no function that accepts a progress amount, a damage amount or an XP amount
from a client.

### 16.5 Verification

`scripts/verify-db.mjs` applies migration 0024 and checks the challenge schema,
RLS, direct-write rejection, anon denial and internal-helper privileges.
`apps/web/tests/rank-challenges.test.ts` exercises assignment, every metric,
expiry, completion-once, cap behaviour, boss lifecycle and payload mapping on
PGlite. PGlite is a single connection, so neither proves concurrent writes on
two live connections.

### 16.6 Economy note

Quests and bosses share the existing 120 XP/day cap. Phase 5 did not change the
cap, the season length or any threshold; the 3,600 XP maximum sat below the old
4,300 Grandmaster entry. Phase 6 adopted Option A of
`docs/RANK_ECONOMY_AUDIT.md`: see §19.

## 17. Challenge integrity fixes (migration 0025)

Additive; 0022–0024 are immutable. Three Phase 5 defects are fixed, with no data
loss:

1. **First event before a read.** `fn_rank_process_task_completion` and
   `fn_rank_process_focus_completion` now call `fn_rank_ensure_quests` (daily and
   weekly) — and the focus path also `fn_rank_ensure_boss` — before they scan
   for active challenges. Assignments, progress and the boss therefore exist for
   a user who has never opened `/rank`. Idempotency is unchanged: the per-period
   advisory lock, the early return on an active assignment and the unique key
   still prevent a second batch.
2. **Season-aware uniqueness.** `rank_quests_period_unique` was replaced by
   `rank_quests_season_period_unique` on
   `(user_id, season_id, period, period_key, template_id)`, and both existence
   checks in `fn_rank_ensure_quests` now filter `season_id`. A local period key
   is not unique across seasons (a timezone change can reuse a date); old-season
   rows are kept and expired, never deleted, and their progress never carries
   into the new season.
3. **Accurate Health quest text.** `daily-move-body` and
   `weekly-health-consistency` now describe exactly what the backend verifies — a
   Health-domain plan task or a valid linked Health focus session. Synced health
   metrics (`daily_health_metrics`: steps, sleep, calories) are client-written
   under an owner-all policy in 0013 and are deliberately **not** a challenge
   source. Existing `rank_quests` rows keep their own text snapshot.

An index on `(user_id, season_id, period, status)` supports the season-scoped
lookups.

## 18. Achievements and cosmetics (migration 0026)

### 18.1 Definitions

`rank_achievement_definitions` is a closed catalog. Constraints enforce every
vocabulary: ten categories, two scopes, nine condition types, five domains and
eight tiers. Shape checks keep a definition honest:

- `domain_xp` requires a `domain` and no other condition may carry one;
- `rank_reached` requires a `required_tier` and no other condition may carry one;
- `xp_reward` is bounded (0–1000) and the seeded catalog stays within one day's
  120 XP allowance.

`rank_unlock_definitions` holds badges and titles with a colour/icon; the
`rank_achievement_unlocks` mapping grants one cosmetic per achievement in this
catalog while keeping reward data out of both tables.

### 18.2 Instances and ownership

`rank_user_achievements` stores **only unlocked** rows. `scope_key` is
`'lifetime'` or the season id and is part of the unique key, so the nullable
`season_id` cannot allow duplicate lifetime achievements (`UNIQUE` alone treats
NULLs as distinct). A shape check ties `scope`, `season_id` and `scope_key`
together.

`rank_user_unlocks` proves ownership structurally: the composite foreign key
`(achievement_id, user_id) → rank_user_achievements (id, user_id)` makes an
unlock that points at another user's achievement impossible, and
`unique (user_id, definition_id)` makes it happen once.

`rank_profile_cosmetics` has one row per user, both slots nullable. Composite
foreign keys prevent equipping a foreign unlock; the `fn_rank_cosmetics_guard`
trigger rejects a title in the badge slot and a badge in the title slot.

### 18.3 Evaluator

`fn_rank_evaluate_achievements(p_user_id uuid)` is internal (revoked from
`public`, `anon`, `authenticated`), `SECURITY DEFINER` with
`search_path = public, pg_temp`:

1. resolves the caller's season;
2. walks active definitions in `sort_order, key` order;
3. skips anything already unlocked for the `(user, definition, scope_key)`;
4. computes progress from verified tables — never from a payload;
5. inserts the instance `on conflict do nothing` (so a concurrent pass cannot
duplicate it), snapshotting text, target and reward;
6. calls `fn_rank_award_xp` with source `achievement`, the instance id and
   `rank_achievement:<instance id>`, then stores the actual `xp` in
   `xp_granted`;
7. inserts the mapped cosmetic `on conflict do nothing`.

A transaction-local `focusgate.achievement_eval` flag stops re-entry when the
achievement's own award would trigger evaluation again — rewards cannot cascade
unbounded.

### 18.4 Checkpoints

`trg_rank_zz_achievement_task` and `trg_rank_zz_achievement_focus` are AFTER
UPDATE triggers with the same WHEN clauses as the XP triggers. Trigger names are
alphabetical within one event, so `trg_rank_zz_*` fires after
`trg_rank_challenge_*` and `trg_rank_*_completion`, which means the evaluator
sees the ledger rows those triggers wrote in the same statement.

### 18.5 Read, reconcile and equip

- `rpc_get_rank_achievements()` — no arguments, `authenticated` only; ensures the
  season, runs the evaluator once (historical reconciliation), then returns the
  catalog joined to the caller's current-season state, the recent unlocks, the
  inventory and the equipped ids.
- `rpc_equip_rank_unlock(p_unlock_id uuid, p_slot text)` — derives `auth.uid()`,
  validates `p_slot` and ownership, writes the preference behind the guard
  flag, and returns both slots. It never creates an unlock and never awards XP.

### 18.6 Security

- RLS on all six tables; the three catalogs are readable by every authenticated
  user, the three user-owned tables only by their owner.
- `SELECT` is the only grant; `INSERT/UPDATE/DELETE/TRUNCATE` are revoked from
  `authenticated` and `anon`, and every table has a guard trigger.
- No function accepts a user id, a progress value, an unlocked status or an XP
  amount from a client.

## 19. Rank economy rebalance (Phase 6)

`apps/web/lib/domain/rank-config.ts` is still the only source of thresholds.
Phase 6 lowered them (Iron 0–199 … Grandmaster 3200+) so the theoretical season
maximum of 3,600 XP can reach the top tier. No SQL function contains the ladder;
the only duplicated number is each `rank_reached` definition's `target`, and a
test asserts it equals `getRankTierConfig(tier).minXp`. The cap, the season
length and every XP rule are unchanged, and no ledger row was modified — rank is
derived at read time, so an in-flight user may see a different tier immediately.

## 20. Release integrity (migration 0027)

Additive only; 0022–0026 are immutable.

### 20.1 `fn_rank_net_xp(uuid, uuid, text) → integer`

```sql
select coalesce(sum(l.xp), 0)::integer
  from public.rank_xp_ledger l
 where l.user_id = p_user_id
   and (p_season_id is null or l.season_id = p_season_id)
   and (p_domain   is null or l.domain   = p_domain);
```

One rule for “how much XP does this user have”: net of every ledger row,
negative `adjustment` rows included. `null` season means lifetime, `null` domain
means all five. `SECURITY INVOKER`, `STABLE`, and `EXECUTE` revoked from `public`,
`anon` and `authenticated`; it is only called by the evaluator, which runs as the
function owner.

### 20.2 Evaluator: net conditions

`fn_rank_evaluate_achievements` is recreated with four changed branches:

| Condition | Before (0026) | After (0027) |
|---|---|---|
| `lifetime_xp` | `sum(xp) where xp > 0` | `fn_rank_net_xp(uid)` |
| `season_xp` | `sum(xp) where xp > 0 and season` | `fn_rank_net_xp(uid, season)` |
| `domain_xp` | `sum(xp) where xp > 0 and domain` | `fn_rank_net_xp(uid, season?, domain)` |
| `rank_reached` | `sum(xp) where xp > 0 and season` | `fn_rank_net_xp(uid, season?)` |

The snapshot insert now uses `least(greatest(v_progress, 0), target)` so a
negative net total cannot break `progress >= 0`. Everything else — catalog order,
re-entrancy flag, `on conflict do nothing`, the single `fn_rank_award_xp` reward
path, the cosmetic grant — is unchanged.

Already-unlocked rows are never touched: achievements are permanent, and a later
refund does not revoke an instance or its cosmetic. Only new unlocks use the net
rule.

### 20.3 `fn_rank_cosmetics_guard` DELETE semantics

The guard is attached to `INSERT OR UPDATE OR DELETE` on
`rank_profile_cosmetics`, but read `NEW` unconditionally. A `BEFORE DELETE`
trigger has no `NEW` record, so PostgreSQL raised `record "new" is not assigned
yet` and the delete — including every `ON DELETE CASCADE` from
`rank_user_achievements` → `rank_user_unlocks` and from a profile cleanup — was
cancelled. The body now:

1. checks the `focusgate.rank` flag for every operation;
2. `return old` when `TG_OP = 'DELETE'`;
3. validates slot ownership and stamps `updated_at` only for `INSERT`/`UPDATE`.

`fn_rank_write_guard` (0022) and `fn_rank_challenge_write_guard` (0024/0026)
already handled `DELETE`; they were audited and left unchanged.

Consequence worth knowing: the two slots are separate composite foreign keys, and
PostgreSQL cannot `SET NULL` on one column of a composite key, so deleting an
*equipped* unlock removes the whole cosmetics row (both slots clear). Deleting an
achievement cascades its unlock, which cascades the equipped row.

### 20.4 Verification

- `scripts/verify-db.mjs` applies 0001–0029 and adds: the evaluator no longer
  contains `l.xp > 0`; four net-XP scenarios (season below/at threshold, domain
  net, lifetime net across seasons); the backend can delete a cosmetics row; a
  client cannot; deleting an equipped unlock clears the row; deleting an
  achievement clears unlock and equipped title.
- `apps/web/tests/rank-achievements.test.ts` adds the same net scenarios plus
  “a negative adjustment never revokes an earned achievement”.
- `npm run db:integration:supabase` runs the five cross-connection races against
a real database and reports **NOT RUN** without `SUPABASE_DB_URL` +
  `RANK_INTEGRATION_CONFIRM=yes`. It has not been run in this environment.

## 21. Discover Suite – time capsules and victory jar (migrations 0047–0048)

Both tables are private, single-owner, RPC-only and have RLS enabled. Direct
privileges are revoked from `public`, `anon` and `authenticated`; every RPC is
`SECURITY DEFINER` with `search_path = public, pg_temp` and derives the owner
from `auth.uid()` (never a client-supplied user id). Neither table touches
`coin_ledger`, `rank_xp_ledger`, `unlock_grants` or any reward balance.

### 21.1 `time_capsules` (0047)

- `body` trimmed length 20–1200; `timezone` 1–80 chars, snapshotted from the
  profile at creation (falls back to `UTC` if invalid).
- Unlock shape check: `date` requires a non-null date and null target;
  `focus_minutes` requires null date and target 30–5000.
- Creation rejects dates at or before the profile-timezone today and dates more
  than 730 days ahead.
- Focus progress sums `focus_sessions.credited_minutes` where
  `user_id = auth.uid()`, `status = 'completed'`, `is_valid = true` and
  `started_at >= time_capsules.created_at`. Progress is clamped to the target
  for payloads.
- `rpc_list_time_capsules()` returns metadata, derived state (`sealed`, `ready`,
  `opened`) and focus progress but **never `body`** — even for opened rows.
- `rpc_open_time_capsule(p_id)` row-locks the owner's capsule, re-checks date or
  focus readiness, sets `opened_at` once (idempotent re-open keeps the original
  timestamp) and only then returns `body`.
- `rpc_delete_time_capsule(p_id)` deletes the owner's row regardless of state;
  foreign or missing ids raise `time_capsule_not_found`.
- Index: `ix_time_capsules_user_created (user_id, created_at desc)`.

### 21.2 `victory_jar_entries` (0048)

- `body` trimmed length 1–280; `draw_count >= 0`.
- Listing order is pinned first, then newest (`created_at desc`, stable id
  tie-break).
- Draw selects randomly from the owner's rows, excluding the most recently
  drawn note (`last_drawn_at`) whenever more than one note exists, then
  increments `draw_count` and stamps `last_drawn_at`. An empty jar returns
  `null`. Single-note jars may redraw that note.
- Pin toggle and delete operate only on the caller's rows; missing or foreign
  ids raise `victory_note_not_found`.
- Indexes: `(user_id, is_pinned desc, created_at desc)` for listing and
  `(user_id, last_drawn_at desc)` for last-draw lookup.

### 21.3 Verification coverage

`scripts/verify-db.mjs` proves direct insert/select revocation, anonymous
denial, validation bounds, timezone snapshotting, sealed/ready/opened
transitions, pre-seal/invalid session exclusion, metadata-only list payloads,
idempotent re-open, cross-account non-visibility and non-mutation, jar trimming,
pinned-first ordering, non-repeating draws, draw count/last-drawn timestamp and
owner-only delete. `apps/web/tests/discover-suite.test.ts` mirrors the client
domain rules, and `npm run verify:all` plus `npm run web:build` cover the web
routes.
