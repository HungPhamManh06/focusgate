# FocusGate – API

The backend exposes **no custom HTTP API**. Clients talk to Supabase directly
(PostgREST + Realtime) with the anon key and a user JWT; authorization is RLS and
privileges. This document defines the contracts the web app, Android app and
Windows agent use, and the server-side rules they must not bypass.

## 1. Conventions

- Base URL: `https://<project>.supabase.co` (local: `http://127.0.0.1:54321`).
- `apikey`: anon key. `Authorization: Bearer <access_token>` for user requests.
- All user tables have RLS; a request without a valid JWT sees nothing.
- Timestamps are ISO-8601 UTC. Dates are `YYYY-MM-DD` in the user's timezone.
- Errors are PostgREST errors: `{ code, message, details, hint }`. Business
  errors raised by RPCs use SQLSTATE `55000` / `42501` / `P22023` and a message
  prefixed with a stable code (`plan_requirements_unmet: …`).

## 2. Authentication

| Operation | Supabase call |
|---|---|
| Register | `auth.signUp({ email, password, options: { data: { display_name } } })` |
| Sign in | `auth.signInWithPassword({ email, password })` |
| Sign out | `auth.signOut()` |
| Password reset | `auth.resetPasswordForEmail(email, { redirectTo })` |
| Refresh | `auth.refreshSession()` (SDK handles expiry) |
| Profile | `from('profiles').select().eq('id', user.id).single()` |
| Devices | `from('devices').select()` / `rpc('rpc_revoke_device', { p_device_id })` |

A new user automatically gets a `profiles` row and `user_settings` defaults via
an `auth.users` trigger. The client never inserts them. Display names are
trimmed/truncated safely, and profile updates reject blank names or unknown IANA
timezones.

## 3. Direct table access (RLS-scoped)

Allowed for ordinary CRUD:

- `profiles`, `devices`, `tasks`, `block_rules`, `usage_events`,
  `device_sync_states`
- `daily_plans` / `daily_plan_tasks` only while the plan is `draft`
- `user_settings` **select only** (reward configuration is server-controlled)
- `daily_plan_events` **select only** (audit history is RPC-written)
- `focus_sessions` **select only** (start/complete/cancel through RPCs)
- `unlock_grants`, `reward_ledger` **select only**
- `rank_seasons`, `rank_xp_ledger` **select only** (XP is awarded by the backend)

Forbidden by privilege, not just by UI: any insert/update/delete on
`focus_sessions`, `daily_plan_events`, `user_settings`, `unlock_grants`,
`reward_ledger`, `rank_seasons` or `rank_xp_ledger`.

Discover Suite tables are **RPC-only**: `time_capsules` and
`victory_jar_entries` have RLS enabled and all table privileges revoked from
`public`, `anon` and `authenticated`. Read and write them only through the RPCs
in §4.1.

## 4. RPC contracts

### `rpc_create_daily_plan(p_plan_date date default null) → jsonb`

```json
{ "planId": "uuid", "created": true }
```

### `rpc_add_plan_task(p_plan_id, p_task_id, p_kind, p_planned_start, p_planned_minutes) → jsonb`

```json
{ "planTaskId": "uuid", "created": true }
```

Draft plans only. `kind` defaults to the task's kind; the plan task snapshots
`required_focus_minutes` at that moment.

### `rpc_confirm_plan(p_plan_id) → jsonb`
### `rpc_activate_plan(p_plan_id) → jsonb`

```json
{ "status": "confirmed", "changed": true }
```

Requires at least one Must Do task. Invalid transitions raise
`invalid plan transition: …`.

### `rpc_amend_plan_task(p_plan_task_id, p_new_kind, p_reason) → jsonb`

```json
{ "changed": true, "exception": true }
```

Downgrading a committed Must Do requires a reason of ≥5 characters and writes a
`daily_plan_events` row of type `exception_granted`.

### `rpc_complete_plan_task(p_plan_task_id) → jsonb`

```json
{ "completed": true, "alreadyCompleted": false, "focusMinutes": 25 }
```

Fails with `plan_requirements_unmet: 0 of 25 required focus minutes recorded`
when coverage is missing. Never fires from a timer.

### `rpc_complete_plan(p_plan_id) → jsonb`

```json
{ "status": "completed", "changed": true }
```

### `rpc_start_focus_session(p_device_id, p_client_id, p_planned_minutes, p_mode, p_task_id?, p_daily_plan_id?) → jsonb`

```json
{
  "sessionId": "uuid",
  "status": "running",
  "startedAt": "2026-11-21T09:00:00Z",
  "plannedMinutes": 25,
  "minValidMinutes": 5,
  "idempotent": false
}
```

- The server sets `started_at`; the client cannot submit a timestamp.
- `client_id` is 8–100 characters and idempotent per `(device_id, client_id)`.
- Snapshots the user's current `min_valid_focus_minutes` into `focus_sessions.min_valid_minutes` and enforces `planned_minutes * 2 >= min_valid_minutes` (`invalid_input` if the 2× credit cap is below the minimum threshold).
- Requires an active device owned by the caller, and refuses a second open
  session (`focus_session_active`).
- Optional task/plan must belong to the caller; a plan-linked session requires a
  task that is part of that plan.

### `rpc_complete_focus_session(p_session_id) → jsonb`

```json
{
  "sessionId": "uuid",
  "actualMinutes": 26,
  "creditedMinutes": 26,
  "plannedMinutes": 25,
  "minValidMinutes": 5,
  "isValid": true,
  "endedAt": "2026-11-21T09:26:00Z",
  "idempotent": false
}
```

The server derives elapsed minutes from its own clock, validates against the session's snapshotted `min_valid_minutes`, and caps `credited_minutes` at `min(actual_minutes, planned_minutes * 2)`. The client does not send minutes. Replaying a completed session is idempotent.

### `rpc_cancel_focus_session(p_session_id) → jsonb`

```json
{ "sessionId": "uuid", "cancelled": true, "idempotent": false }
```

Records a cancelled session with zero minutes. Completed/cancelled sessions
cannot be modified.

### `rpc_evaluate_unlock(p_plan_id, p_device_id, p_idempotency_key) → jsonb`

```json
{
  "grantId": "uuid",
  "grantedMinutes": 35,
  "remainingMinutes": 35,
  "idempotent": false,
  "breakdown": { "base": 30, "bonus": 5, "extraFocus": 0, "cappedAt": 35 }
}
```

- The plan must be `completed`, not merely `active`.
- `idempotency_key`: 8–150 chars, unique per user.
- Replay (same key, or any key again for the same plan) returns the existing grant
  with `"idempotent": true`.
- Reusing a key for another plan raises `idempotency_conflict`.
- One base grant per plan is enforced by a partial unique index and a per-plan
  advisory lock.

### `rpc_consume_unlock_minutes(p_grant_id, p_device_id, p_minutes, p_idempotency_key) → jsonb`

```json
{
  "grantId": "uuid",
  "consumedMinutes": 10,
  "remainingMinutes": 25,
  "idempotent": false
}
```

- Row lock plus a per-key advisory lock prevents two devices spending concurrently.
- The key is bound to the original grant, minute count and device; replaying it
  with different parameters raises `idempotency_conflict`.
- Errors: `grant_not_found`, `grant_expired`, `grant_exhausted`.
- Replaying the same key returns the stored result and **does not** spend again.
- A revoked device cannot spend.

### `rpc_revoke_device(p_device_id) → jsonb`

```json
{ "revoked": true, "revokedGrants": 1 }
```

Also cancels the device's open focus sessions so it cannot leave a server-timed
session running after revocation.

### `rpc_ensure_current_rank_season() → jsonb`

```json
{
  "seasonId": "uuid",
  "seasonNumber": 1,
  "label": "Season 1",
  "startsAt": "2026-12-04T17:00:00Z",
  "endsAt": "2027-01-03T17:00:00Z",
  "timezone": "Asia/Ho_Chi_Minh",
  "status": "active",
  "lengthDays": 30
}
```

- Takes no parameters: the user comes from `auth.uid()` and the timezone from
  `profiles.timezone`, so the browser clock/zone is never trusted.
- Idempotent while the season is active; an expired season is closed at its own
  `ends_at` and the next one starts at that exact instant (no XP gap).
- `endsAt` is exclusive. A season is 30 local calendar days starting at local
  midnight in the timezone snapshot stored on the season.
- One active season per user, enforced by a partial unique index and a per-user
  advisory lock.

### LIFE RANK XP (awarded automatically, never by the client)

| Verified event | XP |
|---|---:|
| `rpc_complete_plan_task` / `rpc_complete_plan_task_direct`, kind `must_do` | 15 |
| … kind `should_do` | 10 |
| … kind `bonus` | 5 |
| `rpc_complete_focus_session` with `is_valid` and a linked task | `floor(creditedMinutes / 25) * 5` |
| Quest reaching its target (source `quest`, source id = quest id) | template reward: 20 / 40 / 70 / 120 |
| Season boss progress reaching its target (source `boss`) | 150 |

Quest and boss rewards use the same engine, the same idempotency rules and the
same 120 XP/day cap as task and focus XP. A reward can be paid partially or not
at all; the challenge rows store the actual amount (`xp_granted`).

There is no client-callable XP RPC. Completing the verified event is the only
way to earn XP; the amount, domain and daily cap are decided by the backend.
Maximum 120 XP per user per local day (season timezone); only rows carrying
the same `timezone_snapshot` count towards that day, so changing timezone
between seasons cannot consume a new day's allowance. Replays, cancelled
sessions and invalid sessions award nothing. Clients read `rank_seasons` and
`rank_xp_ledger` (own rows only); season XP is `SUM(xp)` for the active
`season_id`, lifetime XP is `SUM(xp)` for the user.

### `rpc_get_rank_overview() → jsonb`

```json
{
  "season": {
    "id": "uuid",
    "seasonNumber": 2,
    "label": "Season 2",
    "startsAt": "2026-12-04T17:00:00Z",
    "endsAt": "2027-01-03T17:00:00Z",
    "timezone": "Asia/Ho_Chi_Minh",
    "status": "active",
    "lengthDays": 30
  },
  "seasonXp": 1250,
  "lifetimeXp": 2850,
  "domains": [
    { "domain": "knowledge", "xp": 600, "eventCount": 20 }
  ],
  "recentEvents": [
    {
      "id": "uuid",
      "domain": "english",
      "xp": 10,
      "source": "task_completion",
      "sourceId": "uuid",
      "occurredAt": "2026-12-04T10:00:00Z",
      "note": null
    }
  ],
  "updatedAt": "2026-12-04T10:00:00Z"
}
```

- Takes no parameters: `auth.uid()` is the only identity, so there is no user id
  to pass or spoof.
- `seasonXp` is `SUM(xp)` of the active season; `lifetimeXp` is `SUM(xp)` of every
  row. The competitive rank is always computed from `seasonXp`.
- `domains` always contains all five canonical domains in order
  (`knowledge`, `english`, `career`, `health`, `personal`) and aggregates the
  current season only. `eventCount` counts positive events; a negative total is
  reported as 0 XP.
- `recentEvents` holds at most ten events ordered by `created_at DESC, id DESC`,
  across all seasons. Internal columns (`idempotency_key`, `metadata`) are never
  returned.
- Read-only with respect to progression: the call never writes XP,
  quest progress, or achievements, and never touches `unlock_grants` or
  `reward_ledger`. For the Web `/rank` dashboard it lazily ensures the current
  `rank_seasons` row exists via `rpc_ensure_current_rank_season()`.
- Pure native reads (`GET /api/agent/rank`) call `rpc_get_rank_overview_readonly()`
  (migration `0029`), which returns the same payload shape with zero writes
  (returns `season: null` if no season row exists yet).
- The full history is paged by the server data layer
  (`getRankXpHistory(limit, cursor)`, at most 50 rows per page), not by this RPC.

### `rpc_get_rank_challenges() → jsonb`

One read for the challenge sections of `/rank`. Pure native reads
(`GET /api/agent/rank`) call `rpc_get_rank_challenges_readonly()` (migration
`0029`), which projects only existing rows with zero writes (`seasonId: 'none'`,
empty lists, and `boss: null` if nothing has been materialized yet).

```json
{
  "seasonId": "uuid",
  "timezone": "Asia/Ho_Chi_Minh",
  "daily": [
    {
      "id": "uuid",
      "title": "Study sprint",
      "titleVi": "Chặng học tập",
      "description": "Complete 3 study tasks today.",
      "descriptionVi": "Hoàn thành 3 nhiệm vụ học tập hôm nay.",
      "domain": "knowledge",
      "difficulty": "easy",
      "metric": "tasks_completed",
      "target": 3,
      "progress": 1,
      "xpReward": 20,
      "period": "daily",
      "periodKey": "2026-12-04",
      "seasonId": "uuid",
      "startsAt": "2026-12-03T17:00:00Z",
      "expiresAt": "2026-12-04T17:00:00Z",
      "status": "active",
      "completedAt": null,
      "xpGranted": 0
    }
  ],
  "weekly": [],
  "boss": {
    "id": "uuid",
    "title": "The Iron Guardian",
    "titleVi": "Vệ Binh Sắt",
    "domain": "health",
    "metric": "focus_minutes",
    "target": 600,
    "progress": 120,
    "xpReward": 150,
    "status": "active",
    "startsAt": "2026-12-03T17:00:00Z",
    "endsAt": "2027-01-02T17:00:00Z",
    "defeatedAt": null,
    "xpGranted": 0
  },
  "history": [],
  "dailyXp": 35,
  "dailyCap": 120,
  "updatedAt": "2026-12-04T10:00:00Z"
}
```

- No parameters: `auth.uid()` only. There is no user id to pass or spoof.
- Idempotent: the call materialises the caller's current daily/weekly
  assignments and season boss if missing (behind a per-user advisory lock).
  Repeating it never creates a second batch and never awards XP by itself.
- `daily` / `weekly` contain the current period's `active` and `completed`
  quests. `history` contains at most twelve finished (completed or expired)
  periods, newest first — the whole challenge ledger is never returned.
- `progress` and `xpGranted` are database values. `xpReward` is the configured
  reward; `xpGranted` is what the daily cap actually allowed (0 is possible).
- Internal keys (idempotency keys, contribution source keys) are never exposed.
- Execute is granted to `authenticated` only; `anon` is denied.

### `rpc_get_rank_achievements() → jsonb`

One read for `/rank/achievements` and the dashboard summary. It reconciles the
caller's achievements (so verified progress earned before Phase 6 is honoured),
then returns the catalog plus the caller's state.

```json
{
  "seasonId": "uuid",
  "timezone": "Asia/Ho_Chi_Minh",
  "unlockedCount": 1,
  "totalCount": 19,
  "completionPercent": 5,
  "achievements": [
    {
      "definition": {
        "id": "uuid",
        "key": "first-step",
        "category": "productivity",
        "title": "First Step",
        "titleVi": "Bước đầu tiên",
        "description": "Complete your first plan task.",
        "descriptionVi": "Hoàn thành nhiệm vụ đầu tiên trong kế hoạch.",
        "domain": null,
        "scope": "lifetime",
        "conditionType": "tasks_completed",
        "target": 1,
        "xpReward": 20,
        "tier": null,
        "sortOrder": 10
      },
      "progress": {
        "definitionId": "uuid",
        "status": "unlocked",
        "progress": 1,
        "target": 1,
        "unlockedAt": "2026-12-05T05:55:59Z",
        "xpReward": 20,
        "xpGranted": 20
      },
      "unlock": {
        "id": "uuid",
        "definitionId": "uuid",
        "key": "first-spark",
        "type": "badge",
        "title": "First Spark",
        "titleVi": "Tia lửa đầu",
        "description": "A badge for the very first completed task.",
        "descriptionVi": "Huy hiệu cho nhiệm vụ đầu tiên.",
        "rarity": "common",
        "icon": "✦",
        "color": "#c2452d",
        "unlockedAt": "2026-12-05T05:55:59Z"
      }
    }
  ],
  "recent": [],
  "unlocks": [],
  "equipped": { "badgeId": null, "titleId": null },
  "dailyXp": 35,
  "dailyCap": 120,
  "updatedAt": "2026-12-05T05:55:59Z"
}
```

- No parameters: `auth.uid()` only.
- `achievements` always contains **every active definition** (nineteen), so the
  UI can render the locked state without a second call. A locked entry has
  `status: "locked"`, `progress: null` and `unlock: null`; the server never
  fabricates progress for something that has not been earned.
- `progress.xpGranted` is what the daily cap actually paid. It can be 0 (or less
  than `xpReward`) while the achievement is still unlocked and the cosmetic still
  owned.
- `unlocks` is the caller's inventory; `equipped` holds the ids of the equipped
  badge and title (or `null`).
- It is `authenticated`-only and idempotent; it can only create achievements the
  caller has already earned from verified data.

### `rpc_equip_rank_unlock(p_unlock_id uuid, p_slot text) → jsonb`

Equips or unequips a cosmetic unlock in slot `'badge' | 'title'`. Validates unlock ownership and slot type compatibility; never awards XP.

### `rpc_get_rank_equipped_identity() → jsonb`

Read-only (`authenticated` only, revoked from `anon`/`public`), migration `0028`. Derives `auth.uid()`, runs zero writes and zero achievement evaluations, and returns `{ badge, title }` cosmetic display fields in one RPC round trip.

### `rpc_get_rank_recent_achievements(p_limit integer default 5) → jsonb`

Read-only (`authenticated` only), migration `0028`. Clamps `p_limit` to `1..10` and returns the caller's newest unlocked achievement summaries + cosmetic previews without evaluating achievements.

### `GET /api/agent/rank` (Phase 8 native client read endpoint)

Pure read-only HTTP endpoint for Android and Windows clients (zero database
writes via `rpc_get_rank_overview_readonly`, `rpc_get_rank_challenges_readonly`,
`rpc_get_rank_equipped_identity`, and `rpc_get_rank_recent_achievements`).
Mutations (`POST`, `PUT`, `PATCH`, `DELETE`) return `405 Method Not Allowed`.

- **Authentication:**
  - **Bearer (`Authorization: Bearer <token>`):** requires `?deviceId=<uuid>`
    (`400 invalid_request` if missing or malformed), owned by the caller
    (`403 device_not_found`) and `active` (`403 device_revoked`). An invalid or
    empty `Authorization` header returns `401` and never falls back to cookies.
  - **Cookie session (Web):** `?deviceId` is optional, but validated if sent.
- **Response (`contractVersion: 1`):** `{ contractVersion, seasonXp, lifetimeXp, tier, season, domains[5], challenges, boss, identity, recentAchievements, updatedAt }`.
- **Errors:** `401 not_authenticated`, `400 invalid_request`, `403 device_revoked | device_not_found`, `503 rank_read_failed` (never degrades to fabricated `0 XP`).

Equips one cosmetic slot. `p_slot` is `'badge'` or `'title'`; `p_unlock_id` is an
id from `rpc_get_rank_achievements().unlocks`, or `null` to unequip.

```json
{ "slot": "badge", "badgeId": "uuid", "titleId": null, "updatedAt": "2026-12-05T06:00:00Z" }
```

- Derives `auth.uid()`; there is no user id parameter.
- Rejects an unlock the caller does not own (`42501` `unlock_not_owned`), a badge
  in the title slot and a title in the badge slot.
- It only changes a preference: it never creates an unlock and never awards XP.
- Clients cannot write `rank_profile_cosmetics` directly; this RPC is the only
  path.

### Challenge progress (never sent by a client)

There is no progress, damage or claim RPC. Progress is written by database
triggers on the same verified transitions that award rank XP:

| Metric | Verified event |
|---|---|
| `tasks_completed` | `daily_plan_tasks.completed_at` NULL → NOT NULL |
| `focus_minutes` | focus session → `completed` + `is_valid` + `credited_minutes > 0` + linked task |
| `sessions` | same focus transition |
| `days` | any of the above, once per local date |

A contribution only counts when the task's effective domain matches the quest
(or boss) domain, and the same source event can never contribute twice.

Since migration 0025 those triggers also materialise the season's daily quests,
weekly quests and (for focus) the boss **before** they look for something to
advance. A first task or first session therefore counts even if the user never
opened `/rank`; there is no read-before-write requirement.

Achievement progress follows the same rule: verified events, evaluated by
`fn_rank_evaluate_achievements`, never a client payload. There is no achievement
progress, unlock or XP endpoint.

Since migration 0027 every XP condition (`lifetime_xp`, `season_xp`, `domain_xp`,
`rank_reached`) is computed with `fn_rank_net_xp`: the **net** ledger sum,
including negative `adjustment` rows, exactly like `rpc_get_rank_overview`. A
refund therefore lowers the ladder and new achievement unlocks together; an
already-unlocked achievement is never revoked. No endpoint changed shape in
Phase 7 — there is nothing new for a client to call, and still no way to send a
user id, an XP amount or a progress value.

### Rank domain on tasks (`tasks.rank_domain`)

`tasks.rank_domain` is a nullable `knowledge | english | career | health |
personal` override. It is written through the normal task insert/update payload
(no XP amount, no award call):

| `rank_domain` | Effect on the next award |
|---|---|
| `NULL` (Automatic) | category mapping: `study → knowledge`, `work → career`, `health → health`, `personal / finance / other → personal` |
| `english` on a `study` task | XP goes to `english` |
| any other domain | that domain, whatever the category |

Changing it never rewrites history: ledger rows already written keep the domain
and XP they were awarded with. The check constraint rejects unknown values with
`23514`, and the web form validates the same list first.

### 4.1 Discover Suite – time capsules and victory jar (migrations 0047–0048)

All functions are `SECURITY DEFINER`, pin `search_path = public, pg_temp`,
derive the owner from `auth.uid()`, and are executable by `authenticated` only.
They never award coins, XP, or unlock grants.

**Time capsules (`time_capsules`)**

| RPC | Params | Response |
|---|---|---|
| `rpc_create_time_capsule` | `p_body text`, `p_unlock_kind text`, `p_unlock_date date`, `p_target_focus_minutes integer` | capsule metadata (no `body`) |
| `rpc_list_time_capsules` | — | `{ "capsules": [ … ] }` metadata only |
| `rpc_open_time_capsule` | `p_id uuid` | capsule metadata **plus `body`** |
| `rpc_delete_time_capsule` | `p_id uuid` | `{ "deleted": true, "id": "…" }` |

- Body trimmed 20–1200 chars. `unlock_kind` is `'date'` (date required, target
  null; tomorrow through profile-local today + 730) or `'focus_minutes'` (date
  null; target 30–5000).
- The profile IANA timezone is snapshotted into `timezone` at creation.
- Focus progress sums `credited_minutes` of the owner's completed, valid
  sessions with `started_at >= created_at`, clamped to target.
- List items carry `id`, `unlockKind`, `unlockDate`, `targetFocusMinutes`,
  `currentFocusMinutes`, `timezone`, `createdAt`, `openedAt`, `state`
  (`sealed | ready | opened`) — never `body`.
- Opening re-checks readiness server-side; `time_capsule_locked` when sealed;
  successful open sets `opened_at` once and repeats idempotently.
- Foreign/missing ids raise `time_capsule_not_found`.

**Victory jar (`victory_jar_entries`)**

| RPC | Params | Response |
|---|---|---|
| `rpc_add_victory_note` | `p_body text` | fresh note object |
| `rpc_list_victory_notes` | — | `{ "notes": [ … ] }` pinned-first then newest |
| `rpc_draw_victory_note` | — | drawn note object or `null` (empty jar) |
| `rpc_toggle_victory_pin` | `p_id uuid` | updated note object |
| `rpc_delete_victory_note` | `p_id uuid` | `{ "deleted": true, "id": "…" }` |

- Note body trimmed 1–280 chars.
- Note payload: `id`, `body`, `isPinned`, `drawCount`, `lastDrawnAt`,
  `createdAt`.
- Draw picks randomly among the owner's notes, excluding the most recently
  drawn note (`last_drawn_at`) when more than one exists, then increments
  `draw_count` and sets `last_drawn_at`.
- Foreign/missing ids raise `victory_note_not_found`.

## 5. Error codes

| Code in message | Meaning | Client behaviour |
|---|---|---|
| `not_authenticated` | Missing/expired JWT | Sign in again |
| `forbidden` | Row/device/plan not owned | Do not retry; refresh state |
| `plan_not_found` | Plan missing | Create today's plan |
| `plan_not_active` | Wrong state for the operation | Refresh the plan |
| `plan_requirements_unmet` | Tasks or focus incomplete | Show what is missing |
| `plan_expired` | Unlock window passed | No grant; next plan |
| `grant_exhausted` | Balance too low | Offer focus/plan flow |
| `grant_expired` | Window ended | Re-evaluate tomorrow |
| `focus_session_active` | Another session is open | Finish or cancel it |
| `focus_session_closed` | Session completed/cancelled | Refresh focus state |
| `idempotency_conflict` | Key reused with different parameters | Generate a new key; do not retry blindly |
| `invalid_input` | Validation failure | Surface message |
| `invalid_capsule_body` | Letter body not 20–1200 chars after trim | Fix letter length |
| `invalid_unlock_kind` | Unknown letter unlock kind | Choose date or focus minutes |
| `invalid_unlock_date` | Letter date is today/past or >730 days ahead | Choose a future date within 730 days |
| `invalid_unlock_condition` | Both or neither unlock conditions supplied | Supply exactly one condition |
| `invalid_focus_target` | Focus target outside 30–5000 | Enter 30–5000 minutes |
| `time_capsule_locked` | Letter's date or focus target not yet reached | Keep sealed; retry later |
| `time_capsule_not_found` | Letter missing or owned by another user | Refresh the list |
| `invalid_victory_note_body` | Victory note empty or >280 chars after trim | Fix note length |
| `victory_note_not_found` | Victory note missing or owned by another user | Refresh the jar |

## 6. Sync protocol (Phase 4)

Because Phase 0 defines the tables, the protocol is fixed now:

**Pull**

```http
GET /rest/v1/tasks?user_id=eq.<uid>&updated_at=gt.<cursor>&order=updated_at.asc
GET /rest/v1/daily_plans?user_id=eq.<uid>&updated_at=gt.<cursor>
GET /rest/v1/block_rules?device_id=eq.<device>&updated_at=gt.<cursor>
```

Store the maximum `updated_at` seen in `device_sync_states.cursor`.

**Push**

- Focus sessions: `rpc_start_focus_session` / `rpc_complete_focus_session` with
  the device's stable `client_id`; a replay returns the same session. Direct
  `POST /rest/v1/focus_sessions` is denied by privilege.
- Usage events: same with `client_event_id`.
- Task edits: `PATCH` with `updated_at` precondition; if the server row is newer,
  fetch and apply the server version (last-write-wins).
- Plan mutations: never pushed directly — the device replays the RPC.

Rewards are never pushed. The device asks the server to evaluate.

## 7. Realtime

Planned channels (Phase 4):

| Channel | Payload | Consumer |
|---|---|---|
| `device:<id>:policy` | `{ policyVersion, rules[] }` | Android/Windows apply new block policy |
| `user:<id>:rewards` | `{ grantId, remainingMinutes, status }` | Wallet UI |
| `user:<id>:plans` | `{ planId, status }` | Planner UI |

Realtime is a notification mechanism only. A client that receives a reward event
still reads the authoritative row; it never credits itself.

## 8. Windows agent / Android device authentication (Phase 1)

Design constraints, not yet implemented:

1. The device signs in with the user's Supabase session (device code flow) or a
   short-lived device pairing token created from the web dashboard.
2. The backend stores only a device id, public key and status. Refresh tokens
   are sealed on-device (DPAPI on Windows, Keystore on Android).
3. Every sync request re-checks `devices.status = 'active'` and that
   `device.user_id = auth.uid()`.
4. A revoked device can read nothing and its grants are revoked.
5. No endpoint accepts a command to execute on the device. The agent pulls
   policy; it never accepts shell instructions.

## 9. Things deliberately absent

- No mock endpoints, no seeded production data, no client-side reward
  calculation, no service-role key in any client.
- No Edge Function yet. When added (Phase 4/5), it will hold the service role and
  call the same RPCs, never duplicate their logic.
