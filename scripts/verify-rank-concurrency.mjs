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
 *   * refuses a host/database name that looks like production;
 *   * never prints the connection string or any credential — only host/db name;
 *   * creates its own throwaway users (`rank-integration+…@focusgate.invalid`),
 *     and deletes every row it created in dependency order before exiting;
 *   * exits non-zero only when a check actually fails.
 *
 * What it does not do: it never touches an end-user account, never deploys and
 * never runs a migration. Apply migrations 0001–0028 first (Supabase CLI or the
 * runbook).
 */
import pg from "pg";

const { Client } = pg;

const CONFIRM = process.env.RANK_INTEGRATION_CONFIRM === "yes";
const RAW_URL = process.env.SUPABASE_DB_URL ?? process.env.RANK_INTEGRATION_DB_URL ?? "";

const RUN_ID = Date.now().toString(36);
const USER_A = "e4000000-0000-4000-8000-0000000a0001";
const USER_B = "e4000000-0000-4000-8000-0000000a0002";
const TEST_USERS = [USER_A, USER_B];

let passes = 0;
let failures = 0;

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
  process.exit(0);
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
  notRun(
    `Refusing to run against ${host}/${database}: the host or database name looks like production.`,
  );
}

const ssl =
  host === "localhost" || host === "127.0.0.1" ? false : { rejectUnauthorized: false };

console.log("FocusGate LIFE RANK concurrency verification (real PostgreSQL)");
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

async function cleanup(client) {
  await client.query("begin");
  try {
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
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    console.log(`         cleanup warning: ${String(error?.message ?? error).split("\n")[0]}`);
  }
}

// ---------------------------------------------------------------------------
// 1. Schema, RLS and permissions actually deployed
// ---------------------------------------------------------------------------

const setup = await connect();
let exitCode = 0;

try {
  await cleanup(setup);

  const schema = await setup.query(
    `select
       to_regprocedure('public.fn_rank_net_xp(uuid,uuid,text)') is not null as net_xp,
       to_regprocedure('public.rpc_equip_rank_unlock(uuid,text)') is not null as equip,
       to_regprocedure('public.rpc_get_rank_achievements()') is not null as achievements,
       to_regprocedure('public.rpc_get_rank_equipped_identity()') is not null as identity,
       to_regprocedure('public.rpc_get_rank_recent_achievements(integer)') is not null as recent`,
  );
  const flags = schema.rows[0];
  check(
    "migration: 0027 net-XP helper, Phase 6 RPCs and the 0028 native reads are deployed",
    flags.net_xp && flags.equip && flags.achievements && flags.identity && flags.recent,
    JSON.stringify(flags),
  );

  const rls = await setup.query(
    `select c.relname, c.relrowsecurity
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relname in (
          'rank_seasons', 'rank_xp_ledger', 'rank_quests', 'rank_quest_contributions',
          'rank_bosses', 'rank_boss_contributions', 'rank_achievement_definitions',
          'rank_unlock_definitions', 'rank_achievement_unlocks', 'rank_user_achievements',
          'rank_user_unlocks', 'rank_profile_cosmetics'
        )`,
  );
  const withoutRls = rls.rows.filter((row) => !row.relrowsecurity).map((row) => row.relname);
  check(
    "security: every LIFE RANK table has row level security enabled",
    rls.rows.length === 12 && withoutRls.length === 0,
    withoutRls.length ? `missing: ${withoutRls.join(", ")}` : `${rls.rows.length} tables`,
  );

  const privileges = await setup.query(
    `select
       has_function_privilege('authenticated', 'public.rpc_get_rank_achievements()', 'execute') as auth_read,
       has_function_privilege('anon', 'public.rpc_get_rank_achievements()', 'execute') as anon_read,
       has_function_privilege('authenticated', 'public.fn_rank_evaluate_achievements(uuid)', 'execute') as auth_eval,
       has_function_privilege('authenticated', 'public.fn_rank_award_xp(uuid,text,integer,text,uuid,text,jsonb)', 'execute') as auth_award,
       has_function_privilege('authenticated', 'public.rpc_equip_rank_unlock(uuid,text)', 'execute') as auth_equip`,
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

  const guards = await setup.query(
    `select count(*)::int as n
       from pg_trigger t
       join pg_class c on c.oid = t.tgrelid
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and not t.tgisinternal
        and t.tgname in (
          'trg_rank_profile_cosmetics_no_direct_write',
          'trg_rank_user_unlocks_no_direct_write',
          'trg_rank_user_achievements_no_direct_write'
        )`,
  );
  check(
    "security: write guards (including DELETE) are attached to the inventory tables",
    guards.rows[0].n === 3,
    `triggers=${guards.rows[0].n}`,
  );

  // -------------------------------------------------------------------------
  // 2. Fixtures
  // -------------------------------------------------------------------------

  for (const [userId, suffix] of [
    [USER_A, "a"],
    [USER_B, "b"],
  ]) {
    await setup.query(
      `insert into auth.users (id, email, raw_user_meta_data)
       values ($1, $2, '{"display_name":"Concurrency"}'::jsonb)`,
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
      "race: two simultaneous 100 XP awards cannot exceed the 120 XP daily cap",
      capTotal.rows[0].total === 120,
      `total=${capTotal.rows[0].total}`,
    );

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
    // -----------------------------------------------------------------------
    // 8. Row level security with the real `authenticated` role
    // -----------------------------------------------------------------------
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
  await cleanup(setup).catch(() => undefined);
  await setup.end().catch(() => undefined);
}

console.log(`\n${passes} passed, ${failures} failed.`);
process.exit(failures === 0 ? exitCode : 1);
