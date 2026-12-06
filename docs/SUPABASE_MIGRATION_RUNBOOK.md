# FocusGate — Supabase Hosted Migration Runbook (`0001` → `0029`)

> [!CAUTION]
> **NEVER run `supabase db reset` on a production or staging Supabase database.** `db reset` drops and recreates the database, destroying all user data. Always use non-destructive forward migrations (`supabase migration list --remote`, `supabase migration repair --remote`, `supabase db push --remote`).

> [!WARNING]
> **Always pass `--remote` when operating on a hosted Supabase project.** In Supabase CLI v3+, database commands (`migration list`, `migration repair`, `db push`) default to your **local** database if `--remote` is omitted. Verify your CLI version first (`supabase --version`). *(Note: Legacy CLI v1/v2 builds used `--linked` instead of `--remote`; run `supabase migration list --help` and `supabase db push --help` to confirm the flag supported by your installed CLI.)*

---

## 1. Local PGlite vs. Hosted Supabase

- **Local development** uses embedded PGlite (`apps/web/lib/db/migrations.ts`), which tracks `migration:<filename>` and `pending_supersede:<filename>` in `auth.local_meta`.
- **Hosted Supabase** does **not** use `apps/web/lib/db/migrations.ts`. Hosted deployments execute ordered SQL files tracked in `supabase_migrations.schema_migrations`.
- Therefore, an existing hosted database at `0005` **must** explicitly bypass `0006`'s unguarded backfill using `supabase migration repair` before running `supabase db push --remote`.

---

## 2. Preflight: Verify Linked Project & Remote Migration History

1. Confirm your installed Supabase CLI version and supported flags:
   ```bash
   supabase --version
   supabase migration list --help
   supabase migration repair --help
   supabase db push --help
   ```

2. Confirm the intended hosted project reference before touching migration history:
   ```bash
   supabase projects list
   cat supabase/.temp/project-ref
   ```
   Verify that the linked project reference matches your target environment (e.g. staging vs. production).

3. Inspect the remote migration history:
   ```bash
   supabase migration list --remote
   ```
   Expected output shows two columns (`Local` vs. `Remote`). Confirm which state your remote database is in:

| State | Remote `schema_migrations` state | Procedure |
|---|---|---|
| **State A — Fresh** | No FocusGate migrations applied remotely | Section 3 (Fresh Installation) |
| **State B — At `0005`** | `20260101000005` applied remotely; `20260101000006`, `20260101000007`, `20260101000008` **not** applied | Section 4 (**Mandatory 12-Step Safe Bypass**) |
| **State C — At `0006`** | `20260101000006` already applied remotely; `20260101000007` and `20260101000008` pending | Section 5 (Normal Remote Push) |
| **State D — At `0007` / `0008`** | `20260101000007` applied remotely | Section 6 (Push `0008` if pending, or No-op) |

---

## 3. State A — Fresh Hosted Supabase Database

On a brand-new hosted project with no existing user data:

```bash
supabase db push --remote
```

Migrations `0001` through `0008` execute chronologically. Because `focus_sessions` is empty during initial setup, `0006` touches 0 rows, and `0007` + `0008` establish the final no-default `min_valid_minutes` constraints and `fn_validate_focus_session()` trigger.

---

## 4. State B — Existing Hosted Database at `0005` (12-Step Safe Procedure)

Follow these 12 steps in exact order:

1. **Confirm the intended hosted project reference:**
   ```bash
   supabase projects list
   cat supabase/.temp/project-ref
   ```
2. **Inspect remote migration history:**
   ```bash
   supabase migration list --remote
   ```
3. **Verify `0005` (`20260101000005`) is applied** in the `Remote` column.
4. **Verify `0006`, `0007`, and `0008` are NOT applied** in the `Remote` column.
5. **Verify the existing remote schema is actually in the `0005` state** (run in Supabase SQL Editor or `psql`):
   ```sql
   SELECT column_default, is_nullable
   FROM information_schema.columns
   WHERE table_schema = 'public'
     AND table_name = 'focus_sessions'
     AND column_name = 'min_valid_minutes';
   -- Expected at 0005: column_default = '1', is_nullable = 'NO'
   ```
6. **Back up the database before deployment** (create a manual backup/snapshot in the Supabase Dashboard or `pg_dump` before modifying migration history or schema).
7. **Mark `0006` as applied in remote migration history WITHOUT executing its SQL:**
   > **Important:** `supabase migration repair` updates **only** the `supabase_migrations.schema_migrations` tracking table; it does **not** execute `20260101000006_legacy_snapshot_and_insert_hardening.sql`.
   ```bash
   supabase migration repair --status applied 20260101000006 --remote
   ```
8. **Confirm `0006` is recorded as applied remotely:**
   ```bash
   supabase migration list --remote
   ```
   Expected: `20260101000006` appears in both `Local` and `Remote`.
9. **Confirm `0007` and `0008` remain pending remotely** (`Remote` column blank for `20260101000007` and `20260101000008`).
10. **Push `0007` and `0008` to the hosted database:**
    ```bash
    supabase db push --remote
    ```
    - `0007` drops `DEFAULT 1`, enforces `NOT NULL` + `CHECK`, and repairs only safe legacy rows (`user_settings.updated_at <= focus_sessions.started_at`).
    - `0008` idempotently synchronizes `public.fn_validate_focus_session()` so all trigger and constraint guarantees match a sequential `0001..0008` install.
11. **Run the post-migration SQL verification queries** (Section 7 below).
12. **Confirm the final migration history:**
    ```bash
    supabase migration list --remote
    ```
    Expected: `20260101000001` through `20260101000008` all show as applied in both `Local` and `Remote`.

---

## 5. State C — Existing Hosted Database at `0006`

If `20260101000006` was already applied remotely:

```bash
supabase migration list --remote
supabase db push --remote
```

- Applies `0007` and `0008`.
- **Irrecoverable Historical Limitation:** If `0006` already overwrote an active session's `min_valid_minutes` before `0007` was applied, the original threshold is not stored elsewhere in the database and cannot be reconstructed. The existing stored value is preserved without guessing.

---

## 6. State D — Existing Hosted Database at `0007` / `0008`

- Run `supabase migration list --remote`.
- If `20260101000008` is pending, run `supabase db push --remote` (`0008` is idempotent DDL + trigger sync with zero row mutations).
- If `20260101000008` is already applied, no action is needed.

---

## 7. Post-Migration SQL Verification Queries

```sql
-- 1. Confirm migration history includes 0006, 0007, and 0008
SELECT version, name
FROM supabase_migrations.schema_migrations
WHERE version >= '20260101000005'
ORDER BY version;

-- 2. Confirm `min_valid_minutes` has NO default, is NOT NULL, and has CHECK constraint
SELECT column_default, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'focus_sessions'
  AND column_name = 'min_valid_minutes';
-- Expected: column_default = NULL, is_nullable = 'NO'

SELECT conname, pg_get_constraintdef(oid)
FROM pg_constraint
WHERE conrelid = 'public.focus_sessions'::regclass
  AND conname = 'focus_sessions_min_valid_minutes_check';
-- Expected: CHECK ((min_valid_minutes >= 1) AND (min_valid_minutes <= 120))

-- 3. Confirm no focus session violates threshold bounds
SELECT count(*) AS invalid_threshold_rows
FROM public.focus_sessions
WHERE min_valid_minutes IS NULL OR min_valid_minutes NOT BETWEEN 1 AND 120;
-- Expected: 0
```

---

## 8. Recovery If `0006` Repair Succeeded But `db push --remote` Failed

If Step 7 (`supabase migration repair --status applied 20260101000006 --remote`) succeeded, and Step 10 (`supabase db push --remote`) failed before `0007`/`0008` completed:

1. **Do NOT revert `0006` to `reverted`** (that would allow `db push --remote` to run the unsafe `0006` SQL!).
2. Verify `supabase migration list --remote` still shows `20260101000006` applied and `20260101000007` / `20260101000008` pending.
3. Resolve the transient network/connection/lock issue, then re-run:
   ```bash
   supabase db push --remote
   ```
   Both `0007` and `0008` are wrapped in `BEGIN ... COMMIT` and are idempotent, so re-running `supabase db push --remote` is safe.

---

## 9. Migrations `0009`–`0029` (including the LIFE RANK series)

Sections 1–8 cover the `0005` → `0008` focus-session hardening. Everything after
that is a normal forward push — there is no conditional repair step:

```bash
supabase migration list --remote     # confirm which of 0009–0029 are pending
supabase db push --remote
supabase migration list --remote     # expect 20260101000001 – 20260101000029
```

### 9.1. Why this matters for `/rank`

The rank screens are **server-rendered**: `/rank`, `/rank/history` and
`/rank/achievements` call SECURITY DEFINER read RPCs during the request. If the
hosted database is behind the deployed code, the RPC is absent and every request
for those routes fails the same way — the localized `(app)` error boundary
("This screen could not load.") with a stable digest, while the rest of the shell
keeps working. That looks like an application bug but is a provisioning gap.

| Read RPC | Introduced by | Used by |
|---|---|---|
| `rpc_ensure_current_rank_season()` | `0022` | season bootstrap |
| `rpc_get_rank_overview()` | `0023` | `/rank` |
| `rpc_get_rank_challenges()` | `0024` | `/rank` |
| `rpc_get_rank_achievements()` | `0026` | `/rank`, `/rank/achievements` |
| `rpc_get_rank_equipped_identity()` | `0028` | app shell (masked if missing) |
| `rpc_get_rank_recent_achievements(integer)` | `0028` | native summary / `/api/agent/rank` |
| `rpc_get_rank_overview_readonly()` | `0029` | native summary / `/api/agent/rank` |
| `rpc_get_rank_challenges_readonly()` | `0029` | native summary / `/api/agent/rank` |

`/rank` needs `0022`–`0027` to render at all; the app shell degrades gracefully
without `0028`, but `/api/agent/rank` and the native clients need it.

### 9.2. Post-push verification (read-only)

Run in the Supabase SQL editor against the target project.

**a. Migration history is complete and ordered.** A project behind the deployed
code is the most common cause of a 500 on `/rank`.

```sql
select version, name
  from supabase_migrations.schema_migrations
 where version like '2026010100%'
 order by version;
-- Expect 29 rows: 20260101000001 … 20260101000029, with no gap.
```

**b. Every Rank RPC resolves.** A `null` means the deployed schema is behind.

```sql
select to_regprocedure('public.rpc_ensure_current_rank_season()')          as ensure_season,
       to_regprocedure('public.rpc_get_rank_overview()')                    as overview,
       to_regprocedure('public.rpc_get_rank_challenges()')                  as challenges,
       to_regprocedure('public.rpc_get_rank_achievements()')                as achievements,
       to_regprocedure('public.rpc_get_rank_equipped_identity()')           as equipped_identity,
       to_regprocedure('public.rpc_get_rank_recent_achievements(integer)')  as recent,
       to_regprocedure('public.rpc_get_rank_overview_readonly()')           as overview_readonly,
       to_regprocedure('public.rpc_get_rank_challenges_readonly()')         as challenges_readonly;
```

**c. Grants match the contract** — `authenticated` may execute the read RPCs,
`anon` may not:

```sql
select
  has_function_privilege('authenticated', 'public.rpc_get_rank_overview_readonly()', 'execute')   as auth_overview_ro,
  has_function_privilege('anon',          'public.rpc_get_rank_overview_readonly()', 'execute')   as anon_overview_ro,
  has_function_privilege('authenticated', 'public.rpc_get_rank_challenges_readonly()', 'execute') as auth_challenges_ro,
  has_function_privilege('anon',          'public.rpc_get_rank_challenges_readonly()', 'execute') as anon_challenges_ro;
-- Expected: true, false, true, false.
```

**d. 0029 is write-free.** Calling both read-only RPCs must create no season,
quest or boss. For an account with no Rank data, the counts before and after the
calls are identical:

```sql
-- signed in as a user with no Rank rows yet
select count(*) from public.rank_seasons where user_id = auth.uid();   -- before
select public.rpc_get_rank_overview_readonly();
select public.rpc_get_rank_challenges_readonly();
select (select count(*) from public.rank_seasons where user_id = auth.uid()) as seasons,
       (select count(*) from public.rank_quests   where user_id = auth.uid()) as quests,
       (select count(*) from public.rank_bosses   where user_id = auth.uid()) as bosses;
-- Expected afterwards: 0, 0, 0 — the read-only RPCs materialise nothing.
```

If the functions exist but PostgREST still reports `PGRST202`, its schema cache
is stale — reload it (Dashboard → Settings → API → *Reload schema*, or
`notify pgrst, 'reload schema';`) and retry. Do **not** run `supabase db reset`.

### 9.3. Diagnosing the failure without Vercel log access

The server logs one JSON line per failed rank loader, tagged
`focusgate.rank.error`. When the failure is schema drift the entry carries:

```json
{ "tag": "focusgate.rank.error", "route": "/rank", "step": "getRankOverview",
  "errorClass": "schema_missing", "errorCode": "PGRST202",
  "schemaDrift": { "requiredMigration": "20260101000023",
                   "remedy": "apply_migration",
                   "runbook": "docs/SUPABASE_MIGRATION_RUNBOOK.md" } }
```

`step` names the loader, `errorCode`/`errorDetails`/`errorHint` carry the
PostgREST code and messages (credentials, JWTs and emails redacted), and
`errorClass` says what kind of failure it is:

| `errorClass` | Meaning | `schemaDrift` | Remedy |
|---|---|---|---|
| `schema_missing` | A function, table or column is absent (`PGRST202`, `PGRST205`, `42883`, `42P01`, `42703`) | present; `requiredMigration` set only when one RPC is named | apply the migration |
| `schema_cache_stale` | PostgREST cannot read its schema cache (`PGRST002`) | present; no migration named | reload the schema cache |
| `permission_denied` | `42501` with a denied grant / RLS policy | `null` | fix the grant |
| `authentication` | No usable session (`not_authenticated`, expired JWT, 401) | `null` | sign in again |
| `timeout` | Statement or connection timeout (`57014`, `PGRST003`) | `null` | retry / investigate load |
| `unknown` | Anything else | `null` | application bug |

A bare `42501` is **not** drift: it can mean a revoked grant or no session, and
only `schema_missing`/`schema_cache_stale` carry a `schemaDrift` object. When a
message does not identify exactly one RPC, `requiredMigration` is `null` rather
than guessed. The digest printed by the error boundary is Next.js' hash of the
server message, so it identifies the failure but does not name it — use the
structured line.

### 9.4. Fresh hosted database

On a brand-new project with no data, `supabase db push --remote` applies
`0001`–`0029` in order; no repair step is needed because there are no legacy rows
for `0006` to rewrite. Afterwards, re-run §9.2 and the post-deploy smoke test in
`docs/RELEASE_CHECKLIST.md` §10.

### 9.5. Hosted staging verification (repeatable)

`npm run db:verify` runs the migrations under PGlite: one connection, no PostgREST
and no Supabase. It proves SQL correctness — it does not prove a hosted
deployment.

Prerequisites:

- a **staging** Supabase project (never production) with `0001`–`0029` applied
  through this runbook;
- `SUPABASE_DB_URL` for that project (session pooler or direct connection);
- a role allowed to read `supabase_migrations.schema_migrations`.

```bash
SUPABASE_DB_URL="postgresql://…" \
RANK_INTEGRATION_CONFIRM=yes \
RANK_REQUIRE_COMPLETE=yes \
  npm run db:integration:supabase
```

`RANK_REQUIRE_COMPLETE=yes` is **strict hosted-staging mode** and is the only
mode that counts as staging evidence. In strict mode the script exits non-zero
when the URL or confirmation is missing, the migration history cannot be read,
any check is skipped, fewer than five races ran, nothing was executed at all, or
the target looks like production. Without the flag it is a local convenience
run: `SKIP`/`NOT RUN` are printed and are never counted as `PASS`.

`scripts/verify-rank-concurrency.mjs` then:

1. refuses a production-looking host/database and the known production project
   ref in every mode (exit non-zero, never a silent skip), and prints only
   host/database (never the connection string);
2. checks migrations `0001`–`0029` are read from
   `supabase_migrations.schema_migrations`, present, unique and in order; a
   database without that table gives `SKIP` (which is a failure in strict mode);
3. checks every client Rank RPC from `0022`–`0029` resolves **by signature**
   (`to_regprocedure`), that all nine are executable by `authenticated` and
   refused to `anon`, and that the internal reward/evaluation engine is
   executable by neither;
4. compares the live catalogue with the reviewed inventory in
   `scripts/rank-schema-contract.mjs`: all 13 `rank_*` tables must exist with RLS
   enabled, and no unreviewed `rank_*` table may appear. It then checks that the
   12 guarded tables (all except `rank_quest_templates`, a catalog that is
   already unreadable and unwritable to the API roles) carry the
   `INSERT OR UPDATE OR DELETE` mask, and proves an authenticated `DELETE` on its
   own unlocks removes nothing;
5. calls both `0029` RPCs as an authenticated user with **no** Rank data and
   asserts an empty overview plus an empty challenge contract, that
   `rank_seasons` / `rank_quests` / `rank_bosses` / `rank_xp_ledger` are
   unchanged, and that the payload carries the fields Android/Windows validate;
6. repeats the before/after comparison for a populated account (season, 3 daily,
   2 weekly quests, one boss);
7. runs the five real cross-connection races (daily cap, idempotency key, quest
   assignment, quest contribution, achievement unlock) plus the RLS checks, and
   fails in strict mode if fewer than five ran;
8. proves cosmetics isolation with a fixture created through
   `rpc_equip_rank_unlock`: both test users own a `rank_profile_cosmetics` row
   (confirmed as owner), `authenticated` user A reads its own row and none of
   user B's, and the SELECT policy is checked to compare `user_id` with
   `auth.uid()`;
9. deletes every fixture it created, whatever the outcome, and then verifies all
   eleven fixture tables — including `rank_quest_contributions` and
   `rank_boss_contributions` — are empty for the test users. A cleanup error or a
   failed verification query fails the run; it is never swallowed.

Exit codes: `0` only when every check passed (local mode may also exit `0` after a
clean `NOT RUN`, which is explicitly **not** a PASS); `1` for a failed check, a
production target, a connection failure, or any strict-mode violation. `SKIP` and
`NOT RUN` are always printed as such and are never counted as `PASS`.

CI: `.github/workflows/staging-rank-integration.yml` is `workflow_dispatch`-only,
runs in a protected `staging` Environment, and fails before `npm ci` when
`SUPABASE_ENV` is not `staging`, when `SUPABASE_DB_URL` is empty, or when the URL
names the production project ref or a production-looking host. It then runs this
script with `RANK_REQUIRE_COMPLETE=yes` and additionally fails if the log contains
a `NOT RUN`/`SKIP` line. It never applies migrations and never deploys.

**A staging PASS is not a production PASS.** Production needs §9.2 repeated on the
production project plus the manual device checks in
`docs/RELEASE_CHECKLIST.md` §10.
