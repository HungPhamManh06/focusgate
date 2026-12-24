# FocusGate – Web Application (`apps/web`)

Next.js 15 (App Router) + React 19 + TypeScript + Tailwind CSS v4.

## 1. Architecture & Data Layer

- **Server-First Data Access (`apps/web/lib/data/*`):** All reads run in Server Components via `withUser()` (`apps/web/lib/db/index.ts`), which executes queries inside a transaction with `role = authenticated` and `request.jwt.claim.sub` bound to the active user so RLS policies and `SECURITY DEFINER` RPCs behave identically to Supabase PostgREST.
- **Local PGlite Persistence:** In local development, `.data/postgres` runs embedded PostgreSQL (PGlite) initialized from every migration in `supabase/migrations/`, applied in lexical order (currently `0001` through `0048`, including LIFE RANK tables, XP triggers, quests/boss, achievements/cosmetics, Phase 7 integrity fixes, Phase 8 consolidated native read RPCs, and the Discover Suite migrations `0047`/`0048`). `applyLocalMigrations()` (`apps/web/lib/db/migrations.ts`) tracks applied migrations (`migration:<filename>`), durable supersession intent (`pending_supersede:<filename>`), and completed supersession (`"superseded_by_0007"`) in `auth.local_meta`:
  - **Applied (`"1"`):** Migration SQL executed on this workspace.
  - **Pending Supersession (`pending_supersede:0006`):** Written before running `0007` on a `0005` workspace so an interruption or failed `0007` never causes `0006` to be misclassified as `"1"` or prematurely marked `"superseded_by_0007"`.
  - **Superseded (`"superseded_by_0007"`):** Recorded only after `0007` completes successfully; `0008` ensures identical trigger/constraint parity.
  - **Hosted Supabase:** Hosted deployments do **not** use `applyLocalMigrations()`; operators must follow [docs/SUPABASE_MIGRATION_RUNBOOK.md](file:///c:/Users/hungv/Downloads/focusgate/docs/SUPABASE_MIGRATION_RUNBOOK.md) using `--remote` flags.
- **Server Actions (`apps/web/lib/actions/*`):** Mutations validate inputs with Zod (`apps/web/lib/validation.ts`), call PostgreSQL RPCs, and revalidate affected routes.

## 2. Focus Mode Reliability & Invariants (`/focus`)

### 2.1. Session-Level Validity Snapshot (`min_valid_minutes`)
- When a user starts a focus session (`FocusStarter` → `startFocusAction` → `rpc_start_focus_session`), the backend snapshots `user_settings.min_valid_focus_minutes` into `focus_sessions.min_valid_minutes`.
- Because focus credit is capped at `2 × planned_minutes`, any configuration where `planned_minutes * 2 < min_valid_minutes` is impossible to validate. Both `FocusStarter` and `rpc_start_focus_session` enforce:
  $$\text{planned\_minutes} \ge \lceil \text{min\_valid\_minutes} / 2 \rceil$$
- Presets in `FocusStarter` whose 2× cap falls below `minValidMinutes` are disabled with an inline explanation, and Custom session duration enforces a minimum of `max(5, ceil(minValidMinutes / 2))`.
- `FocusTimer` evaluates progress strictly against `session.minValidMinutes` so changing user settings mid-session never shifts the active session's validity threshold.

### 2.2. Action-Intent Preserving Submission State Machine (Complete vs. Cancel)
- `FocusTimer` (`apps/web/app/(app)/focus/focus-timer.tsx`) and `apps/web/lib/domain/focus-timer-state.ts` maintain distinct states for completing vs. cancelling a session:
  - `idle`
  - `completing` (`"Verifying session…"`)
  - `cancelling` (`"Cancelling session…"`)
  - `complete_error` (`"Retry end & log session"` → retries `completeFocusAction(session.id)`)
  - `cancel_error` (`"Retry cancel session"` → retries `cancelFocusAction(session.id)`)
  - `verified` (authoritative backend completion result)
- If `cancelFocusAction` fails due to a network error, the Cancel confirmation dialog remains open with the error message and a **`Retry cancel session`** button. Retrying a failed cancellation can never invoke `completeFocusAction` or award focus credit.

## 3. Verification Commands

```bash
npm run db:verify                 # Runs every migration + 389 PGlite security/integrity checks
npm run test                      # Runs Node.js unit test suites in apps/web/tests/*.test.ts (481 tests)
npm run verify:all                # lint + typecheck + test + db:verify
npm run typecheck                 # Runs tsc --noEmit across all workspaces
npm run web:build                 # Builds production Next.js bundle
```

## 4. LIFE RANK read layer (Phase 3)

`apps/web/lib/data/rank.ts` is the only entry point for rank reads. It is
`server-only`, read-only and never accepts a user id: Supabase reads use the
session client (anon key + user JWT, never service-role) and call
`rpc_get_rank_overview` / `rpc_ensure_current_rank_season`; local development
calls the same RPCs through `withUser()`.

| Function | Returns |
|---|---|
| `getCurrentRankSeason()` | `RankSeason` of the active window |
| `getRankOverview()` | season, `seasonXp`, `lifetimeXp`, `rank`, five `domains`, ten `recentEvents`, `updatedAt` |
| `getSeasonXp()` | current-season XP (the ladder input) |
| `getLifetimeXp()` | XP across every season |
| `getRankDomainStats()` | the five domain stats of the current season |
| `getRankXpHistory(limit, cursor)` | one history page, `1..50` rows, keyset cursor |

Rank is derived from `seasonXp` with the shared engine (`getRankProgress`,
`getSeasonProgress`, `buildRankDomainStats`); the data layer contains no rank
maths of its own. A query error throws - it never returns a fabricated 0.

### 4.1. Season progress counts local dates

A season is 30 **local calendar dates**, not 30 × 24 hours. `getSeasonProgress()`
reads the IANA zone the window was created in (`RankSeason.timezone`, persisted
as `rank_seasons.timezone_snapshot`) and derives `totalDays`, `elapsedDays` and
`remainingDays` from local date indices. A window across a DST transition is 719
or 721 wall hours and still reports `totalDays: 30`; the millisecond arithmetic
that used to undercount by one day on the last spring-forward date is gone.

- `endsAt` stays exclusive: the local midnight that closes the season is not an
  extra active day. On the last local date `remainingDays` is still 1.
- `percentElapsed` keeps tracking elapsed wall time, so it stays monotonic and
  reaches 100 only at the exclusive end.
- An unknown zone falls back to UTC instead of throwing. Rank thresholds and XP
  are not involved.

`toRankInteger()` (payload → contract) now accepts only safe integers: `12` and
`12.0` pass, `12.9`, `-1.2`, `NaN`, `Infinity` and the numeric string `"12.0"`
throw. A fractional payload is rejected rather than truncated to a
plausible-looking balance.

## 5. LIFE RANK dashboard (`/rank`, Phase 4)

`apps/web/app/(app)/rank/page.tsx` is a server component that calls
`getRankOverview()` once and passes the snapshot down. The browser never fetches
rank XP, and no action in the app can award it.

| Component (`components/domain/rank/`) | Renders |
|---|---|
| `rank-hero-card.tsx` | current tier, emblem, season XP, tier XP, grade progress, XP to the next rank |
| `rank-season-card.tsx` | season number/label, start/end in the season zone, timezone, days elapsed/remaining |
| `rank-xp-split-card.tsx` | season XP vs lifetime XP, plus the last XP timestamp |
| `rank-domain-grid.tsx` | all five domains: XP, domain tier, share, event count, progress |
| `rank-activity-feed.tsx` | the ten newest events (`RankEventRow` is reused by the history page) |
| `rank-ladder.tsx` | the eight tiers read from `rank-config.ts` |
| `rank-visuals.tsx` / `rank-labels.ts` | tier colours + emblem, localized labels |
| `rank-tier-progress.tsx` | shared bar + "N XP → next tier" caption |

Rules the UI follows:

- Tier names and thresholds come from `rank-config.ts`. No XP number is repeated
  in a component, so retuning the ladder needs no UI change.
- All five domains always render (the SQL aggregate returns five rows). A domain
  with 0 XP shows an explicit empty progress state, never borrowed numbers.
- Grandmaster (`isMaxTier`) has no next tier: 100% bar, "peak tier" copy.
- Season XP and lifetime XP are displayed separately and labelled; only season
  XP drives the rank.
- A failed read throws to `app/(app)/error.tsx`; a missing season renders an
  empty season card. No screen shows an invented 0 XP.
- Copy follows `getV2Settings().language` (`en` / `vi`); season dates are
  formatted in the season timezone with `Intl`.

## 6. XP history (`/rank/history`)

A server component calling `getRankXpHistory(20, cursor)`. The cursor is the
opaque `?cursor=` value returned by the previous page; paging stays keyset on
`(created_at DESC, id DESC)`, so events sharing a timestamp cannot repeat or
skip. At most 50 rows per page, never OFFSET, never the whole ledger.

A malformed cursor renders an explicit "this page link is not valid" panel with
a link to the newest page — it is never silently replaced with page one. An
empty first page shows the empty state; when `nextCursor` is null the footer
says the history has ended.

## 6.1. Challenge sections (`/rank`, Phase 5)

`/rank` also calls `getRankChallengeOverview()` (`lib/data/rank-challenges.ts`,
`server-only`) in the same `Promise.all` as the overview. A failed read throws;
the page never renders an invented "no quests" state.

| Component (`components/domain/rank/`) | Renders |
|---|---|
| `rank-quest-board.tsx` | daily quests (3) and weekly quests (2), plus today's XP usage against the cap |
| `rank-quest-card.tsx` | title, domain, difficulty, progress/target with a bar, configured reward, actual granted XP, remaining time, completed/expired state |
| `rank-boss-card.tsx` | boss name, domain, health ring, remaining HP, contribution, reward, defeated/expired state |
| `rank-challenge-history.tsx` | up to twelve finished periods with the XP actually granted |
| `rank-challenge-empty-state.tsx` | genuine empty states for a section |
| `rank-challenge-format.ts` | remaining-time wording, percent, reward description |

Rules the UI follows:

- **No claim button.** Completion is automatic and verified by the database; the
  cards are display-only server-rendered components.
- **Actual, not promised, XP.** A completed quest shows `xpGranted`. When the
  daily cap paid less, the card says `+10 / 40 XP (daily cap)`; when it paid
  nothing it says `Daily XP cap reached`. An active quest shows its configured
  reward as a goal, never as earned XP.
- Progress bars use the server's `progress / target`; nothing is estimated
  client-side. The daily header bar shows `dailyXp / dailyCap` for the day.
- Titles and descriptions come from the snapshot with `titleVi` /
  `descriptionVi`, chosen by `getV2Settings().language`, so both languages are
  covered without duplicating translations in components.
- Layout: one column on mobile, two to three columns from `sm`/`xl`; the boss
  card stacks its ring above the numbers below `sm`.
- Values are validated in `rank-challenges-local.ts` before rendering: an
  unknown metric/domain/status, a non-integer target, a negative XP value, a
  broken timestamp or a completed row without `completedAt` throws.

## 6.2. Achievement page (`/rank/achievements`, Phase 6)

`apps/web/app/(app)/rank/achievements/page.tsx` is a server component calling
`getRankAchievementOverview()` (`lib/data/rank-achievements.ts`, `server-only`).
It renders the catalog, the caller's inventory and the equipped state in one
read; the browser never computes progress or unlocks anything.

| Component (`components/domain/rank/`) | Renders |
|---|---|
| `rank-achievement-grid.tsx` | unlocked and locked cards, grouped and counted |
| `rank-achievement-card.tsx` | one definition: category, scope, requirement, state, granted XP, cosmetic |
| `rank-achievement-detail.tsx` | the expanded detail panel for one achievement |
| `rank-achievement-summary.tsx` | the compact counter block reused on `/rank` |
| `rank-unlock-inventory.tsx` | the caller's badges and titles, with equip/unequip forms |
| `rank-cosmetic-picker.tsx` | the equip/unequip controls for one slot |
| `rank-equipped-identity.tsx` | the equipped badge/title badge shared with the sidebar |
| `rank-achievement-format.ts` | localized condition text, category/rarity labels, percentages |

Rules the UI follows:

- **Locked means locked.** A locked achievement shows its requirement text and
  `Locked`; `progress` is `null` on the server and the UI never renders a
  percentage it does not have.
- **Actual XP.** An unlocked achievement shows `xpGranted`, so a capped award
  reads `+0 / 40 XP (daily cap)` instead of claiming the full reward.
- **Equip is a preference only.** The forms post to `equipRankUnlockAction`
  (`lib/actions/rank.ts`), which validates the slot, calls
  `rpc_equip_rank_unlock`, revalidates `/rank` and `/rank/achievements`, and
  returns a message instead of throwing. Equipping never awards XP and never
  creates an unlock; an unlock the caller does not own is refused by the RPC.
- **Equip states are explicit.** While a slot is saving, its `fieldset` is
  `aria-busy` and all buttons are disabled with a “Saving…” indicator; the
  message region is `role="status"` on success and `role="alert"` +
  `aria-live="assertive"` on failure, so a refusal is announced instead of
  looking applied. The selected chip always comes from the server's `equipped`
  value, never from local state. An empty slot shows a line explaining that no
  cosmetic is owned yet rather than a lone disabled “None” button.
- Titles and descriptions use `titleVi` / `descriptionVi` from the catalog
  snapshot, chosen by `getV2Settings().language`.
- Layout: single column below `sm`, two columns at `md`, three at `xl`; the
  inventory and picker stack under the grid on narrow screens.
- Values are validated in `rank-achievements-local.ts` before rendering: an
  unknown category/scope/condition type/rarity, a missing target, a negative XP
  value or an unlocked row without `unlockedAt` throws rather than rendering a
  half-broken card.

`/rank` shows `rank-achievement-summary.tsx` (unlocked / total plus the equipped
cosmetics) from the same overview read, in the existing `Promise.all`.

## 6.3. Equipped identity & cross-platform read endpoint (Phase 8)

`app/(app)/layout.tsx` reads `getRankEquippedIdentity()` alongside the profile
and passes `equippedTitle` / `equippedBadge` to `components/shell/sidebar.tsx`,
which renders them under the user's name. Migration `0028` consolidates that
read into `rpc_get_rank_equipped_identity()`, reducing the Supabase/PostgREST
branch from three sequential table queries to a single read-only RPC call with
no evaluator invocation. A user with nothing equipped sees the plain identity,
and a failed read degrades cleanly.

Native Android and Windows clients read the compact `contractVersion: 1`
projection via `GET /api/agent/rank` (pure write-free DB reads via migration
`0029`, Bearer requires active `deviceId`, cookie allows optional `deviceId`),
keeping Web + PostgreSQL as the single source of truth.

## 7. Task → Rank domain selector

`tasks.rank_domain` is an optional override. The task form (`task-form-dialog`)
and the Task Inspector expose `Automatic | Knowledge | English | Career |
Health | Personal`; `Automatic` submits `rankDomain=auto`, which the server maps
to `NULL`, so the category mapping decides. This is how a `study` task can feed
**English** XP.

On the task form the selector is always visible (it is no longer hidden inside
"More details"), and a live badge reads **"Counts toward: …"** / **"Sẽ cộng
vào: …"** for the effective domain. The preview uses
`lib/domain/rank-task-domain.ts`, and `tests/task-rank-domain.test.ts` asserts it
equals `fn_rank_domain_from_category` / `fn_rank_effective_domain` in the real
migrations, so the badge can never promise a domain the trigger would not use.
The Task Inspector renders the same preview from the same module.

Quick-add routes tags through `lib/domain/quick-add-rank.ts`: `#english` /
`#tienganh` (or `#study` / `#hoc`) pick the domain before the task is saved,
and no tag keeps the old default (Work → Career). After a completion the toast
reports the LIFE RANK XP the database actually paid, says `0 XP` when the daily
cap is full, and offers **Add to today** when the task was outside today's plan
(which awards nothing).

- `taskFormSchema` accepts only `auto` + the five canonical domains; anything
  else is rejected before it reaches the database (which also has a check
  constraint).
- The override is a plain column write: no XP amount is sent, and no award
  trigger changed. Already-awarded ledger rows keep their original domain.
- Inline rename, priority cycling, duplication and the reschedule actions all
  send the current value back, so editing another field never clears an
  override. Tasks created before Phase 4 keep `rank_domain = NULL`.
- The Task Inspector's **Kind** select offers exactly the canonical values
  `must_do | should_do | bonus`. (It previously offered an invalid `optional`
  value, which could corrupt a Bonus task's kind on save; Phase 5 fixed it and
  `tests/task-rank-domain.test.ts` covers the round-trip.)

## 8. Discover Suite (`/discover`, `/discover/replay`, `/discover/letters`, `/discover/jar`)

Three private reflection features live under `/discover`; see
[docs/DISCOVER_SUITE.md](DISCOVER_SUITE.md) for the full contract. Summary:

- `/discover` is a hub with live counts (ready/sealed/opened letters, note and
  pinned counts), a sync-pending banner when a migration is missing, and no
  dashboard card dependency.
- `Thước phim 7 ngày` (`/discover/replay`) aggregates 7 or 30 local calendar days
  from completed valid `credited_minutes`, completed tasks, guard days, and
  read-only coin/XP ledger rows. Empty slides are omitted; `ReplayDeck` is a
  focusable story deck (`ArrowLeft`/`ArrowRight`/`Home`/`End`, scene tabs, live
  region) and exports a 1080×1350 PNG containing aggregate verified numbers
  only (no task titles, email, or note/letter content).
- `Lá thư tương lai` (`/discover/letters`) calls capsule RPCs. List payloads
  never contain `body`; `rpc_open_time_capsule` re-checks date/focus readiness
  server-side before returning a body. The client shows progress for
  focus-gated letters, supports presets, and deletes any letter via
  `ConfirmDialog`.
- `Hũ Chiến Thắng` (`/discover/jar`) adds/pins/draws/deletes notes through RPCs.
  Draws never immediately repeat when more than one note exists; the jar shake
  and note reveal respect `prefers-reduced-motion`.
- Domain modules: `lib/domain/focus-replay.ts`, `lib/domain/time-capsule.ts`,
  `lib/domain/victory-jar.ts`. Dual data layers: `lib/data/focus-replay.ts`,
  `lib/data/time-capsules.ts`, `lib/data/victory-jar.ts`. Server actions:
  `lib/actions/discover.ts`. Missing-schema errors are normalized by
  `lib/data/discover-errors.ts`, so `/discover/letters` and `/discover/jar`
  render `DiscoverSyncPending` until migrations `0047`/`0048` are deployed.
- Entry points besides the hub: sidebar and mobile dock (Discover slot), mobile
  More sheet, command palette routes/quick actions, `G` then `X` shortcut,
  sticky header titles, Statistics "View Replay" button, and Chill Lounge "Open
  Victory Jar" button.
- Copy is bilingual via `getV2Settings().language`; empty, loading
  (`app/(app)/discover/loading.tsx`), error and sync-pending states are explicit.
  No coins, XP, grants, public profiles or leaderboards are added.

## 9. UI shell, themes and accessibility

See [docs/DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) for the full token/component
contract. Implementation notes for this web app:

- **Theme catalog** (`apps/web/lib/theme-presets.ts`) exposes 8 presets: 3
  curated core themes (Crimson, Espresso, Nordic) and 5 experimental glass/OLED
  themes (Obsidian, Matcha, Wellness, Velvet, Smarthome). `ThemeToggle`, sidebar
  quick dots and the mobile More sheet all read/apply through
  `getThemePreset` / `applyThemePreset`, which sync `focusgate-preset`,
  `focusgate-theme`, `.dark`, `data-preset` and the `focusgate:preset-change`
  event.
- **Navigation** (`components/shell/nav-items.ts`): grouped desktop sidebar
  (Workspace / Rewards & stats / Discover + System); mobile bottom dock with
  four primary destinations (Today, Tasks, Focus, Discover) plus **More**, which
  opens a `DialogShell` bottom sheet containing Planner, Wallet, Rank, Chill
  Lounge, Statistics, Devices, Settings and the theme picker. The mobile top bar
  is reduced to logo, quick command trigger and avatar/rank link.
- **Compact (Zen) view**: `ZenViewToggle` (Dashboard header, `Shift+Z`) hides
  `[data-zen-hide="true"]` sections via `:root[data-zen-mode="true"]` CSS.
  Secondary dashboard widgets (Guard/Accountability, GameLoopHub, Rank pulse,
  GateBuddy sanctuary, Day Pulse tabs and the activity/coach row) are marked;
  the primary mission, wallet/next move and dashboard actions remain.
- **Overlays**: `components/ui/dialog-shell.tsx` provides portal rendering,
  `role="dialog"`/`aria-modal`, focus trap + restore, Escape/backdrop dismiss and
  scroll lock. Onboarding tour, evening wrap-up, session debrief, loot crate,
  task inspector, activity bell, AI assistant and brain-dump drawers use it or
  its `useDialogA11y` hook.
- **Readability & touch**: metadata type floor is 11 px (`label-xs` 12 px);
  mobile inputs are 16 px to prevent iOS zoom; coarse pointers get ≥ 44 px hit
  targets, reduced backdrop blur and `touch-action: manipulation`;
  `prefers-reduced-transparency` removes blur; safe-area insets are respected.
- **Emoji cleanup**: UI chrome uses Lucide icons with `aria-hidden` (or
  `aria-label` when icon-only); domain copy no longer prefixes status symbols as
  decoration. User-entered reward emoji remains data.
- `apps/web/tests/ui-design-system.test.ts` guards preset contrast (≥ 4.5:1 for
  every preset and custom accent), label floor and mobile nav composition.
- `apps/web/app/manifest.ts` PWA colors match the default canvas/accent
  (`#f4efee` / `#b91c1c`).

## 10. Local verification notes

- `npm run db:verify` applies all 48 migrations to PGlite, including 0024
  (quests, contributions, bosses), 0025 (season-aware assignment), 0026
  (achievements, cosmetics, evaluator and their RPCs), 0027 (net XP,
  DELETE-safe cosmetics guard), 0028 (`rpc_get_rank_equipped_identity`,
  `rpc_get_rank_recent_achievements`), 0047 (time capsules) and 0048 (victory
  jar) and checks their RLS.
- `apps/web/tests/discover-suite.test.ts` covers replay windows/aggregation and
  slide selection, capsule validation/date/progress helpers, jar
  validation/order/draw rules, and Discover command-palette routes.
- `apps/web/tests/rank-client-api.test.ts` and `apps/web/tests/rank-cross-platform.test.ts`
  cover `parseRankClientSummary`, `/api/agent/rank` auth/device guards,
  cross-platform parity across task completion + cosmetic equip, device
  revocation isolation, and compact payload measurement (`2,974` bytes, `29.78 ms`
  PGlite read).
- `apps/web/tests/rank-achievements.test.ts` covers the catalog shape, the nine
  condition types, lifetime vs season scope, the cap interaction, unlock
  ownership, equip validation, RLS and the `rank_reached` threshold snapshot.
- `apps/web/tests/rank-challenges.test.ts` exercises assignment, metrics,
  expiry, cap behaviour and the boss lifecycle against real SQL.
- `apps/web/tests/rank-integration.test.ts` drives the whole journeys (new user,
  focus session, quest/boss, achievements/cosmetics, cap, tier mapping, RLS) and
  asserts that each rank read is exactly one SQL statement, so `/rank` stays at
  three read RPCs plus the shell's identity read.
- PGlite is a single connection, so real multi-connection concurrency is not
  proven by these suites; the unique indexes and advisory locks are inspected
  instead. `npm run db:integration:supabase`
  (`scripts/verify-rank-concurrency.mjs`) is the only check that can prove it: it
  opens independent connections, runs the five races and reports **NOT RUN**
  unless `SUPABASE_DB_URL` and `RANK_INTEGRATION_CONFIRM=yes` are set.
- Supabase hosted behaviour has **not** been verified; only PGlite and the local
  workspace ran here. Phase 6/7 UI was exercised in the local dev server (desktop
  1440 px and 320 px), not against a hosted project.
