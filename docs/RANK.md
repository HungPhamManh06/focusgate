# LIFE RANK

FocusGate's competitive ladder: a 30-day season, five life domains, eight tiers.
This document describes the shipped system end to end. Phase 1 built the engine,
Phase 2 the database + XP award triggers, Phase 3 the read API, and Phase 4 the
dashboard, history page and task → domain selector.

## 1. Principles

1. Rank is derived from **season XP**, never from lifetime XP.
2. XP is awarded only by the backend, only from verified events (a completed
   plan task, a valid focus session tied to a task). There is no client-callable
   XP award RPC.
3. The client never sends an XP amount. It can only choose which domain a task
   will feed.
4. Rank XP is independent of the Reward Wallet (`unlock_grants`,
   `reward_ledger` are never touched by rank code).
5. Supabase reads use the authenticated session client (anon key + user JWT),
   never the service-role key. Local development runs the same RPCs against
   PGlite inside `withUser()`.

## 2. Tiers

Thresholds live in `apps/web/lib/domain/rank-config.ts` (`RANK_TIERS`) and are
never repeated in the UI or in SQL.

| Tier | Season XP |
|---|---:|
| Iron | 0–299 |
| Bronze | 300–699 |
| Silver | 700–1199 |
| Gold | 1200–1799 |
| Platinum | 1800–2499 |
| Diamond | 2500–3299 |
| Master | 3300–4299 |
| Grandmaster | 4300+ |

Grandmaster is open-ended: `nextTier`, `nextTierXp`, `xpToNextTier` and
`tierSpanXp` are `null` and `percentToNextTier` is 100.

## 3. Seasons

- 30 **local calendar dates** of the season's own IANA zone, starting at local
  midnight. `endsAt` is exclusive.
- `rank_seasons.timezone_snapshot` stores the zone. Changing the profile timezone
  later does not change an existing season.
- Rollover happens inside the award engine: a new season starts the moment an
  event would land after `endsAt`, so seasons never leave a gap.
- Because later seasons may open in a different zone, the first local day after
  a timezone change can be a partial day; a season is 29–30 full local dates in
  that edge case. Documented, not hidden.
- Season XP resets on rollover; lifetime XP (`SUM(xp)` over every row) never does.
- Daily cap: 120 XP per user per local day, counted only on rows carrying the
  same `timezone_snapshot`.

## 4. XP sources

| Verified event | XP |
|---|---:|
| Plan task completed, `must_do` | 15 |
| Plan task completed, `should_do` | 10 |
| Plan task completed, `bonus` | 5 |
| Valid focus session with a linked task | `floor(creditedMinutes / 25) * 5` |
| Quest completed (source `quest`, reward from its template) | 20 / 40 / 70 / 120 by difficulty |
| Season boss defeated (source `boss`) | 150 |

Quest and boss rewards are paid by the **same** `fn_rank_award_xp` engine, so
they share the 120 XP/day allowance. A reward can therefore be paid partially,
or not at all, on a day that is already full; the row records what was actually
paid. See §10 and `docs/RANK_ECONOMY_AUDIT.md`.

The ledger is append-only. A negative row can only be written as an
`adjustment` by an audited server path (there is no client action for it), and a
domain whose total goes negative is displayed as 0 XP.

## 5. Domains

`knowledge`, `english`, `career`, `health`, `personal` — always five, always in
that order, in both the SQL aggregate and the UI.

Mapping when a task has no override:

| Task category | Domain |
|---|---|
| `study` | `knowledge` |
| `work` | `career` |
| `health` | `health` |
| `personal`, `finance`, `other` | `personal` |

`tasks.rank_domain` overrides it. The form (and Task Inspector) offers
`Automatic | Knowledge | English | Career | Health | Personal`; `Automatic`
stores `NULL`. Validation (`taskFormSchema`) accepts only those six values and
the database check constraint rejects anything else.

Editing a task preserves the override: inline rename, priority cycling,
duplicate and the reschedule actions all send the current value back.

## 6. Read API

`apps/web/lib/data/rank.ts` (`server-only`):

| Function | Returns |
|---|---|
| `getCurrentRankSeason()` | active `RankSeason` |
| `getRankOverview()` | season, `seasonXp`, `lifetimeXp`, `rank`, five `domains`, ten `recentEvents`, `updatedAt` |
| `getSeasonXp()` | current-season XP |
| `getLifetimeXp()` | XP across every season |
| `getRankDomainStats()` | the five domain stats |
| `getRankXpHistory(limit, cursor)` | one page, 1–50 rows, keyset cursor |

`rpc_get_rank_overview()` is the single overview query on both backends. The
cursor is `base64url("{created_at}|{id}")` with the timestamp's full precision,
and paging compares `(created_at, id)` — never OFFSET, so new events cannot shift
a page that is already open. A malformed cursor throws; the history page turns
that into an explicit error panel rather than restarting at page one.

Contract mapping (`rank-local.ts`) rejects malformed data instead of faking it:
`toRankInteger()` accepts only safe integers (`12`, `12.0`), and throws on `12.9`,
`-1.2`, `NaN`, `Infinity` or `"12.0"`.

## 7. UI (Phase 4)

| Route | Content |
|---|---|
| `/rank` | hero (tier, season XP, progress), season card, season vs lifetime XP, five domain cards, recent activity, ladder |
| `/rank/history` | 20 events per page, newest first, `?cursor=` for older events |

Components live in `apps/web/components/domain/rank/`. `rank-config.ts` owns
tier names/thresholds; `rank-visuals.tsx` owns tier colours and the shield
emblem; all copy follows `getV2Settings().language`.

States covered: a brand-new account (0 XP, Iron, no events), a domain with no
XP, Grandmaster, no recent events, empty history, end of history, malformed
cursor, missing season and a thrown read (route error boundary). No screen
displays invented XP.

Navigation: `Rank` is in the desktop sidebar and the mobile bar. The mobile bar
scrolls horizontally because seven destinations do not fit 320px without
truncating labels; the active destination is scrolled into view.

## 8. Verification

```bash
npm run shared:typecheck
npm run typecheck
npm run test          # apps/web: engine, data layer, task domain, challenges
npm run db:verify     # RLS/reward/focus/rank/challenge checks on PGlite
npm run web:build
```

`apps/web/tests/rank-engine.test.ts` covers tier boundaries, local-calendar
season progress, DST spring-forward/fall-back, start/end boundaries and zone
fallback. `apps/web/tests/rank-data.test.ts` covers decimals, numeric strings,
invalid payloads, negative adjustments, season vs lifetime separation, ties in
`(created_at, id)`, pagination and RLS isolation. `apps/web/tests/task-rank-domain.test.ts`
covers automatic mapping, the English override, every override, NULL
compatibility and invalid domains.

`apps/web/tests/rank-challenges.test.ts` adds 26 checks: assignment determinism
and replay, local-day and Monday-start periods, timezone-change stability, a new
period after the previous one ends, every metric, domain filtering, invalid and
cancelled sessions, duplicate source events, expiry, one-time completion, partial
and fully capped rewards, boss damage/dedupe/defeat/rollover, RLS, direct-write
rejection, anon denial and strict payload mapping.

Known limit: PGlite is a single connection, so concurrency (two sessions
awarding XP at once, or two real requests racing quest assignment) is not proven
here; the daily-cap logic, the assignment lock and the unique indexes are
verified logically and in `db:verify`. Nothing has been exercised on hosted
Supabase yet — that needs a real project and credentials.

## 9. Quests and bosses (Phase 5)

### Lifecycle

```
assignment (idempotent) → active → completed  (target reached, XP awarded once)
                              ↘ expired     (period ended or season rolled over)
```

- Every quest belongs to one of the five domains and one metric.
- `xpGranted` is what the database actually paid; `xpReward` is the template
  reward. They differ when the daily cap is partly or fully used.
- There is no claim action and no client-callable progress or XP endpoint.

### Periods and timezone snapshots

| Period | Window | Key |
|---|---|---|
| `daily` | one local calendar date | the local date, `YYYY-MM-DD` |
| `weekly` | Monday 00:00 → next Monday 00:00 (local) | the Monday's local date |

Both windows use the timezone snapshot taken at assignment time and are stored
as absolute `starts_at` / `expires_at` (exclusive). Changing the profile zone
does not rewrite an active assignment: the existing quests keep their own
boundaries and period key; only the next assignment uses the new zone. The first
local day after such a change can be a partial day — documented, not hidden.

### Assignment

- Templates live in `rank_quest_templates` (8 daily, 4 weekly). Three daily and
two weekly quests are assigned from that fixed catalog.
- Selection is deterministic: `hash(user_id, period_key, period)` picks a start
offset in the ordered catalog, then walks it. The same user always receives the
same set for the same period; two users get different sets.
- `unique (user_id, period, period_key, template_id)` plus a per-user/per-period
  advisory lock make assignment idempotent. A page refresh, a second device or a
  replayed RPC never creates a new batch.
- Templates are snapshotted onto the instance (title/description in EN and VI),
  so editing a template never rewrites history.

### Verified progress sources

| Metric | Verified event | Amount |
|---|---|---|
| `tasks_completed` | `daily_plan_tasks.completed_at` NULL → NOT NULL | 1 |
| `focus_minutes` | session → `completed`, `is_valid`, `credited_minutes > 0`, linked task | `credited_minutes` |
| `sessions` | same transition | 1 |
| `days` | any qualifying verified event | 1 per local date |

A contribution only counts when the effective domain matches the quest domain,
using the same `fn_rank_effective_domain` the XP trigger uses (task override,
else category mapping, else the linked task's domain). Cancelled sessions,
invalid sessions, unlinked sessions, expired quests and replayed events never
contribute. Deduplication is a `unique (quest_id, source_key)` row, where the key
is `task:<plan task id>`, `focus:<session id>` or `day:<local date>`.

### Boss

- One personal boss per user per **season** (`unique (user_id, season_id)`),
  never global and never shared.
- Metric is always `focus_minutes`; only verified credited minutes in the boss
  domain deal damage. The domain and the title are derived deterministically
  from `(user, season)`.
- Target: 600 minutes. Reward: 150 XP (subject to the cap).
- Defeat happens once, in the same transaction as the last contribution; the
  award uses source `boss` with the boss id, so replaying is a no-op.
- On season rollover the old boss becomes `expired` and a new boss starts at 0
  progress. Old progress never carries over.

### Read API

`getRankChallengeOverview()` → `rpc_get_rank_challenges()` returns the current
daily and weekly quests, the boss, the twelve most recent finished periods, and
`dailyXp` / `dailyCap`. It takes no arguments, is `authenticated`-only and never
writes XP by itself (it only materialises the caller's own assignments).

## 10. Not in Phase 5

Achievements and badges, titles and cosmetics, Reward Wallet integration,
global or PvP leaderboards, multiplayer bosses, AI-generated quests,
client-chosen rewards, client-side XP awarding, a new task manager and a new
focus timer. The XP economy limitation (3,600 XP maximum vs a 4,300 Grandmaster
threshold) is documented in `docs/RANK_ECONOMY_AUDIT.md` and is **not** changed
here.
