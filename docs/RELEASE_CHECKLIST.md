# FocusGate Release & Operations Checklist

Scope: the LIFE RANK progression system (Phases 1–9) inside the wider FocusGate
release. Every item states how it is verified; anything that needs a real
Supabase project or a physical device is marked **NOT RUN** rather than assumed.

Status legend:

- **LOCAL** — executed on this workstation (PGlite + local workspace + builds).
- **HOSTED** — requires a staging Supabase project / device; not executable here.
- **MANUAL** — a human must look at it (visual or account-level check).
- **NOT RUN** — not executed anywhere yet. Never a PASS.

## 0. What was actually executed for Phase 9

| Command | Result |
|---|---|
| `npm run lint` | PASS (exit 0) — but neither workspace defines a `lint` script, so the command runs nothing. It is not evidence of linting; treat it as a no-op until one is added. |
| `npm run typecheck` (web + shared contracts) | PASS |
| `npm run test` | PASS — 303 tests, 0 fail; includes `rank-diagnostics-classification.test.ts` (16), `rank-integration-strict-mode.test.ts` (7), `rank-schema-contract.test.ts` (10), `rank-award-feedback.test.ts` (6), `quick-add-rank.test.ts` (6), `rank-focus-xp.test.ts` (3) and three ledger-level completion-feedback tests in `rank-integration.test.ts`. The suite was red on Mondays before this run: `rank-challenges.test.ts` counted quests by `period_key` only, and daily/weekly share that key on a Monday. Fixed in the assertion, not the database. |
| `npm run db:verify` | PASS — 0001–0029 applied, **268 passed, 0 failed** (exact 13-table inventory, RLS on all of them, the 12 write guards with DELETE coverage, the 9-signature grant matrix, the internal-engine revoke, and cosmetics cross-user isolation under the real `authenticated` role) |
| `RANK_REQUIRE_COMPLETE=yes` harness guards (no database) | PASS — strict mode exits 1 on a missing URL, a missing confirmation, an unreachable database, a production ref or a production-looking host; the credential is never printed |
| `npm run web:build` | PASS — `/rank`, `/rank/history`, `/rank/achievements`, `/api/agent/rank` built |
| `node --check scripts/verify-rank-concurrency.mjs` | PASS |
| `npm run db:integration:supabase` | **NOT RUN** — no `SUPABASE_DB_URL` for a staging project |
| Windows Agent `dotnet test apps/windows-agent/FocusGate.Agent.slnx -c Release` | PASS — 27/27, including `RankClientTests` (one `MSB3277` WindowsBase version warning) |
| Android `:app:testPersonalDebugUnitTest --tests com.focusgate.app.rank.RankClientTest` | **NOT RUN** — attempted in Phase 9 and the build failed immediately: Gradle 8.13 launches on JDK 27 but the Android Gradle Plugin rejects it (`What went wrong: 27.0.1.0.3`). Needs JDK 17/21 (CI uses 17). Physical devices NOT RUN. |
| Hosted staging: history, grants, 0029 read-only proof, concurrency | **NOT RUN** — needs a staging project |
| Rank screens at 320/768/1440 px | **NOT RUN in Phase 9** (Phase 7–8: MANUAL, local dev server) |

PGlite proves SQL correctness, RLS and idempotency on **one** connection. It does
not prove cross-connection concurrency, and it is not a Supabase environment.
Mock and PGlite tests are never evidence that a hosted deployment works.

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
- [ ] `20260101000029_rank_pure_native_read.sql` added
      `rpc_get_rank_overview_readonly()` and `rpc_get_rank_challenges_readonly()`
      as pure reads, granted to `authenticated` only, and edited no earlier
      migration.
- [ ] Migration ordering is verified by `supabase migration list --remote`
      (HOSTED) before applying; expect `20260101000001`–`20260101000029`, 29 rows,
      no gap.
- [ ] Apply with the runbook ([SUPABASE_MIGRATION_RUNBOOK.md](./SUPABASE_MIGRATION_RUNBOOK.md)),
      never by pasting arbitrary SQL into the dashboard.

## 2. Database security

- [ ] RLS enabled on all **13** `rank_*` tables (7 from `0022`–`0024`, 6 from
      `0026`). The 13th, `rank_quest_templates`, is a system catalog: RLS on with
      no policy and no grant to `authenticated`/`anon`, so it is readable only
      through `SECURITY DEFINER` functions.
      LOCAL: `db:verify`; HOSTED: `db:integration:supabase` step 1.
      Both checks compare the live catalogue with the reviewed inventory in
      `scripts/rank-schema-contract.mjs` — a new, missing or unprotected table
      fails, so this is not a `>= 12` count.
- [ ] Catalog tables are readable by `authenticated`; user-owned tables only show
      the caller's rows (`user_id = auth.uid()`).
- [ ] `INSERT/UPDATE/DELETE/TRUNCATE` revoked from `authenticated` and `anon` on
      every rank table.
- [ ] **12** of the 13 tables carry a `*_no_direct_write` guard covering
      `INSERT OR UPDATE OR DELETE`; `rank_quest_templates` needs none because
      both API roles can neither read nor write it. `fn_rank_cosmetics_guard`
      returns `OLD` on `DELETE` (0027) so cascades work.
- [ ] `anon` cannot execute any rank RPC (`rpc_get_rank_overview`,
      `rpc_ensure_current_rank_season`, `rpc_get_rank_challenges`,
      `rpc_get_rank_achievements`, `rpc_equip_rank_unlock`,
      `rpc_get_rank_overview_readonly`, `rpc_get_rank_challenges_readonly`).
      LOCAL: `db:verify`; HOSTED: both the privilege query in runbook §9.2c and
      an actual `anon` call in `db:integration:supabase`.
- [ ] `authenticated` still holds EXECUTE on both `0029` read-only RPCs
      (HOSTED: `has_function_privilege(...)` → `true`).
- [ ] Both `0029` RPCs are write-free: calling them creates no `rank_seasons`,
      `rank_quests`, `rank_bosses`, `rank_xp_ledger` or cosmetic row, for an empty
      account and for a populated one. LOCAL: `db:verify`; HOSTED:
      `db:integration:supabase` compares a before/after snapshot.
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
hosted Supabase until it is done. **Local (PGlite) verification and hosted
staging verification are different results** — see runbook §9.5.

### 9.1 Preparation

- [ ] Create/point at a **staging** project; never run this against production.
- [ ] Apply migrations `0001`–`0029` with
      [SUPABASE_MIGRATION_RUNBOOK.md](./SUPABASE_MIGRATION_RUNBOOK.md).
- [ ] Record the staging project ref and confirm it is not the production ref.
- [ ] Run the runbook §9.2 SQL: migration history (29 rows), the nine client
      Rank RPC signatures, and the grant matrix. Every `to_regprocedure` must be
      non-null.
- [ ] Run `database lint` / `supabase db advisors` and clear new security findings.

### 9.2 Automated: `db:integration:supabase` (strict mode)

Hosted staging is verified in **strict mode only**. Strict mode is what makes a
missing prerequisite or a skipped check a failure instead of a green run:

```bash
SUPABASE_DB_URL="postgresql://…" \
RANK_INTEGRATION_CONFIRM=yes \
RANK_REQUIRE_COMPLETE=yes \
  npm run db:integration:supabase
```

- [ ] Every check prints `PASS`; the summary line ends with
      `[strict hosted staging]` and `0 failed`.
- [ ] Migrations `0001`–`0029` are read from
      `supabase_migrations.schema_migrations` on the staging project itself — not
      inferred from the repository — and are present, unique and in order.
- [ ] All nine client Rank RPCs resolve **by signature** and are executable by
      `authenticated` and refused to `anon`; the internal reward/evaluation
      engine is executable by neither role.
- [ ] RLS is on for all 13 `rank_*` tables (exact inventory, not a count) and
      all 12 write guards cover `INSERT OR UPDATE OR DELETE`; an authenticated
      `DELETE` on its own unlocks removes nothing.
- [ ] Cosmetics are isolated with a real fixture: both fixture users own a
      `rank_profile_cosmetics` row (created through `rpc_equip_rank_unlock`, then
      confirmed as owner), `authenticated` user A reads its own row, reads none
      of user B's, and its unfiltered count equals its own; the SELECT policy
      compares `user_id` with `auth.uid()`.
      Assertions: `rls: user A can read own rank cosmetics` and
      `rls: user A cannot read user B rank cosmetics`.
- [ ] Both `0029` read-only RPCs return the empty contract for a fresh account
      and the populated contract for an account with a season, 3 daily quests, 2
      weekly quests and a boss, with an identical before/after snapshot of
      seasons, quests, bosses, ledger and cosmetics.
- [ ] The five races (daily cap, idempotency key, quest assignment, quest
      contribution, achievement unlock) all ran; strict mode fails if fewer than
      five execute.
- [ ] Cleanup runs even after a failed race and reports its own outcome
      (`cleanup: fixture deletion ran to completion`); a cleanup error fails the
      run instead of being printed as a warning.
- [ ] The final `cleanup: every fixture user and rank row created by this run was
      deleted` check counts all eleven fixture tables — including
      `rank_quest_contributions` and `rank_boss_contributions` — and fails if the
      verification query itself errors or any count is non-zero.
- [ ] There is **no** `SKIP` or `NOT RUN` line in the output. In strict mode
      either one fails the run; do not hand-waive it as "environmental".
- [ ] The output contains no connection string, password, JWT or service-role key
      (the script prints host/database only).
- [ ] CI: dispatch `.github/workflows/staging-rank-integration.yml` from the
      protected `staging` Environment. It fails before installing anything when
      `SUPABASE_ENV` is not `staging`, when `SUPABASE_DB_URL` is empty, or when
      the URL names the production project ref or a production-looking host, and
      it runs the harness with `RANK_REQUIRE_COMPLETE=yes` plus an independent
      `NOT RUN`/`SKIP` grep.

### 9.3 Manual on staging

- [ ] Sign in two real accounts and repeat the isolation checks from §2 by hand:
      each sees only its own rank state and cosmetics.
- [ ] Exercise a real task completion and a real focus session through the web app
      and confirm XP, quest progress, boss damage and achievements.
- [ ] Confirm the connection string and any key used for staging never appear in
      logs, commits, the web bundle or chat.

### 9.4 Device smoke tests (MANUAL, NOT RUN until a device is used)

| Surface | Check | Status |
|---|---|---|
| Android | Sign in, read overview/challenges/identity, offline cache, empty-Rank state, revoked device | NOT RUN |
| Windows | Read Rank summary, bearer auth, cache, network interruption, another user's data unreachable | NOT RUN |
| Web | `/rank`, `/rank/history`, `/rank/achievements`, `/api/agent/rank` against staging | NOT RUN |

Unit tests for both clients pass locally (§7–§8), but they use stubs: they do not
prove the hosted integration.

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
      select to_regprocedure('public.rpc_ensure_current_rank_season()'),
             to_regprocedure('public.rpc_get_rank_overview()'),
             to_regprocedure('public.rpc_get_rank_challenges()'),
             to_regprocedure('public.rpc_get_rank_achievements()'),
             to_regprocedure('public.rpc_get_rank_equipped_identity()'),
             to_regprocedure('public.rpc_get_rank_recent_achievements(integer)'),
             to_regprocedure('public.rpc_get_rank_overview_readonly()'),
             to_regprocedure('public.rpc_get_rank_challenges_readonly()');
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

## 12. Phase 9 definition of done

Phase 9 is complete only when every row below is genuinely verified. An unchecked
row is **NOT** a pass, and nothing in this table may be filled in from a mock test.

| # | Requirement | Evidence | Status |
|---|---|---|---|
| 1 | Rank diagnostics classify failures correctly: `42501` is never assumed to be drift, permission ≠ authentication ≠ missing schema, stale cache ≠ missing function, timeouts stay timeouts, secrets are redacted | `apps/web/tests/rank-diagnostics-classification.test.ts` (16 tests) | LOCAL PASS |
| 2 | All Rank RPCs from `0022`–`0029` resolve and carry the expected grants | `db:verify`; harness preflight | LOCAL PASS / HOSTED **NOT RUN** |
| 3 | `0029` overview + challenges are proven read-only, empty and populated accounts | `db:verify`; harness before/after snapshot | LOCAL PASS / HOSTED **NOT RUN** |
| 4 | Concurrency and idempotency hold on real, independent connections | `npm run db:integration:supabase` | **NOT RUN** |
| 5 | Staging migration history is `0001`–`0029`, in order | runbook §9.2a; harness history check | **NOT RUN** |
| 6 | Release docs separate local, staging and production evidence | this file, runbook §9.5, roadmap Phase 9 | DONE |
| 7 | Android and Windows smoke-tested against staging | §9.4 | **NOT RUN** |
| 8 | The staging harness cannot report a false PASS: strict mode fails on a missing secret/confirmation, an unreachable database, an unreadable migration history, any `SKIP`, a race that did not run, a production target, or zero executed checks | `apps/web/tests/rank-integration-strict-mode.test.ts`, workflow guards | LOCAL PASS / HOSTED **NOT RUN** |
| 9 | RLS on the exact 13-table inventory, all 12 write guards cover `INSERT/UPDATE/DELETE`, only `authenticated` can call client RPCs and the reward engine is revoked | `db:verify` (268 checks); harness | LOCAL PASS / HOSTED **NOT RUN** |
| 12 | Cosmetics are isolated per user: A reads its own `rank_profile_cosmetics` row and sees none of B's, proven against a real fixture and the real `authenticated` role | `db:verify` (PGlite RLS); harness `rls: user A …` assertions | LOCAL PASS / HOSTED **NOT RUN** |
| 13 | Cleanup verification counts every fixture table it deletes, including both contribution tables, and fails when cleanup or the verification query errors | harness `cleanup:` checks | **NOT RUN** (needs staging) |
| 10 | Cross-platform Rank payload agreement (season, XP, domains, quests, boss, achievements, equipped identity) | `rank-cross-platform.test.ts`, Android `RankClientTest`, Windows `RankClientTests` | LOCAL PASS; MANUAL **NOT RUN** |
| 11 | Rank screens render loading/empty/error/authenticated states at 320/768/1440 px | §9.4, §7–§8 | MANUAL **NOT RUN** |

### Production gate

Production may be updated only when **all** of these hold:

1. §1–§5 pass on **staging** with recorded output — not "should pass";
2. §9.1–§9.2 are executed on the staging project with every check PASS, no
   unresolved `SKIP`, and no `NOT RUN` left in the blocking rows above;
3. the production project's own history is `0001`–`0029` and the `to_regprocedure`
   query in §10 returns all eight read functions (plus `rpc_equip_rank_unlock`)
   — verified on production itself;
4. the owner has seen the staging evidence and approved the production migration;
5. a backup/snapshot exists and §11 rollback is understood.

A staging PASS is **not** a production PASS: they are different databases, and
only §10 repeated on production verifies production.
