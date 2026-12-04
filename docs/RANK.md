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
npm run test          # apps/web: engine, data layer, task domain
npm run db:verify     # 197 RLS/reward/focus/rank checks on PGlite
npm run web:build
```

`apps/web/tests/rank-engine.test.ts` covers tier boundaries, local-calendar
season progress, DST spring-forward/fall-back, start/end boundaries and zone
fallback. `apps/web/tests/rank-data.test.ts` covers decimals, numeric strings,
invalid payloads, negative adjustments, season vs lifetime separation, ties in
`(created_at, id)`, pagination and RLS isolation. `apps/web/tests/task-rank-domain.test.ts`
covers automatic mapping, the English override, every override, NULL
compatibility and invalid domains.

Known limit: PGlite is a single connection, so concurrency (two sessions
awarding XP at once) is not proven here; the daily-cap logic and the advisory
lock are verified logically and in `db:verify`. Nothing has been exercised on
hosted Supabase yet — that needs a real project and credentials.

## 9. Not in Phase 4

Quests, weekly bosses, achievements, unlock rewards, multi-user leaderboards,
seasonal reward distribution, any client XP award endpoint, XP formula changes
and Reward Wallet changes.
