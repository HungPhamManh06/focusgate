#!/usr/bin/env node
/**
 * FocusGate LIFE RANK — real multi-connection concurrency verification.
 *
 * PGlite has one connection, so it cannot prove that two requests racing each
 * other still produce one award, one assignment or one achievement. This script
 * opens independent PostgreSQL connections against a **staging/test** database
 * and exercises exactly those races.
 *
 * Usage:
 *   SUPABASE_DB_URL="postgresql://…" RANK_INTEGRATION_CONFIRM=yes \
 *     npm run db:integration:supabase
 *
 * Safety:
 *   * does nothing (and reports NOT RUN, never PASS) unless SUPABASE_DB_URL is
 *     set AND RANK_INTEGRATION_CONFIRM=yes is explicit;
 *   * refuses a host/database name that looks like production, and refuses the
 *     known production Supabase project ref outright;
 *   * never prints the connection string or any credential — only host/db name;
 *   * creates its own throwaway users (`rank-integration+…@focusgate.invalid`),
 *     and deletes every row it created in dependency order before exiting;
 *   * runs in strict hosted-staging mode when RANK_REQUIRE_COMPLETE=yes — the
 *     mode the staging workflow uses — where a missing prerequisite, an
 *     unreadable migration history, a skipped check or a race that never ran
 *     fails the process instead of being reported as a pass;
 *   * exits non-zero when a check fails, when the target looks like production,
 *     or when strict mode could not verify something.
 *
 * What it asserts:
 *   1. migration history (`supabase_migrations.schema_migrations`) is 0001–0029;
 *   2. every Rank RPC from 0022–0029 resolves, with the right EXECUTE grants;
 *   3. the deployed tables match the reviewed inventory in
 *      `rank-schema-contract.mjs` (13 tables, RLS on all of them), and the 12
 *      guarded tables each carry INSERT+UPDATE+DELETE;
 *   4. migrations 0029's read-only RPCs create and change no rows, including for
 *      a user with no season, quests or boss;
 *   5. the concurrency races (cap, idempotency key, quest assignment, quest
 *      contribution, achievement unlock) hold across real connections;
 *   6. user A cannot read user B's cosmetics (from a real fixture), and every
 *      fixture this run created is deleted and verified gone.
 *
 * What it does not do: it never touches an end-user account, never deploys and
 * never runs a migration. Apply migrations 0001–0029 first (Supabase CLI or the
 * runbook).
 */
import pg from "pg";

import {
  RANK_GUARDED_TABLES,
  RANK_TABLES,
  rankExecuteGrantProblems,
  rankGuardProblems,
  rankInventoryProblems,
} from "./rank-schema-contract.mjs";

const { Client } = pg;

const CONFIRM = process.env.RANK_INTEGRATION_CONFIRM === "yes";
/**
 * Strict hosted-staging mode. The staging workflow sets this so that nothing can
 * be reported as a pass unless it actually ran: no silent `NOT RUN`, no tolerated
 * `SKIP`, no half-executed race suite.
 */
const STRICT = process.env.RANK_REQUIRE_COMPLETE === "yes";
const RAW_URL = process.env.SUPABASE_DB_URL ?? process.env.RANK_INTEGRATION_DB_URL ?? "";

const RUN_ID = Date.now().toString(36);
const USER_A = "e4000000-0000-4000-8000-0000000a0001";
const USER_B = "e4000000-0000-4000-8000-0000000a0002";
const USER_C = "e4000000-0000-4000-8000-0000000a0003";
const TEST_USERS = [USER_A, USER_B, USER_C];

/** Projects this script must never touch, even if the name looks fine. */
const PRODUCTION_PROJECT_REFS = ["dyfdeceiszmxozdqugon"];

const EXPECTED_MIGRATIONS = Array.from(
  { length: 29 },
  (_, index) => `2026010100${String(index + 1).padStart(4, "0")}`,
);

let passes = 0;
let failures = 0;
let skips = 0;
let strictViolations = 0;
let racesExecuted = 0;

function check(name, ok, detail = "") {
  if (ok) passes += 1;
  else failures += 1;
  const suffix = detail ? ` — ${String(detail).split("\n")[0]}` : "";
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${suffix}`);
}

function notRun(reason) {
  console.log("NOT RUN  rank concurrency verification");
  console.log(`         ${reason}`);
  console.log("         Nothing was verified against a real database; this is not a PASS.");
  if (STRICT) {
    console.log("FAIL  strict hosted staging mode requires an executed verification run");
    process.exit(1);
  }
  process.exit(0);
}

/**
 * A refusal is an error in every mode. It must never leave a zero exit code,
 * otherwise a refused production target would look like a clean run.
 */
function refuse(reason) {
  failures += 1;
  console.log(`FAIL  refusing to run — ${reason}`);
  console.log("         Nothing was verified against a real database; this is not a PASS.");
  process.exit(1);
}

/**
 * A check that does not apply to this database (for example, migration history
 * on a plain PostgreSQL instance). Printed, never counted as PASS. In strict
 * hosted-staging mode a skipped required check fails the run at the end.
 */
function skip(name, detail = "") {
  skips += 1;
  const suffix = detail ? ` — ${String(detail).split("\n")[0]}` : "";
  console.log(`SKIP  ${name}${suffix}`);
  if (STRICT) {
    strictViolations += 1;
    console.log(
      "      strict hosted staging mode: a skipped check is unverified, so this run cannot pass",
    );
  }
}

if (!RAW_URL) {
  notRun("SUPABASE_DB_URL is not set. Point it at a staging/test database to run this check.");
}

if (!CONFIRM) {
  notRun(
    "RANK_INTEGRATION_CONFIRM=yes is required. This script writes and deletes test rows.",
  );
}

let target;
try {
  target = new URL(RAW_URL);
} catch {
  notRun("SUPABASE_DB_URL is not a valid PostgreSQL URL (it is never logged).");
}

const database = target.pathname.replace(/^\//, "") || "postgres";
const host = target.hostname;

if (/(^|[.-])(prod|production)([.-]|$)/i.test(host) || /prod/i.test(database)) {
  refuse(
    `target ${host}/${database}: the host or database name looks like production`,
  );
}

// The ref may appear in the host, the user or the database name depending on how
// the connection string was written, so scan the whole value — never print it.
if (PRODUCTION_PROJECT_REFS.some((ref) => RAW_URL.includes(ref))) {
  refuse(`target ${host}/${database}: it is the production Supabase project, not staging`);
}

const ssl =
  host === "localhost" || host === "127.0.0.1" ? false : { rejectUnauthorized: false };

console.log("FocusGate LIFE RANK concurrency verification (real PostgreSQL)");
console.log(
  `mode: ${STRICT ? "strict hosted staging (RANK_REQUIRE_COMPLETE=yes)" : "local (skips allowed, never a PASS)"}`,
);
console.log(`target: ${host}/${database} (credentials are never printed)`);
console.log("");

async function connect() {
  const client = new Client({ connectionString: RAW_URL, ssl });
  await client.connect();
  return client;
}

/** Runs `fn` with `auth.uid()` bound to `userId` (same claim PostgREST sets). */
async function asUser(client, userId, fn) {
  await client.query("begin");
  try {
    await client.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
    await client.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: userId, role: "authenticated" }),
    ]);
    const result = await fn();
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  }
}

/**
 * Runs `fn` on a **real** authenticated session: JWT claims *and*
 * `set local role authenticated`, which is what makes row level security apply.
 * `asUser()` above stays the database-owner helper for internal functions whose
 * EXECUTE privilege is revoked from `authenticated`.
 */
async function asAuthenticated(client, userId, fn) {
  await client.query("begin");
  try {
    await client.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
    await client.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: userId, role: "authenticated" }),
    ]);
    await client.query("set local role authenticated");
    const result = await fn();
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  }
}

/** Runs `fn` as `anon`, to prove the rank RPCs are not callable signed-out. */
async function asAnon(client, fn) {
  await client.query("begin");
  try {
    await client.query("set local role anon");
    const result = await fn();
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  }
}

async function seedXp(client, userId, seasonId, xp, domain = "personal") {
  // Yesterday, so the fixture never consumes today's 120 XP allowance.
  await client.query("select set_config('focusgate.rank', 'on', false)");
  try {
    await client.query(
      `insert into public.rank_xp_ledger
         (user_id, season_id, domain, xp, source, idempotency_key,
          earned_on, timezone_snapshot, metadata)
       values ($1, $2, $3, $4, 'adjustment', $5,
               (now() at time zone 'UTC')::date - 1, 'UTC', '{}'::jsonb)`,
      [userId, seasonId, domain, xp, `concurrency-seed-${RUN_ID}-${userId.slice(-4)}-${xp}`],
    );
  } finally {
    await client.query("select set_config('focusgate.rank', '', false)");
  }
}

/**
 * Deletes every row this run created and reports whether that worked. A cleanup
 * failure must fail the run: leaving fixtures behind in a shared staging
 * database is a real problem, not a warning to print and forget.
 */
async function cleanup(client) {
  try {
    await client.query("begin");
    await client.query("select set_config('focusgate.rank', 'on', true)");
    for (const table of [
      "public.rank_boss_contributions",
      "public.rank_quest_contributions",
      "public.rank_bosses",
      "public.rank_quests",
      "public.rank_profile_cosmetics",
      "public.rank_user_unlocks",
      "public.rank_user_achievements",
      "public.rank_xp_ledger",
      "public.rank_seasons",
    ]) {
      await client.query(`delete from ${table} where user_id = any($1::uuid[])`, [TEST_USERS]);
    }
    await client.query("delete from public.profiles where id = any($1::uuid[])", [TEST_USERS]);
    await client.query("delete from auth.users where id = any($1::uuid[])", [TEST_USERS]);
    await client.query("commit");
    return { ok: true };
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    return { ok: false, message: String(error?.message ?? error).split("\n")[0] };
  }
}

/**
 * Every table migration 0029's read-only RPCs must leave untouched: seasons,
 * daily/weekly quests, the season boss and the XP ledger, plus the cosmetic
 * inventory (which the overview joins indirectly). Compared before and after.
 */
async function snapshotRankState(client, userId) {
  const res = await client.query(
    `select
       (select count(*)::int from public.rank_seasons where user_id = $1) as seasons,
       (select count(*)::int from public.rank_quests where user_id = $1) as quests,
       (select count(*)::int from public.rank_bosses where user_id = $1) as bosses,
       (select count(*)::int from public.rank_xp_ledger where user_id = $1) as ledger,
       (select count(*)::int from public.rank_profile_cosmetics where user_id = $1) as cosmetics,
       (select coalesce(sum(xp), 0)::int from public.rank_xp_ledger where user_id = $1) as xp`,
    [userId],
  );
  return res.rows[0];
}

async function readOverviewReadOnly(client, userId) {
  return asAuthenticated(client, userId, async () => {
    const res = await client.query("select public.rpc_get_rank_overview_readonly() as res");
    return res.rows[0].res;
  });
}

async function readChallengesReadOnly(client, userId) {
  return asAuthenticated(client, userId, async () => {
    const res = await client.query("select public.rpc_get_rank_challenges_readonly() as res");
    return res.rows[0].res;
  });
}

// ---------------------------------------------------------------------------
// 1. Schema, RLS and permissions actually deployed
// ---------------------------------------------------------------------------

const setup = await connect().catch((error) => {
  console.log(
    `FAIL  could not connect to ${host}/${database}: ${String(error?.message ?? error).split("\n")[0]}`,
  );
  console.log("      (nothing was verified; check the staging URL and network access)");
  process.exit(1);
});
let exitCode = 0;

try {
  const preflightCleanup = await cleanup(setup);
  if (!preflightCleanup.ok) {
    console.log(`         pre-run cleanup warning: ${preflightCleanup.message}`);
  }

  const schema = await setup.query(
    `select
       to_regprocedure('public.fn_rank_net_xp(uuid,uuid,text)') is not null as net_xp,
       to_regprocedure('public.rpc_equip_rank_unlock(uuid,text)') is not null as equip,
       to_regprocedure('public.rpc_ensure_current_rank_season()') is not null as ensure_season,
       to_regprocedure('public.rpc_get_rank_overview()') is not null as overview,
       to_regprocedure('public.rpc_get_rank_challenges()') is not null as challenges,
       to_regprocedure('public.rpc_get_rank_achievements()') is not null as achievements,
       to_regprocedure('public.rpc_get_rank_equipped_identity()') is not null as identity,
       to_regprocedure('public.rpc_get_rank_recent_achievements(integer)') is not null as recent,
       to_regprocedure('public.rpc_get_rank_overview_readonly()') is not null as overview_readonly,
       to_regprocedure('public.rpc_get_rank_challenges_readonly()') is not null as challenges_readonly`,
  );
  const flags = schema.rows[0];
  check(
    "migration: every Rank RPC from 0022–0029 resolves (season, overview, challenges, achievements, identity, native reads)",
    flags.net_xp &&
      flags.equip &&
      flags.ensure_season &&
      flags.overview &&
      flags.challenges &&
      flags.achievements &&
      flags.identity &&
      flags.recent &&
      flags.overview_readonly &&
      flags.challenges_readonly,
    JSON.stringify(flags),
  );
  check(
    "migration: 0029 read-only overview and challenges RPCs exist as functions",
    flags.overview_readonly === true && flags.challenges_readonly === true,
    `overview_readonly=${flags.overview_readonly} challenges_readonly=${flags.challenges_readonly}`,
  );

  // Discovered, not hard-coded: every `rank_*` table that exists must have RLS,
  // so a future Rank table cannot be added without protection and still pass.
  const rls = await setup.query(
    `select c.relname, c.relrowsecurity
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relkind = 'r'
        and c.relname like 'rank\\_%'
      order by c.relname`,
  );
  // Compared with the reviewed inventory rather than a count: a new `rank_*`
  // table, a missing one or disabled RLS all fail, and the detail names the
  // drift so the fix is obvious. See scripts/rank-schema-contract.mjs.
  const inventoryProblems = rankInventoryProblems(rls.rows);
  check(
    `security: all ${RANK_TABLES.length} LIFE RANK tables exist with row level security enabled`,
    inventoryProblems.length === 0,
    inventoryProblems.join("; ") ||
      `${rls.rows.length} tables: ${rls.rows.map((row) => row.relname).join(", ")}`,
  );

  const privileges = await setup.query(
    `select
       has_function_privilege('authenticated', 'public.rpc_get_rank_achievements()', 'execute') as auth_read,
       has_function_privilege('anon', 'public.rpc_get_rank_achievements()', 'execute') as anon_read,
       has_function_privilege('authenticated', 'public.fn_rank_evaluate_achievements(uuid)', 'execute') as auth_eval,
       has_function_privilege('authenticated', 'public.fn_rank_award_xp(uuid,text,integer,text,uuid,text,jsonb)', 'execute') as auth_award,
       has_function_privilege('authenticated', 'public.rpc_equip_rank_unlock(uuid,text)', 'execute') as auth_equip,
       has_function_privilege('authenticated', 'public.rpc_get_rank_overview_readonly()', 'execute') as auth_overview_ro,
       has_function_privilege('anon', 'public.rpc_get_rank_overview_readonly()', 'execute') as anon_overview_ro,
       has_function_privilege('authenticated', 'public.rpc_get_rank_challenges_readonly()', 'execute') as auth_challenges_ro,
       has_function_privilege('anon', 'public.rpc_get_rank_challenges_readonly()', 'execute') as anon_challenges_ro`,
  );
  const priv = privileges.rows[0];
  check(
    "security: only authenticated can read/equip; anon and the internal engine are revoked",
    priv.auth_read &&
      priv.auth_equip &&
      !priv.anon_read &&
      !priv.auth_eval &&
      !priv.auth_award,
    JSON.stringify(priv),
  );
  check(
    "security: 0029 read-only RPCs are executable by authenticated and revoked from anon",
    priv.auth_overview_ro === true &&
      priv.auth_challenges_ro === true &&
      priv.anon_overview_ro === false &&
      priv.anon_challenges_ro === false,
    JSON.stringify({
      auth_overview_ro: priv.auth_overview_ro,
      auth_challenges_ro: priv.auth_challenges_ro,
      anon_overview_ro: priv.anon_overview_ro,
      anon_challenges_ro: priv.anon_challenges_ro,
    }),
  );

  // The full client-facing matrix, signature by signature, so an overload or a
  // stray `grant ... to anon` cannot hide behind one representative function.
  const clientRpcSignatures = [
    "public.rpc_ensure_current_rank_season()",
    "public.rpc_get_rank_overview()",
    "public.rpc_get_rank_challenges()",
    "public.rpc_get_rank_achievements()",
    "public.rpc_get_rank_equipped_identity()",
    "public.rpc_get_rank_recent_achievements(integer)",
    "public.rpc_equip_rank_unlock(uuid,text)",
    "public.rpc_get_rank_overview_readonly()",
    "public.rpc_get_rank_challenges_readonly()",
  ];
  const clientGrantRows = [];
  for (const signature of clientRpcSignatures) {
    const grants = await setup.query(
      `select
         has_function_privilege('authenticated'::name, $1::text, 'execute'::text) as authenticated,
         has_function_privilege('anon'::name, $1::text, 'execute'::text) as anon`,
      [signature],
    );
    clientGrantRows.push({ signature, ...grants.rows[0] });
  }
  const clientGrantProblems = rankExecuteGrantProblems(clientGrantRows, {
    apiRoleAllowed: true,
  });
  check(
    "security: every client-facing Rank RPC is executable by authenticated and refused to anon",
    clientGrantProblems.length === 0,
    clientGrantProblems.join("; ") || `${clientRpcSignatures.length} signatures`,
  );

  // The reward/evaluation engine must not be callable through the API roles: XP
  // is awarded by triggers and SECURITY DEFINER helpers only.
  const internalSignatures = [
    "public.fn_rank_net_xp(uuid,uuid,text)",
    "public.fn_rank_award_xp(uuid,text,integer,text,uuid,text,jsonb)",
    "public.fn_rank_ensure_season(uuid)",
    "public.fn_rank_ensure_quests(uuid,uuid,text)",
    "public.fn_rank_ensure_boss(uuid,uuid)",
    "public.fn_rank_quest_contribute(uuid,uuid,text,integer)",
    "public.fn_rank_boss_contribute(uuid,uuid,text,integer)",
    "public.fn_rank_evaluate_achievements(uuid)",
    "public.fn_rank_achievement_checkpoint()",
    "public.fn_rank_process_task_completion(uuid,text,uuid,timestamptz)",
    "public.fn_rank_process_focus_completion(uuid,text,uuid,integer,timestamptz)",
  ];
  const internalGrantRows = [];
  for (const signature of internalSignatures) {
    const present = await setup.query("select to_regprocedure($1::text) is not null as present", [
      signature,
    ]);
    if (present.rows[0].present !== true) {
      internalGrantRows.push({ signature, present: false, authenticated: false, anon: false });
      continue;
    }
    const grants = await setup.query(
      `select
         has_function_privilege('authenticated'::name, $1::text, 'execute'::text) as authenticated,
         has_function_privilege('anon'::name, $1::text, 'execute'::text) as anon`,
      [signature],
    );
    internalGrantRows.push({ signature, ...grants.rows[0] });
  }
  const internalProblems = rankExecuteGrantProblems(internalGrantRows, {
    apiRoleAllowed: false,
  });
  check(
    "security: the internal reward/evaluation engine is not executable by authenticated or anon",
    internalProblems.length === 0,
    internalProblems.join("; ") || `${internalSignatures.length} internal functions`,
  );

  // Every guarded table must carry its guard for all three write verbs. A guard
  // that only covers INSERT/UPDATE is the exact 0027 bug this list prevents.
  // tgtype bits: 4 = INSERT, 8 = DELETE, 16 = UPDATE. The bits are stable across
  // PostgreSQL versions, unlike parsing pg_get_triggerdef output. The query is
  // scoped to every rank table (not only the guarded ones), so a guard that
  // appears on the system catalog is reported as drift instead of passing.
  const guardRows = await setup.query(
    `select c.relname, (t.tgtype & 28) as write_mask
       from pg_trigger t
       join pg_class c on c.oid = t.tgrelid
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and not t.tgisinternal
        and c.relname = any($1::text[])
        and position('no_direct_write' in t.tgname) > 0`,
    [RANK_TABLES],
  );
  const guardProblems = rankGuardProblems(guardRows.rows);
  check(
    `security: the ${RANK_GUARDED_TABLES.length} guarded Rank tables block INSERT, UPDATE and DELETE`,
    guardProblems.length === 0,
    guardProblems.join("; ") || `${guardRows.rows.length} guards`,
  );

  // -------------------------------------------------------------------------
  // 1b. Hosted migration history (Supabase's own tracking table)
  // -------------------------------------------------------------------------
  try {
    const tracked = await setup.query(
      "select to_regclass('supabase_migrations.schema_migrations') is not null as present",
    );
    if (!tracked.rows[0]?.present) {
      skip(
        "history: this database has no supabase_migrations.schema_migrations table, so migration order is unverified",
      );
    } else {
      const applied = await setup.query(
        `select version
           from supabase_migrations.schema_migrations
          where version like '2026010100%'
          order by version`,
      );
      const versions = applied.rows.map((row) => String(row.version));
      const missing = EXPECTED_MIGRATIONS.filter((version) => !versions.includes(version));
      check(
        "history: migrations 0001–0029 are recorded in order",
        missing.length === 0 &&
          versions.length === EXPECTED_MIGRATIONS.length &&
          versions.every((version, index) => version === EXPECTED_MIGRATIONS[index]),
        missing.length ? `missing: ${missing.join(", ")}` : `${versions.length} applied`,
      );
    }
  } catch (error) {
    skip(
      "history: supabase_migrations.schema_migrations could not be read",
      String(error?.message ?? error),
    );
  }

  // -------------------------------------------------------------------------
  // 2. Fixtures
  // -------------------------------------------------------------------------

  for (const [userId, suffix] of [
    [USER_A, "a"],
    [USER_B, "b"],
    [USER_C, "c"],
  ]) {
    await setup.query(
      `insert into auth.users
         (id, aud, role, email, encrypted_password, email_confirmed_at, raw_user_meta_data)
       values ($1, 'authenticated', 'authenticated', $2, '', now(),
               '{"display_name":"Concurrency"}'::jsonb)`,
      [userId, `rank-integration+${suffix}-${RUN_ID}@focusgate.invalid`],
    );
    await setup.query("update public.profiles set timezone = 'UTC' where id = $1", [userId]);
  }

  const seasonA = await asUser(setup, USER_A, async () => {
    const res = await setup.query("select public.rpc_ensure_current_rank_season() as res");
    return res.rows[0].res.seasonId;
  });
  const seasonB = await asUser(setup, USER_B, async () => {
    const res = await setup.query("select public.rpc_ensure_current_rank_season() as res");
    return res.rows[0].res.seasonId;
  });

  const connA = await connect();
  const connB = await connect();

  try {
    // -----------------------------------------------------------------------
    // 2b. Migration 0029 — the native read RPCs are write-free
    // -----------------------------------------------------------------------
    // A brand-new account has no season, quest, boss or ledger row. Both reads
    // must answer with a complete, empty contract instead of an error.
    const emptyBefore = await snapshotRankState(setup, USER_C);
    const emptyOverview = await readOverviewReadOnly(connA, USER_C);
    const emptyChallenges = await readChallengesReadOnly(connA, USER_C);
    const emptyAfter = await snapshotRankState(setup, USER_C);

    check(
      "0029: a user with no season reads an empty overview, not an error or invented XP",
      emptyOverview?.season === null &&
        emptyOverview?.seasonXp === 0 &&
        emptyOverview?.lifetimeXp === 0 &&
        Array.isArray(emptyOverview?.domains) &&
        emptyOverview.domains.length === 5 &&
        emptyOverview.domains.every((domain) => domain.xp === 0 && domain.eventCount === 0) &&
        Array.isArray(emptyOverview?.recentEvents) &&
        emptyOverview.recentEvents.length === 0 &&
        typeof emptyOverview?.updatedAt === "string",
      JSON.stringify(emptyOverview)?.slice(0, 160),
    );

    check(
      "0029: a user with no quests or boss reads an empty challenge contract",
      emptyChallenges?.seasonId === "none" &&
        typeof emptyChallenges?.timezone === "string" &&
        emptyChallenges.timezone.length > 0 &&
        Array.isArray(emptyChallenges?.daily) &&
        emptyChallenges.daily.length === 0 &&
        Array.isArray(emptyChallenges?.weekly) &&
        emptyChallenges.weekly.length === 0 &&
        emptyChallenges?.boss === null &&
        Array.isArray(emptyChallenges?.history) &&
        emptyChallenges.dailyXp === 0 &&
        emptyChallenges.dailyCap === 0,
      JSON.stringify(emptyChallenges)?.slice(0, 160),
    );

    check(
      "0029: read-only overview and challenges create no season, quest, boss, ledger or cosmetic row",
      JSON.stringify(emptyBefore) === JSON.stringify(emptyAfter) &&
        Object.values(emptyAfter).every((value) => value === 0),
      `${JSON.stringify(emptyBefore)} vs ${JSON.stringify(emptyAfter)}`,
    );

    // -----------------------------------------------------------------------
    // 3. Daily XP cap race
    // -----------------------------------------------------------------------
    await connA.query("begin");
    await connB.query("begin");
    const awardA = connA.query(
      `select public.fn_rank_award_xp($1, 'personal', 100, 'adjustment', null, $2, '{}'::jsonb) as res`,
      [USER_A, `race-cap-a-${RUN_ID}`],
    );
    const awardB = connB.query(
      `select public.fn_rank_award_xp($1, 'personal', 100, 'adjustment', null, $2, '{}'::jsonb) as res`,
      [USER_A, `race-cap-b-${RUN_ID}`],
    );
    await awardA;
    await connA.query("commit");
    await awardB;
    await connB.query("commit");

    const capTotal = await setup.query(
      `select coalesce(sum(xp), 0)::int as total
         from public.rank_xp_ledger
        where user_id = $1 and xp > 0
          and earned_on = (now() at time zone 'UTC')::date`,
      [USER_A],
    );
    check(
      "race: two simultaneous distinct 100 XP awards both succeed under unlimited daily XP",
      capTotal.rows[0].total === 200,
      `total=${capTotal.rows[0].total}`,
    );
    racesExecuted += 1;

    // -----------------------------------------------------------------------
    // 4. Duplicate award race
    // -----------------------------------------------------------------------
    const duplicateKey = `race-duplicate-${RUN_ID}`;
    await connA.query("begin");
    await connB.query("begin");
    const dupA = connA.query(
      `select public.fn_rank_award_xp($1, 'personal', 5, 'adjustment', null, $2, '{}'::jsonb) as res`,
      [USER_B, duplicateKey],
    );
    const dupB = connB.query(
      `select public.fn_rank_award_xp($1, 'personal', 5, 'adjustment', null, $2, '{}'::jsonb) as res`,
      [USER_B, duplicateKey],
    );
    await dupA;
    await connA.query("commit");
    await dupB;
    await connB.query("commit");

    const duplicateRows = await setup.query(
      "select count(*)::int as n from public.rank_xp_ledger where user_id = $1 and idempotency_key = $2",
      [USER_B, duplicateKey],
    );
    check(
      "race: two requests with one idempotency key create exactly one ledger row",
      duplicateRows.rows[0].n === 1,
      `rows=${duplicateRows.rows[0].n}`,
    );
    racesExecuted += 1;

    // -----------------------------------------------------------------------
    // 5. Quest assignment race
    // -----------------------------------------------------------------------
    await Promise.all([
      asUser(connA, USER_B, async () => connA.query("select public.rpc_get_rank_challenges()")),
      asUser(connB, USER_B, async () => connB.query("select public.rpc_get_rank_challenges()")),
    ]);
    const assignments = await setup.query(
      `select period, count(*)::int as n
         from public.rank_quests where user_id = $1 group by period order by period`,
      [USER_B],
    );
    const byPeriod = Object.fromEntries(assignments.rows.map((row) => [row.period, row.n]));
    check(
      "race: two simultaneous reads materialise one quest batch (3 daily, 2 weekly)",
      byPeriod.daily === 3 && byPeriod.weekly === 2,
      JSON.stringify(byPeriod),
    );
    racesExecuted += 1;

    // -----------------------------------------------------------------------
    // 5b. Migration 0029 populated reads match the native contract
    // -----------------------------------------------------------------------
    // The clients validate this payload strictly (`parseRankClientSummary`), so
    // a missing or null field here is a real contract break, not a detail.
    const populatedBefore = await snapshotRankState(setup, USER_B);
    const populatedOverview = await readOverviewReadOnly(connA, USER_B);
    const populatedChallenges = await readChallengesReadOnly(connA, USER_B);
    const populatedAfter = await snapshotRankState(setup, USER_B);

    const overviewDomains = Array.isArray(populatedOverview?.domains)
      ? populatedOverview.domains.map((domain) => domain.domain)
      : [];

    check(
      "0029: a populated overview carries the season, XP, five domains and events the clients render",
      populatedOverview?.season?.id === seasonB &&
        typeof populatedOverview.season.label === "string" &&
        typeof populatedOverview.season.startsAt === "string" &&
        typeof populatedOverview.season.endsAt === "string" &&
        typeof populatedOverview.season.timezone === "string" &&
        typeof populatedOverview.season.status === "string" &&
        typeof populatedOverview.season.lengthDays === "number" &&
        typeof populatedOverview.seasonXp === "number" &&
        typeof populatedOverview.lifetimeXp === "number" &&
        populatedOverview.lifetimeXp >= populatedOverview.seasonXp &&
        JSON.stringify(overviewDomains) ===
          JSON.stringify(["knowledge", "english", "career", "health", "personal"]) &&
        Array.isArray(populatedOverview.recentEvents) &&
        typeof populatedOverview.updatedAt === "string",
      JSON.stringify(populatedOverview)?.slice(0, 160),
    );

    const dailyQuests = Array.isArray(populatedChallenges?.daily) ? populatedChallenges.daily : [];
    const weeklyQuests = Array.isArray(populatedChallenges?.weekly) ? populatedChallenges.weekly : [];
    const questFields = [
      "id",
      "title",
      "period",
      "domain",
      "status",
      "progress",
      "target",
      "xpReward",
      "xpGranted",
      "expiresAt",
    ];
    check(
      "0029: populated challenges match the quest and boss contract Android/Windows validate",
      populatedChallenges?.seasonId === seasonB &&
        populatedChallenges?.timezone === "UTC" &&
        dailyQuests.length === 3 &&
        weeklyQuests.length === 2 &&
        dailyQuests.every((quest) => quest.period === "daily") &&
        weeklyQuests.every((quest) => quest.period === "weekly") &&
        [...dailyQuests, ...weeklyQuests].every((quest) =>
          questFields.every((field) => quest[field] !== undefined && quest[field] !== null),
        ) &&
        populatedChallenges?.boss !== null &&
        populatedChallenges?.boss !== undefined &&
        typeof populatedChallenges.boss.title === "string" &&
        typeof populatedChallenges.boss.domain === "string" &&
        typeof populatedChallenges.boss.metric === "string" &&
        typeof populatedChallenges.boss.target === "number" &&
        typeof populatedChallenges.boss.progress === "number" &&
        typeof populatedChallenges.boss.xpReward === "number" &&
        typeof populatedChallenges.boss.status === "string" &&
        populatedChallenges.dailyCap === 0,
      JSON.stringify(populatedChallenges)?.slice(0, 160),
    );

    check(
      "0029: with a season, quests and a boss present the read-only RPCs still change nothing",
      JSON.stringify(populatedBefore) === JSON.stringify(populatedAfter),
      `${JSON.stringify(populatedBefore)} vs ${JSON.stringify(populatedAfter)}`,
    );

    // -----------------------------------------------------------------------
    // 6. Quest contribution race
    // -----------------------------------------------------------------------
    const questId = (
      await setup.query(
        "select id from public.rank_quests where user_id = $1 and period = 'daily' limit 1",
        [USER_B],
      )
    ).rows[0].id;

    await connA.query("begin");
    await connB.query("begin");
    const contributeA = connA.query(
      "select public.fn_rank_quest_contribute($1, $2, $3, 1)",
      [questId, USER_B, `race:source:${RUN_ID}`],
    );
    const contributeB = connB.query(
      "select public.fn_rank_quest_contribute($1, $2, $3, 1)",
      [questId, USER_B, `race:source:${RUN_ID}`],
    );
    await contributeA;
    await connA.query("commit");
    await contributeB;
    await connB.query("commit");

    const contributionState = await setup.query(
      `select
         (select count(*)::int from public.rank_quest_contributions
           where quest_id = $1 and source_key = $2) as contributions,
         (select progress from public.rank_quests where id = $1) as progress`,
      [questId, `race:source:${RUN_ID}`],
    );
    check(
      "race: one source event advances a quest exactly once",
      contributionState.rows[0].contributions === 1 && contributionState.rows[0].progress === 1,
      JSON.stringify(contributionState.rows[0]),
    );
    racesExecuted += 1;

    // -----------------------------------------------------------------------
    // 7. Achievement unlock race
    // -----------------------------------------------------------------------
    // 2,100 XP in one row (yesterday) puts Diamond in reach without the cap.
    await seedXp(setup, USER_B, seasonB, 2100, "career");

    await connA.query("begin");
    await connB.query("begin");
    const evalA = connA.query("select public.fn_rank_evaluate_achievements($1)", [USER_B]);
    const evalB = connB.query("select public.fn_rank_evaluate_achievements($1)", [USER_B]);
    await evalA;
    await connA.query("commit");
    await evalB;
    await connB.query("commit");

    // 2,100 Career XP legitimately unlocks several achievements
    // (career-builder, season-climber, diamond-path, ...), so counting every
    // `source = 'achievement'` row would be the wrong boundary. Idempotency is
    // per achievement: count the ledger row whose `source_id` is this instance.
    // A spent daily cap legitimately pays 0 XP, hence "at most one" plus "never
    // more than the definition rewards".
    const unlockState = await setup.query(
      `select
         (select count(*)::int from public.rank_user_achievements ua
            join public.rank_achievement_definitions d on d.id = ua.definition_id
           where ua.user_id = $1 and d.key = 'diamond-path') as instances,
         (select count(*)::int from public.rank_user_unlocks uu
            join public.rank_unlock_definitions d on d.id = uu.definition_id
           where uu.user_id = $1 and d.key = 'diamond-shard') as unlocks,
         (select ua.id from public.rank_user_achievements ua
            join public.rank_achievement_definitions d on d.id = ua.definition_id
           where ua.user_id = $1 and d.key = 'diamond-path'
           limit 1) as instance_id`,
      [USER_B],
    );
    const unlock = unlockState.rows[0];

    const diamondRewardState = unlock.instance_id
      ? await setup.query(
          `select
             (select count(*)::int from public.rank_xp_ledger
               where user_id = $1 and source = 'achievement' and source_id = $2) as rewards,
             (select coalesce(sum(xp), 0)::int from public.rank_xp_ledger
               where user_id = $1 and source = 'achievement' and source_id = $2 and xp > 0) as paid,
             (select xp_reward from public.rank_achievement_definitions
               where key = 'diamond-path') as reward`,
          [USER_B, unlock.instance_id],
        )
      : { rows: [{ rewards: 0, paid: 0, reward: 0 }] };
    const diamondReward = diamondRewardState.rows[0];

    check(
      "race: the diamond-path instance exists exactly once with its own cosmetic",
      unlock.instances === 1 && unlock.unlocks === 1 && Boolean(unlock.instance_id),
      JSON.stringify(unlock),
    );
    check(
      "race: two evaluations ledger at most one reward for that achievement instance",
      diamondReward.rewards <= 1 && diamondReward.paid <= diamondReward.reward,
      JSON.stringify(diamondReward),
    );
    racesExecuted += 1;
    // -----------------------------------------------------------------------
    // 8. Row level security with the real `authenticated` role
    // -----------------------------------------------------------------------
    // Cosmetics first. "A cannot read B's cosmetics" is only evidence when B
    // actually owns a row, so the fixture is created through the product's own
    // `rpc_equip_rank_unlock` (equipping an owned unlock, or clearing a slot —
    // which still creates the profile's cosmetics row) and then confirmed with
    // the database owner, before anything is read as `authenticated`.
    const ownedUnlock = (
      await setup.query(
        `select id, unlock_type from public.rank_user_unlocks
          where user_id = $1 order by unlock_type limit 1`,
        [USER_B],
      )
    ).rows[0];
    await asAuthenticated(connB, USER_B, () =>
      connB.query("select public.rpc_equip_rank_unlock($1::uuid, $2)", [
        ownedUnlock?.id ?? null,
        ownedUnlock?.unlock_type ?? "badge",
      ]),
    );
    await asAuthenticated(connA, USER_A, () =>
      connA.query("select public.rpc_equip_rank_unlock(null::uuid, 'badge')"),
    );

    const cosmeticFixtures = (
      await setup.query(
        `select
           (select count(*)::int from public.rank_profile_cosmetics where user_id = $1) as user_a,
           (select count(*)::int from public.rank_profile_cosmetics where user_id = $2) as user_b`,
        [USER_A, USER_B],
      )
    ).rows[0];
    check(
      "fixture: user A and user B each own a rank cosmetic row before the isolation check",
      cosmeticFixtures.user_a > 0 && cosmeticFixtures.user_b > 0,
      JSON.stringify(cosmeticFixtures),
    );

    // Structure as well as behaviour: the table is user-scoped and its SELECT
    // policy compares user_id with auth.uid().
    const cosmeticPolicy = (
      await setup.query(
        `select qual from pg_policies
          where schemaname = 'public'
            and tablename = 'rank_profile_cosmetics'
            and cmd in ('SELECT', 'ALL')`,
      )
    ).rows.find((row) => String(row.qual ?? "").includes("auth.uid()"));
    check(
      "rls: rank_profile_cosmetics restricts SELECT to auth.uid()",
      Boolean(cosmeticPolicy),
      cosmeticPolicy?.qual ?? "no SELECT policy scoped to auth.uid()",
    );

    const cosmeticRead = await asAuthenticated(connA, USER_A, async () => {
      const own = await connA.query(
        "select count(*)::int as n from public.rank_profile_cosmetics where user_id = $1",
        [USER_A],
      );
      const foreign = await connA.query(
        "select count(*)::int as n from public.rank_profile_cosmetics where user_id = $1",
        [USER_B],
      );
      // Unfiltered: with RLS on, A may only ever see A's own row.
      const visible = await connA.query(
        "select count(*)::int as n from public.rank_profile_cosmetics",
      );
      return {
        own: own.rows[0].n,
        foreign: foreign.rows[0].n,
        visible: visible.rows[0].n,
      };
    });
    check(
      "rls: user A can read own rank cosmetics",
      cosmeticRead.own > 0 && cosmeticRead.visible === cosmeticRead.own,
      JSON.stringify(cosmeticRead),
    );
    check(
      "rls: user A cannot read user B rank cosmetics",
      cosmeticRead.foreign === 0,
      JSON.stringify(cosmeticRead),
    );

    const foreignFixtures = (
      await setup.query(
        `select
           (select id from public.rank_user_unlocks where user_id = $1 limit 1) as unlock_id`,
        [USER_B],
      )
    ).rows[0];

    const ownState = await asAuthenticated(connA, USER_A, async () => {
      const res = await connA.query("select public.rpc_get_rank_achievements() as res");
      return res.rows[0].res;
    });
    check(
      "rls: an authenticated session reads its own rank state",
      ownState !== null && typeof ownState === "object" && Array.isArray(ownState.achievements),
      Array.isArray(ownState?.achievements)
        ? `${ownState.achievements.length} achievements`
        : "no payload",
    );

    const foreignRows = await asAuthenticated(connA, USER_A, async () => {
      const counts = {};
      for (const [key, table] of [
        ["achievements", "public.rank_user_achievements"],
        ["unlocks", "public.rank_user_unlocks"],
        ["quests", "public.rank_quests"],
        ["bosses", "public.rank_bosses"],
        ["ledger", "public.rank_xp_ledger"],
        ["cosmetics", "public.rank_profile_cosmetics"],
      ]) {
        const res = await connA.query(
          `select count(*)::int as n from ${table} where user_id = $1`,
          [USER_B],
        );
        counts[key] = res.rows[0].n;
      }
      return counts;
    });
    check(
      "rls: user A cannot read user B's achievements, cosmetics, quests, bosses or XP",
      Object.values(foreignRows).every((count) => count === 0),
      JSON.stringify(foreignRows),
    );

    let equipForeignError = null;
    try {
      await asAuthenticated(connA, USER_A, () =>
        connA.query("select public.rpc_equip_rank_unlock($1::uuid, 'badge')", [
          foreignFixtures.unlock_id,
        ]),
      );
    } catch (error) {
      equipForeignError = String(error?.message ?? error).split("\n")[0];
    }
    check(
      "rls: user A cannot equip an unlock owned by user B",
      Boolean(equipForeignError) &&
        /unlock_not_owned|not_owned|42501|permission denied/i.test(equipForeignError),
      equipForeignError ?? "the call unexpectedly succeeded",
    );

    // A guard that only covers INSERT/UPDATE would let an authenticated user
    // delete their ledger, quests or unlocks. Prove the DELETE path is blocked -
    // either the guard raises, or RLS removes nothing and the row survives.
    let deleteGuardError = null;
    let deleteGuardDeleted = 0;
    try {
      const deleted = await asAuthenticated(connA, USER_B, () =>
        connA.query("delete from public.rank_user_unlocks where user_id = $1", [USER_B]),
      );
      deleteGuardDeleted = deleted.rowCount ?? 0;
    } catch (error) {
      deleteGuardError = String(error?.message ?? error).split("\n")[0];
    }
    const unlocksLeft = await setup.query(
      "select count(*)::int as n from public.rank_user_unlocks where user_id = $1",
      [USER_B],
    );
    check(
      "security: an authenticated session cannot delete its own rank unlocks",
      (Boolean(deleteGuardError) || deleteGuardDeleted === 0) && unlocksLeft.rows[0].n > 0,
      deleteGuardError ??
        `deleted=${deleteGuardDeleted}, remaining=${unlocksLeft.rows[0].n}`,
    );

    let anonError = null;
    try {
      await asAnon(connA, () => connA.query("select public.rpc_get_rank_challenges()"));
    } catch (error) {
      anonError = String(error?.message ?? error).split("\n")[0];
    }
    check(
      "rls: anon cannot execute the rank RPCs",
      Boolean(anonError) && /permission denied|not_authenticated|42501/i.test(anonError),
      anonError ?? "anon unexpectedly executed rpc_get_rank_challenges",
    );

    let anonIdentityError = null;
    try {
      await asAnon(connA, () => connA.query("select public.rpc_get_rank_equipped_identity()"));
    } catch (error) {
      anonIdentityError = String(error?.message ?? error).split("\n")[0];
    }
    check(
      "rls: anon cannot read the equipped identity",
      Boolean(anonIdentityError) &&
        /permission denied|not_authenticated|42501/i.test(anonIdentityError),
      anonIdentityError ?? "anon unexpectedly read rpc_get_rank_equipped_identity",
    );

    const anonReadOnlyProblems = [];
    for (const rpc of ["rpc_get_rank_overview_readonly", "rpc_get_rank_challenges_readonly"]) {
      try {
        await asAnon(connA, () => connA.query(`select public.${rpc}()`));
        anonReadOnlyProblems.push(`${rpc}: unexpectedly allowed`);
      } catch (error) {
        const message = String(error?.message ?? error).split("\n")[0];
        if (!/permission denied|not_authenticated|42501/i.test(message)) {
          anonReadOnlyProblems.push(`${rpc}: ${message}`);
        }
      }
    }
    check(
      "rls: anon cannot execute the 0029 read-only RPCs",
      anonReadOnlyProblems.length === 0,
      anonReadOnlyProblems.join("; ") || "both revoked",
    );
  } finally {
    await connA.end().catch(() => undefined);
    await connB.end().catch(() => undefined);
  }
} catch (error) {
  failures += 1;
  console.log(`FAIL  concurrency harness — ${String(error?.message ?? error).split("\n")[0]}`);
  console.log("      (a failure here means the deployed schema or the harness needs attention)");
  exitCode = 1;
} finally {
  const finalCleanup = await cleanup(setup);
  check(
    "cleanup: fixture deletion ran to completion",
    finalCleanup.ok,
    finalCleanup.ok ? "" : finalCleanup.message,
  );

  // "Deletes every fixture it created" is itself a claim: verify it, including
  // after a failure in the middle of the suite. Every table `cleanup()` touches
  // is counted, including both contribution tables.
  const leftoverKeys = [
    "seasons",
    "quests",
    "quest_contributions",
    "bosses",
    "boss_contributions",
    "ledger",
    "achievements",
    "unlocks",
    "cosmetics",
    "profiles",
    "users",
  ];
  const leftovers = await setup
    .query(
      `select
         (select count(*)::int from public.rank_seasons where user_id = any($1::uuid[])) as seasons,
         (select count(*)::int from public.rank_quests where user_id = any($1::uuid[])) as quests,
         (select count(*)::int from public.rank_quest_contributions where user_id = any($1::uuid[])) as quest_contributions,
         (select count(*)::int from public.rank_bosses where user_id = any($1::uuid[])) as bosses,
         (select count(*)::int from public.rank_boss_contributions where user_id = any($1::uuid[])) as boss_contributions,
         (select count(*)::int from public.rank_xp_ledger where user_id = any($1::uuid[])) as ledger,
         (select count(*)::int from public.rank_user_achievements where user_id = any($1::uuid[])) as achievements,
         (select count(*)::int from public.rank_user_unlocks where user_id = any($1::uuid[])) as unlocks,
         (select count(*)::int from public.rank_profile_cosmetics where user_id = any($1::uuid[])) as cosmetics,
         (select count(*)::int from public.profiles where id = any($1::uuid[])) as profiles,
         (select count(*)::int from auth.users where id = any($1::uuid[])) as users`,
      [TEST_USERS],
    )
    .catch(() => null);
  const leftoverCounts = leftovers?.rows?.[0] ?? null;
  check(
    "cleanup: every fixture user and rank row created by this run was deleted",
    Boolean(leftoverCounts) &&
      leftoverKeys.every((key) => leftoverCounts[key] === 0),
    leftoverCounts ? JSON.stringify(leftoverCounts) : "cleanup verification query failed",
  );

  await setup.end().catch(() => undefined);
}

if (STRICT && racesExecuted < 5) {
  failures += 1;
  console.log(`FAIL  strict hosted staging mode executed ${racesExecuted} of 5 concurrency races`);
}

if (passes === 0) {
  failures += 1;
  console.log("FAIL  no check ran: nothing was verified, this is not a PASS");
}

if (STRICT && strictViolations > 0) {
  failures += 1;
  console.log(
    `FAIL  strict hosted staging mode: ${strictViolations} check(s) were skipped and are therefore unverified`,
  );
}

console.log(
  `\n${passes} passed, ${failures} failed${skips > 0 ? `, ${skips} skipped (not verified)` : ""}` +
    ` [${STRICT ? "strict hosted staging" : "local mode"}].`,
);
process.exit(failures === 0 && exitCode === 0 ? 0 : 1);
