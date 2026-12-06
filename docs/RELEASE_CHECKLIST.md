# FocusGate Release & Operations Checklist

Scope: the LIFE RANK progression system (Phases 1–7) inside the wider FocusGate
release. Every item states how it is verified; items that need a real Supabase
project are marked **NOT RUN** rather than assumed.

Status legend:

- **LOCAL** — executed on this workstation (PGlite + local workspace + builds).
- **HOSTED** — requires a staging Supabase project / device; not executable here.
- **MANUAL** — a human must look at it (visual or account-level check).

## 0. What was actually executed for Phase 7 & Phase 8

| Command | Result |
|---|---|
| `npm run shared:typecheck` | PASS |
| `npm run typecheck` | PASS |
| `npm run test` | PASS (all suites, including `rank-integration.test.ts`, `rank-client-api.test.ts`, `rank-cross-platform.test.ts`) |
| `npm run db:verify` | PASS (0001–0029 applied; 0 failed) |
| `npm run web:build` | PASS |
| `npm run db:integration:supabase` | **NOT RUN** — no `SUPABASE_DB_URL` |
| Android `testPersonalDebugUnitTest` / `testManagedDebugUnitTest` / `assemblePersonalDebug` / `assembleManagedDebug` | PASS (JDK 17 + SDK 36; physical devices NOT RUN) |
| Windows Agent `dotnet test apps/windows-agent/FocusGate.Agent.slnx -c Release` | PASS (15/15 passed, including `RankClientTests`) |
| Rank screens (desktop 1440 px, mobile 320 px) | MANUAL — local dev server |

PGlite proves SQL correctness, RLS and idempotency on **one** connection. It does
not prove cross-connection concurrency, and it is not a Supabase environment.

## 1. Database migration

- [ ] Migrations `0001`–`0029` apply cleanly to a **new** database
      (fresh PGlite run — LOCAL: `npm run db:verify`).
- [ ] Migrations `0001`–`0029` apply cleanly **on top of** a database already at
      0007 (upgrade path). LOCAL: `apps/web/tests/local-migrations.test.ts`
      (Scenario E asserts `0008`–`0029` applied in order — including `0022`–`0029`
      — then a repeated run applies 0).
- [ ] No earlier migration was edited. `git diff --stat 0022..0026` must be empty
      for this phase; 0027 is the only new file.
- [ ] `20260101000025_rank_challenge_integrity.sql` did not rewrite history: it
      replaced a constraint and recreated functions only.
- [ ] `20260101000026_rank_achievements.sql` seeded 16 definitions, 16 unlocks
      and 16 mappings with `on conflict do nothing` (idempotent on re-run).
- [ ] `20260101000027_rank_release_integrity.sql` replaced
      `fn_rank_evaluate_achievements` and `fn_rank_cosmetics_guard`, added
      `fn_rank_net_xp`, and re-asserted privileges.
- [ ] Migration ordering is verified by `supabase migration list --linked`
      (HOSTED) before applying.
- [ ] Apply with the runbook ([SUPABASE_MIGRATION_RUNBOOK.md](./SUPABASE_MIGRATION_RUNBOOK.md)),
      never by pasting arbitrary SQL into the dashboard.

## 2. Database security

- [ ] RLS enabled on all 12 LIFE RANK tables (6 in 0022–0024, 6 in 0026).
      LOCAL: `db:verify`; HOSTED: `db:integration:supabase` step 1.
- [ ] Catalog tables are readable by `authenticated`; user-owned tables only show
      the caller's rows (`user_id = auth.uid()`).
- [ ] `INSERT/UPDATE/DELETE/TRUNCATE` revoked from `authenticated` and `anon` on
      every rank table.
- [ ] Every rank table has a guard trigger; `fn_rank_cosmetics_guard` returns
      `OLD` on `DELETE` (0027) so cascades work.
- [ ] `anon` cannot execute any rank RPC (`rpc_get_rank_overview`,
      `rpc_ensure_current_rank_season`, `rpc_get_rank_challenges`,
      `rpc_get_rank_achievements`, `rpc_equip_rank_unlock`).
- [ ] Internal functions are revoked from `authenticated`: `fn_rank_award_xp`,
      `fn_rank_net_xp`, `fn_rank_evaluate_achievements`, `fn_rank_ensure_season`,
      `fn_rank_ensure_quests`, `fn_rank_ensure_boss`, every trigger function.
- [ ] Every `SECURITY DEFINER` function sets `search_path = public, pg_temp` and
      derives identity from `auth.uid()`; none accepts a user id.
- [ ] No RPC accepts an XP amount, a progress amount, a damage amount or an
      "unlocked" flag.
- [ ] Two-account isolation (LOCAL: `rank-integration.test.ts`): A cannot read B's
      achievements, unlocks, quests, bosses or ledger; A cannot equip B's unlock.
- [ ] Reward Wallet untouched: achievement, quest and boss awards never write
      `unlock_grants` / `reward_ledger` (`db:verify`).
- [ ] Service-role key exists only server-side; never in the web bundle or a
      `NEXT_PUBLIC_*` variable.

## 3. XP economy

- [ ] Daily cap is 120 XP per user per local day, shared by task, focus, quest,
      boss and achievement awards (LOCAL: cap test in `rank-integration.test.ts`).
- [ ] Season is 30 local calendar days; `ends_at` is exclusive; rollover closes
      the old season at its own boundary and opens the next with no gap.
- [ ] Task XP: `must_do` 15, `should_do` 10, `bonus` 5, from the stored kind only.
- [ ] Focus XP: `floor(credited_minutes / 25) * 5`, valid + linked sessions only.
- [ ] Boss: 600 credited minutes, 150 XP reward (cap applies).
- [ ] Tiers are the Phase 6 ladder (Iron 0 … Grandmaster 3200+) and come only from
      `apps/web/lib/domain/rank-config.ts`; `rank_reached` targets are asserted
      against it by a test.
- [ ] Rank totals are **net** (`SUM(xp)`); achievement XP conditions use the same
      net rule (`fn_rank_net_xp`, 0027). A refund lowers both together.
- [ ] A refund never revokes an earned achievement or cosmetic.
- [ ] Season XP and lifetime XP are separate sums; a rollover zeroes the first
      and never the second.
- [ ] Negative adjustments cannot produce a negative domain display or a negative
      achievement snapshot (`progress` clamped to `[0, target]`).

## 4. Quest / Boss

- [ ] A brand-new account gets 3 daily + 2 weekly quests and one boss **from its
      first verified event**, with no `/rank` read (`rank-integration.test.ts`).
- [ ] Assignment is deterministic and idempotent: repeated reads, a second device
      and a replayed RPC never create a second batch.
- [ ] `unique (user_id, season_id, period, period_key, template_id)` is present;
      `season_id` is part of the key so a new season can reuse a period date.
- [ ] Every metric is driven only by verified events: `tasks_completed`,
      `focus_minutes`, `sessions`, `days` (local date, once).
- [ ] One source event moves a quest at most once (`unique (quest_id, source_key)`).
- [ ] Completion pays once, through `fn_rank_award_xp`; `xp_granted` records the
      actual (possibly 0 or partial) payout.
- [ ] Expiry closes the period; an ended window is not re-assigned, and old
      progress never carries into a new season.
- [ ] Boss: one per user per season, always `focus_minutes`, defeated once, old
      boss expired on rollover.
- [ ] No client endpoint can advance progress or claim a reward.

## 5. Achievement / Cosmetics

- [ ] 16 definitions, closed vocabularies (10 categories, 9 conditions, 2 scopes),
      one cosmetic each.
- [ ] Only unlocked rows are stored; locked achievements show no invented
      percentage.
- [ ] Lifetime achievements unlock once; season achievements unlock once per
      season with a distinct `scope_key`.
- [ ] Repeated RPC reads create no duplicate instance, no duplicate reward and no
      duplicate unlock.
- [ ] A capped day still unlocks the achievement and still grants the cosmetic
      (`xp_granted = 0`, `progress.xpGranted` surfaced in the UI).
- [ ] Net-XP regressions pass: 2,200 − 300 stays below Diamond; 2,400 − 200
      unlocks it; domain and lifetime sums are net.
- [ ] `rpc_equip_rank_unlock` enforces ownership and slot type; a title cannot go
      in the badge slot and vice versa.
- [ ] Equipping preserves the other slot; unequip clears one slot; a reload keeps
      the server state.
- [ ] Deleting an equipped unlock clears the cosmetics row (HOSTED-relevant
      cascade; LOCAL: `db:verify`).

## 6. Web UI

- [ ] `/rank`, `/rank/history`, `/rank/achievements` render with no console error
      and no TypeScript error (`npm run web:build`, MANUAL: local dev server).
- [ ] A failed read throws to `app/(app)/error.tsx` with retry; no screen shows
      0 XP or a fake percentage when the API fails.
- [ ] Locked vs unlocked achievements are visually distinct; the inventory
      reflects ownership; earned-vs-paid XP is shown honestly.
- [ ] Equip/unequip has pending, success and error states; the selection is
      re-read from the server after the action.
- [ ] Empty states exist for: no XP, no history page left, no cosmetics, no
      achievements in the active filter, malformed history cursor.
- [ ] EN and VI copy both fit at 320 px (no clipped titles, no horizontal
      overflow inside the Rank content).
- [ ] Desktop 1440 px, tablet ~768 px and mobile 320 px all readable.
- [ ] Equip buttons, filter chips and the `<details>` panel are keyboard reachable
      with visible focus; the badge glyph has an accessible name.
- [ ] The sidebar shows the equipped badge/title, and degrades to the plain
      identity when nothing is equipped or the identity read fails.

## 7. Android

- [x] `cd apps/android && ./gradlew.bat testPersonalDebugUnitTest testManagedDebugUnitTest`
      (LOCAL PASS with JDK 17; physical device tests NOT RUN).
- [x] `assemblePersonalDebug` / `assembleManagedDebug` produce installable APKs (LOCAL PASS).
- [ ] Device-side: start/complete/cancel a focus session and confirm the server
      (not the device) decides credited minutes and Rank XP.
- [ ] A revoked device cannot sync, start or complete a session.

## 8. Windows Agent

- [x] `dotnet test apps/windows-agent/FocusGate.Agent.slnx -c Release`
      (LOCAL PASS: 15/15 passed, 0 failed).
- [ ] `dotnet publish … -c Release -r win-x64 --self-contained false` builds.
- [ ] `--register` / `--status` work; DPAPI credentials and the JSONL log dir are
      created under `%LocalAppData%\FocusGate\Agent`.
- [ ] Offline queued usage is replayed with the same idempotency keys (no double
      rewards).
- [ ] The agent never sends an XP or progress amount; it only reports verified
      session/usage events.

## 9. Supabase staging

Do this before any production migration. Nothing in §2–§5 counts as verified on
hosted Supabase until it is done.

- [ ] Create/point at a **staging** project; never run this against production.
- [ ] Apply migrations `0001`–`0029` with the runbook.
- [ ] Run `database lint` / `supabase db advisors` and clear new security findings.
- [ ] `SUPABASE_DB_URL=… RANK_INTEGRATION_CONFIRM=yes npm run db:integration:supabase`
      → all five races PASS plus the RLS/privilege/trigger checks. The script
      refuses production-looking hosts and prints NOT RUN without both variables.
- [ ] Sign in two real accounts and repeat the isolation checks from §2 by hand
      (or with the app): each sees only its own rank state and cosmetics.
- [ ] Exercise a real task completion and a real focus session through the web app
      and confirm XP, quest progress, boss damage and achievements.
- [ ] Confirm the connection string and any key used for staging never appear in
      logs, commits, the web bundle or chat.

## 10. Deployment

- [ ] `npm run shared:typecheck && npm run typecheck && npm run test && npm run db:verify && npm run web:build`.
- [ ] Vercel environment variables set: `NEXT_PUBLIC_SUPABASE_URL`,
      `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_APP_URL`. No service-role key
      in any `NEXT_PUBLIC_*` variable.
- [ ] Preview deployment: `/login` renders; unauthenticated `/`, `/tasks`,
      `/planner`, `/focus`, `/rank`, `/rank/achievements`, `/wallet`,
      `/statistics`, `/devices` redirect to `/login`.
- [ ] `/api/devices/register`, `/api/agent/policy`, `/api/agent/usage` return 401
      without a valid session/Bearer token.
- [ ] Production deploy only after the staging checks above pass and the owner
      approves.
- [ ] Post-deploy smoke: open `/rank`, `/rank/history`, `/rank/achievements` as a
      real account, check the browser console and network responses, and confirm
      no 500 from the rank RPCs.
- [ ] The deployed database is at the **same** migration as the deployed code.
      Check with `supabase migration list --remote` (expect `20260101000001` –
      `20260101000029`) and, in the SQL editor:
      ```sql
      select to_regprocedure('public.rpc_get_rank_overview()'),
             to_regprocedure('public.rpc_get_rank_challenges()'),
             to_regprocedure('public.rpc_get_rank_achievements()'),
             to_regprocedure('public.rpc_get_rank_equipped_identity()'),
             to_regprocedure('public.rpc_get_rank_recent_achievements(integer)');
      ```
      A `null` result means the database is behind: server-rendered rank reads
      throw, the `(app)` boundary shows "This screen could not load." and the
      server log carries a `focusgate.rank.error` line with
      `schemaDrift.requiredMigration`. Apply the missing migration with
      `docs/SUPABASE_MIGRATION_RUNBOOK.md` — **never** `supabase db reset`.

## 11. Rollback

1. **Web:** roll back to the previous Vercel deployment. Rank reads are
   server-rendered, so a rollback is immediate and needs no data change.
2. **Database:** migrations are forward-only; never truncate user data and never
   edit `0001`–`0029` in place.
   - 0027 only *changes function bodies* (evaluator, cosmetics guard) and adds one
     helper. Rolling back means re-applying the 0026 definitions in a new
     forward migration, which restores the gross-XP filter and the broken DELETE
     guard — do that only to unblock, and record why.
   - No table, column, row or grant was removed by 0025/0026/0027, so a rollback
     does not need a data restore.
3. **Awards:** because every reward is an append-only ledger row, a faulty rule
   can be corrected with a negative `adjustment` (server-side, audited) instead of
   deleting rows. Achievements already unlocked are permanent by policy.
4. **Devices:** revoke a misbehaving agent from `/devices` (`rpc_revoke_device`)
   to stop sync and cancel open sessions immediately.
5. **Emergency stop:** unpublish/pause the web deployment; the database stays
   intact and no rank data is lost.
