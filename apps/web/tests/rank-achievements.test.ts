import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { after, before, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { applyLocalMigrations } from "../lib/db/migrations.ts";
import {
  equipRankUnlockLocal,
  loadRankAchievementsLocal,
  loadRankEquippedIdentityLocal,
  mapRankAchievementOverview,
  mapRankEquipResult,
  mapRankEquippedIdentity,
} from "../lib/data/rank-achievements-local.ts";
import {
  RANK_ACHIEVEMENT_CONDITION_TYPES,
  RANK_TIERS,
  getRankTierConfig,
} from "../lib/domain/rank-config.ts";
import { createRankRpcError, loadRankWithDiagnostics } from "../lib/data/rank-diagnostics.ts";

/**
 * LIFE RANK achievements, cosmetics and equipped identity (Phase 6, migration
 * 0026), plus the Phase 5 integrity fixes those flows rely on.
 *
 * The real migrations run in PGlite and every client call goes through an
 * `authenticated` transaction with `request.jwt.claim.sub` set — the same
 * context `withUser()` provides in the app.
 *
 * LIMITATION: PGlite has a single connection, so nothing here proves real
 * multi-connection concurrency; duplicate prevention is verified by replay and by
 * the unique constraints. Rows that the product only writes through verified
 * events (focus sessions, XP adjustments used to reach high thresholds) are
 * seeded as the writer, but the evaluator, triggers, RLS and RPCs under test are
 * the production ones.
 */

const REPO_ROOT = path.resolve(process.cwd(), "../..");
const MIGRATIONS_DIR = path.join(REPO_ROOT, "supabase", "migrations");
const BOOTSTRAP_SQL = path.join(process.cwd(), "lib", "db", "local", "bootstrap.sql");

const user = (suffix: string) => `50000000-0000-4000-8000-0000000000${suffix}`;

const USER_FIRST = user("01");
const USER_EMPTY = user("02");
const USER_REPLAY = user("03");
const USER_ROLLOVER = user("04");
const USER_FOCUS_IGNORE = user("05");
const USER_PARTIAL = user("06");
const USER_FULL = user("07");
const USER_EQUIP = user("08");
const USER_OTHER = user("09");
const USER_NET_SEASON = user("10");
const USER_NET_GAIN = user("11");
const USER_NET_DOMAIN = user("12");
const USER_NET_LIFETIME = user("13");

const ALL_USERS = [
  USER_FIRST,
  USER_EMPTY,
  USER_REPLAY,
  USER_ROLLOVER,
  USER_FOCUS_IGNORE,
  USER_PARTIAL,
  USER_FULL,
  USER_EQUIP,
  USER_OTHER,
  USER_NET_SEASON,
  USER_NET_GAIN,
  USER_NET_DOMAIN,
  USER_NET_LIFETIME,
];

let db: PGlite;
let clientCounter = 0;
let keyCounter = 0;

// ---------------------------------------------------------------------------
// Harness
// ---------------------------------------------------------------------------

async function asUser<T>(userId: string, fn: (tx: PGlite) => Promise<T>): Promise<T> {
  await db.exec("begin");
  try {
    await db.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
    await db.exec("set local role authenticated");
    const result = await fn(db);
    await db.exec("commit");
    return result;
  } catch (error) {
    await db.exec("rollback").catch(() => undefined);
    throw error;
  }
}

/** Superuser bypass used only to seed rows the product writes elsewhere. */
async function asWriter<T>(fn: () => Promise<T>): Promise<T> {
  await db.exec("reset role");
  await db.query("select set_config('focusgate.rank', 'on', false)");
  try {
    return await fn();
  } finally {
    await db.query("select set_config('focusgate.rank', '', false)");
    await db.exec("reset role");
  }
}

async function readAchievements(userId: string) {
  return asUser(userId, (tx) => loadRankAchievementsLocal(tx, userId));
}

async function ensureSeasonId(userId: string): Promise<string> {
  return asUser(userId, async (tx) => {
    const res = await tx.query<{ res: { seasonId: string } }>(
      "select public.rpc_ensure_current_rank_season() as res",
    );
    return res.rows[0]!.res.seasonId;
  });
}

async function createPlanTask(userId: string, rankDomain: string): Promise<string> {
  return asUser(userId, async (tx) => {
    const task = await tx.query<{ id: string }>(
      `insert into public.tasks
         (user_id, title, category, kind, priority, estimated_minutes,
          required_focus_minutes, rank_domain)
       values ($1, 'Achievement task', 'other', 'must_do', 'medium', 30, 0, $2)
       returning id`,
      [userId, rankDomain],
    );
    const taskId = task.rows[0]!.id;

    const existing = await tx.query<{ id: string }>(
      "select id from public.daily_plans where user_id = $1 and plan_date = current_date",
      [userId],
    );
    let planId = existing.rows[0]?.id;
    if (!planId) {
      const plan = await tx.query<{ id: string }>(
        `insert into public.daily_plans (user_id, plan_date, status)
         values ($1, current_date, 'draft') returning id`,
        [userId],
      );
      planId = plan.rows[0]!.id;
    }

    const planTask = await tx.query<{ id: string }>(
      `insert into public.daily_plan_tasks (plan_id, task_id, user_id, kind)
       values ($1, $2, $3, 'must_do') returning id`,
      [planId, taskId, userId],
    );
    return planTask.rows[0]!.id;
  });
}

async function completePlanTask(userId: string, planTaskId: string): Promise<void> {
  await asUser(userId, async (tx) => {
    await tx.query("update public.daily_plan_tasks set completed_at = now() where id = $1", [
      planTaskId,
    ]);
  });
}

/** Completes the first task of a user with no prior rank read. */
async function completeFirstTask(userId: string, domain = "knowledge"): Promise<void> {
  const planTaskId = await createPlanTask(userId, domain);
  await completePlanTask(userId, planTaskId);
}

/**
 * Seeds XP directly in the ledger. The evaluator reads the same table the real
 * engine writes; this is the only way to reach 500–3,200 XP thresholds inside a
 * test day, because the 120 XP daily cap makes them unreachable in one day.
 *
 * `earnedDaysAgo` defaults to 1 so a large fixture does not consume today's
 * daily allowance: it still counts towards season/lifetime XP, but the
 * achievement reward can actually be paid. The cap tests pass 0 on purpose.
 */
async function seedLedgerXp(
  userId: string,
  seasonId: string,
  xp: number,
  domain = "personal",
  earnedDaysAgo = 1,
): Promise<void> {
  keyCounter += 1;
  await asWriter(async () => {
    await db.query(
      `insert into public.rank_xp_ledger
         (user_id, season_id, domain, xp, source, idempotency_key,
          earned_on, timezone_snapshot, metadata)
       values ($1, $2, $3, $4, 'adjustment', $5,
               (now() at time zone 'UTC')::date - $6::integer, 'UTC', '{}'::jsonb)`,
      [
        userId,
        seasonId,
        domain,
        xp,
        `achievement-seed-${String(keyCounter).padStart(6, "0")}`,
        earnedDaysAgo,
      ],
    );
  });
}

interface SessionSeed {
  minutes: number;
  linked?: boolean;
  /** Force a session window that fails validity (too short for the setting). */
  invalid?: boolean;
}

async function seedFocusSession(userId: string, options: SessionSeed): Promise<string> {
  const linked = options.linked ?? true;
  const minutes = options.minutes;

  return asWriter(async () => {
    let taskId: string | null = null;
    if (linked) {
      const task = await db.query<{ id: string }>(
        `insert into public.tasks
           (user_id, title, category, kind, priority, estimated_minutes, required_focus_minutes)
         values ($1, 'Focus task', 'other', 'must_do', 'medium', 30, 0) returning id`,
        [userId],
      );
      taskId = task.rows[0]!.id;
    }

    const device = await db.query<{ id: string }>(
      `insert into public.devices (user_id, name, platform)
       values ($1, 'achievement-device', 'windows')
       on conflict (user_id, name) do update set platform = 'windows'
       returning id`,
      [userId],
    );

    clientCounter += 1;
    // An "invalid" seed claims zero elapsed minutes, so the production validity
    // trigger marks it is_valid = false and credits nothing.
    const actual = options.invalid ? 0 : minutes;
    const session = await db.query<{ id: string }>(
      `insert into public.focus_sessions
         (user_id, task_id, device_id, client_id, mode, planned_minutes,
          actual_minutes, status, started_at)
       values ($1, $2, $3, $4, 'custom', $5, $6, 'running',
               now() - make_interval(mins => $5 + 10))
       returning id`,
      [userId, taskId, device.rows[0]!.id, `achievement-client-${clientCounter}`, minutes, actual],
    );
    const sessionId = session.rows[0]!.id;

    await db.query(
      `update public.focus_sessions
          set status = 'completed',
              ended_at = started_at + make_interval(mins => $2)
        where id = $1`,
      [sessionId, actual],
    );
    return sessionId;
  });
}

async function achievementRow(userId: string, key: string) {
  const res = await db.query<{
    id: string;
    progress: number;
    xp_granted: number;
    scope_key: string;
    season_id: string | null;
    unlocked_at: string;
  }>(
    `select ua.id, ua.progress, ua.xp_granted, ua.scope_key, ua.season_id::text as season_id,
            ua.unlocked_at::text as unlocked_at
       from public.rank_user_achievements ua
       join public.rank_achievement_definitions d on d.id = ua.definition_id
      where ua.user_id = $1 and d.key = $2
      order by ua.unlocked_at`,
    [userId, key],
  );
  return res.rows;
}

async function ledgerCount(userId: string, source: string): Promise<number> {
  const res = await db.query<{ n: number }>(
    "select count(*)::int as n from public.rank_xp_ledger where user_id = $1 and source = $2",
    [userId, source],
  );
  return res.rows[0]!.n;
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

before(async () => {
  db = new PGlite();
  await db.exec(await readFile(BOOTSTRAP_SQL, "utf8"));
  await applyLocalMigrations(db, MIGRATIONS_DIR);

  await db.exec("reset role");
  for (const userId of ALL_USERS) {
    await db.query(
      `insert into auth.users (id, email, raw_user_meta_data)
       values ($1, $2, '{"display_name":"Achiever"}'::jsonb)`,
      [userId, `${userId}@focusgate.local`],
    );
    await db.query("update public.profiles set timezone = 'UTC' where id = $1", [userId]);
  }
});

after(async () => {
  await db.close();
});

// ---------------------------------------------------------------------------
// Catalog
// ---------------------------------------------------------------------------

test("catalog: the seeded definitions are closed, curated and internally consistent", async () => {
  const defs = await db.query<{
    key: string;
    category: string;
    scope: string;
    condition_type: string;
    target: number;
    xp_reward: number;
    domain: string | null;
    required_tier: string | null;
    sort_order: number;
  }>(
    `select key, category, scope, condition_type, target, xp_reward, domain,
            required_tier, sort_order
       from public.rank_achievement_definitions
      where is_active
      order by sort_order, key`,
  );

  assert.equal(defs.rows.length, 16);
  assert.ok(
    new Set(defs.rows.map((row) => row.key)).size === defs.rows.length,
    "keys are unique",
  );
  assert.ok(
    new Set(defs.rows.map((row) => row.category)).size >= 8,
    "the catalog spans the categories",
  );

  for (const row of defs.rows) {
    assert.ok(
      (RANK_ACHIEVEMENT_CONDITION_TYPES as readonly string[]).includes(row.condition_type),
      `${row.key} uses a supported condition`,
    );
    assert.ok(row.xp_reward >= 0 && row.xp_reward <= 120, `${row.key} reward fits one day`);
    if (row.condition_type === "domain_xp") assert.ok(row.domain, `${row.key} has a domain`);
    if (row.condition_type === "rank_reached") {
      assert.ok(row.required_tier, `${row.key} has a tier`);
    }
  }

  // Exactly one cosmetic per achievement in the initial catalog.
  const mapping = await db.query<{ achievement: string; unlocks: number }>(
    `select a.key as achievement, count(*)::int as unlocks
       from public.rank_achievement_unlocks m
       join public.rank_achievement_definitions a on a.id = m.achievement_definition_id
      group by a.key`,
  );
  assert.equal(mapping.rows.length, 16);
  assert.ok(mapping.rows.every((row) => row.unlocks === 1));

  // Drift guard: `rank_reached` snapshots must equal the single source of
  // thresholds in `rank-config.ts`.
  for (const row of defs.rows.filter((entry) => entry.condition_type === "rank_reached")) {
    const configured = getRankTierConfig(row.required_tier as never);
    assert.equal(
      row.target,
      configured.minXp,
      `${row.key} target must match rank-config.ts (${configured.minXp})`,
    );
  }

  const unlockCount = await db.query<{ n: number }>(
    "select count(*)::int as n from public.rank_unlock_definitions where is_active",
  );
  assert.equal(unlockCount.rows[0]!.n, 16);

  const badType = await db.query<{ n: number }>(
    "select count(*)::int as n from public.rank_unlock_definitions where type not in ('badge','title')",
  );
  assert.equal(badType.rows[0]!.n, 0);
});

test("catalog: rank_reached covers the new Grandmaster threshold", async () => {
  const grandmaster = RANK_TIERS[RANK_TIERS.length - 1]!;
  assert.equal(grandmaster.tier, "grandmaster");
  assert.equal(grandmaster.minXp, 3200);

  const row = await db.query<{ target: number }>(
    `select target from public.rank_achievement_definitions where key = 'grandmaster'`,
  );
  assert.equal(row.rows[0]!.target, grandmaster.minXp);
});

// ---------------------------------------------------------------------------
// Evaluation
// ---------------------------------------------------------------------------

test("evaluation: the first verified task unlocks First Step, a badge and its XP", async () => {
  await completeFirstTask(USER_FIRST);

  const [instance] = await achievementRow(USER_FIRST, "first-step");
  assert.ok(instance, "the achievement unlocked without any rank read");
  assert.equal(instance.progress, 1);
  assert.equal(instance.scope_key, "lifetime");
  assert.equal(instance.season_id, null);
  assert.equal(instance.xp_granted, 20);

  const unlocks = await db.query<{ type: string; key: string }>(
    `select uu.unlock_type as type, d.key
       from public.rank_user_unlocks uu
       join public.rank_unlock_definitions d on d.id = uu.definition_id
      where uu.user_id = $1`,
    [USER_FIRST],
  );
  assert.deepEqual(unlocks.rows, [{ type: "badge", key: "first-spark" }]);

  assert.equal(await ledgerCount(USER_FIRST, "achievement"), 1);

  const overview = await readAchievements(USER_FIRST);
  assert.equal(overview.unlockedCount, 1);
  assert.equal(overview.totalCount, 16);
  assert.equal(overview.achievements.length, 16);
  const entry = overview.achievements.find((item) => item.definition.key === "first-step")!;
  assert.equal(entry.progress.status, "unlocked");
  assert.equal(entry.progress.xpGranted, 20);
  assert.equal(entry.unlock?.type, "badge");
  assert.deepEqual(overview.recent.map((item) => item.definition.key), ["first-step"]);
});

test("evaluation: a new account is all locked, with no invented progress", async () => {
  const overview = await readAchievements(USER_EMPTY);

  assert.equal(overview.unlockedCount, 0);
  assert.equal(overview.totalCount, 16);
  assert.equal(overview.completionPercent, 0);
  assert.deepEqual(overview.unlocks, []);
  assert.deepEqual(overview.recent, []);
  assert.ok(overview.achievements.every((entry) => entry.progress.status === "locked"));
  assert.ok(overview.achievements.every((entry) => entry.progress.progress === null));
  assert.ok(overview.achievements.every((entry) => entry.unlock === null));

  const instances = await db.query<{ n: number }>(
    "select count(*)::int as n from public.rank_user_achievements where user_id = $1",
    [USER_EMPTY],
  );
  assert.equal(instances.rows[0]!.n, 0);
});

test("evaluation: replaying reads and events never unlocks or pays twice", async () => {
  await completeFirstTask(USER_REPLAY);
  const first = await readAchievements(USER_REPLAY);
  const second = await readAchievements(USER_REPLAY);
  const third = await readAchievements(USER_REPLAY);

  assert.equal(first.unlockedCount, 1);
  assert.equal(second.unlockedCount, 1);
  assert.equal(third.unlockedCount, 1);
  assert.deepEqual(
    second.achievements.map((entry) => entry.progress.unlockedAt),
    first.achievements.map((entry) => entry.progress.unlockedAt),
  );
  assert.equal((await achievementRow(USER_REPLAY, "first-step")).length, 1);
  assert.equal(await ledgerCount(USER_REPLAY, "achievement"), 1);

  const unlocks = await db.query<{ n: number }>(
    "select count(*)::int as n from public.rank_user_unlocks where user_id = $1",
    [USER_REPLAY],
  );
  assert.equal(unlocks.rows[0]!.n, 1);

  // Un-completing and re-completing the same plan task is still one event.
  const planTask = await db.query<{ id: string }>(
    "select id from public.daily_plan_tasks where user_id = $1 limit 1",
    [USER_REPLAY],
  );
  await asUser(USER_REPLAY, async (tx) => {
    await tx.query("update public.daily_plan_tasks set completed_at = null where id = $1", [
      planTask.rows[0]!.id,
    ]);
    await tx.query("update public.daily_plan_tasks set completed_at = now() where id = $1", [
      planTask.rows[0]!.id,
    ]);
  });

  const [after] = await achievementRow(USER_REPLAY, "first-step");
  assert.equal(after!.progress, 1, "one plan task is one completed task");
  assert.equal(await ledgerCount(USER_REPLAY, "achievement"), 1);
});

test("evaluation: invalid and unlinked focus sessions never count", async () => {
  for (let i = 0; i < 10; i += 1) {
    await seedFocusSession(USER_FOCUS_IGNORE, { minutes: 2, invalid: true });
    await seedFocusSession(USER_FOCUS_IGNORE, { minutes: 30, linked: false });
  }

  const overview = await readAchievements(USER_FOCUS_IGNORE);
  const focusedMind = overview.achievements.find(
    (entry) => entry.definition.key === "focused-mind",
  )!;
  assert.equal(focusedMind.progress.status, "locked");
  assert.equal(focusedMind.progress.progress, null);

  const totals = await asUser(USER_FOCUS_IGNORE, async (tx) => {
    const invalid = await tx.query<{ n: number }>(
      "select count(*)::int as n from public.focus_sessions where user_id = $1 and not is_valid",
      [USER_FOCUS_IGNORE],
    );
    const unlinked = await tx.query<{ n: number }>(
      "select count(*)::int as n from public.focus_sessions where user_id = $1 and task_id is null",
      [USER_FOCUS_IGNORE],
    );
    return { invalid: invalid.rows[0]!.n, unlinked: unlinked.rows[0]!.n };
  });
  assert.equal(totals.invalid, 10);
  assert.equal(totals.unlinked, 10);
  assert.equal(await ledgerCount(USER_FOCUS_IGNORE, "achievement"), 0);
});

test("evaluation: a season achievement unlocks per season, a lifetime one only once", async () => {
  await completeFirstTask(USER_ROLLOVER);
  const seasonId = await ensureSeasonId(USER_ROLLOVER);

  // 2,100 season XP reaches Diamond under the rebalanced ladder.
  await seedLedgerXp(USER_ROLLOVER, seasonId, 2100, "knowledge");
  const before = await readAchievements(USER_ROLLOVER);

  const diamond = before.achievements.find((entry) => entry.definition.key === "diamond-path")!;
  assert.equal(diamond.progress.status, "unlocked");
  assert.ok(diamond.unlock, "the cosmetic is granted whatever the payout");
  // Earlier catalog entries (domain XP, season XP) are paid first in this pass,
  // so this reward may be partially or fully consumed by the same 120 XP day.
  assert.ok(
    diamond.progress.xpGranted >= 0 && diamond.progress.xpGranted <= 80,
    "the payout never exceeds the configured reward",
  );
  const grandmaster = before.achievements.find(
    (entry) => entry.definition.key === "grandmaster",
  )!;
  assert.equal(grandmaster.progress.status, "locked", "3,200 XP is still out of reach");

  // Close the season and open the next one.
  await asWriter(async () => {
    await db.query(
      "update public.rank_seasons set ends_at = now() - interval '1 second' where id = $1",
      [seasonId],
    );
  });

  const afterRollover = await readAchievements(USER_ROLLOVER);
  assert.notEqual(afterRollover.seasonId, seasonId);

  const diamondAgain = afterRollover.achievements.find(
    (entry) => entry.definition.key === "diamond-path",
  )!;
  assert.equal(diamondAgain.progress.status, "locked", "season scope restarts every season");

  const [firstStep] = await achievementRow(USER_ROLLOVER, "first-step");
  assert.ok(firstStep, "a lifetime achievement survives the rollover");
  assert.equal(firstStep!.scope_key, "lifetime");

  // Reaching Diamond in the new season unlocks it a second time.
  await seedLedgerXp(USER_ROLLOVER, afterRollover.seasonId, 2100, "knowledge");
  await readAchievements(USER_ROLLOVER);
  const instances = await achievementRow(USER_ROLLOVER, "diamond-path");
  assert.equal(instances.length, 2);
  assert.equal(new Set(instances.map((row) => row.season_id)).size, 2);
});

test("evaluation: a capped day unlocks the achievement and keeps the cosmetic", async () => {
  // 90 XP already earns today; the task adds 15 (105) and leaves 15 of the
  // achievement's 20 XP payable.
  const seasonId = await ensureSeasonId(USER_PARTIAL);
  await seedLedgerXp(USER_PARTIAL, seasonId, 90, "personal", 0);
  await completeFirstTask(USER_PARTIAL);

  const overview = await readAchievements(USER_PARTIAL);
  const entry = overview.achievements.find((item) => item.definition.key === "first-step")!;
  assert.equal(entry.progress.status, "unlocked");
  assert.equal(entry.progress.xpReward, 20);
  assert.equal(entry.progress.xpGranted, 15, "partial payout is recorded honestly");
  assert.ok(entry.unlock, "the badge is granted even on a partial payout");

  // A fully exhausted day still unlocks, with 0 actual XP.
  const fullSeason = await ensureSeasonId(USER_FULL);
  await seedLedgerXp(USER_FULL, fullSeason, 120, "personal", 0);
  await completeFirstTask(USER_FULL);

  const capped = await readAchievements(USER_FULL);
  const cappedEntry = capped.achievements.find((item) => item.definition.key === "first-step")!;
  assert.equal(cappedEntry.progress.status, "unlocked");
  assert.equal(cappedEntry.progress.xpGranted, 0);
  assert.ok(cappedEntry.unlock);

  const unlocks = await db.query<{ n: number }>(
    "select count(*)::int as n from public.rank_user_unlocks where user_id = $1",
    [USER_FULL],
  );
  assert.equal(unlocks.rows[0]!.n, 1);
});

test("evaluation: achievement XP is paid once and cannot recurse", async () => {
  const total = await ledgerCount(USER_FIRST, "achievement");
  await readAchievements(USER_FIRST);
  await readAchievements(USER_FIRST);

  assert.equal(await ledgerCount(USER_FIRST, "achievement"), total);
  const rows = await db.query<{ source: string; xp: number }>(
    "select source, xp from public.rank_xp_ledger where user_id = $1",
    [USER_FIRST],
  );
  // Both rows share one transaction timestamp, so the source set is compared
  // rather than a row order.
  assert.deepEqual(
    rows.rows.map((row) => row.source).sort(),
    ["achievement", "task_completion"],
    "one task award and one achievement award, with no cascade loop",
  );
});

// ---------------------------------------------------------------------------
// Equipping
// ---------------------------------------------------------------------------

test("equip: a user equips and unequips only their own cosmetics", async () => {
  await completeFirstTask(USER_EQUIP);
  const overview = await readAchievements(USER_EQUIP);
  const unlock = overview.unlocks[0]!;
  assert.equal(unlock.type, "badge");

  const equipped = await asUser(USER_EQUIP, (tx) =>
    equipRankUnlockLocal(tx, unlock.id, "badge"),
  );
  assert.equal(equipped.equipped.badgeId, unlock.id);
  assert.equal(equipped.equipped.titleId, null);

  const identity = await asUser(USER_EQUIP, (tx) =>
    loadRankEquippedIdentityLocal(tx, USER_EQUIP),
  );
  assert.equal(identity.badge?.title, unlock.title);
  assert.equal(identity.title, null);

  const unequipped = await asUser(USER_EQUIP, (tx) =>
    equipRankUnlockLocal(tx, null, "badge"),
  );
  assert.equal(unequipped.equipped.badgeId, null);

  // A badge cannot be put in the title slot.
  await assert.rejects(
    () => asUser(USER_EQUIP, (tx) => equipRankUnlockLocal(tx, unlock.id, "title")),
    (error: unknown) => /unlock_not_owned|only accepts an owned title/i.test(String((error as Error).message)),
  );

  // Another user cannot equip it, nor even see it.
  await assert.rejects(
    () => asUser(USER_OTHER, (tx) => equipRankUnlockLocal(tx, unlock.id, "badge")),
    (error: unknown) => /unlock_not_owned/i.test(String((error as Error).message)),
  );

  const foreign = await asUser(USER_OTHER, async (tx) => {
    const res = await tx.query<{ n: number }>(
      "select count(*)::int as n from public.rank_user_unlocks where user_id = $1",
      [USER_EQUIP],
    );
    const achievements = await tx.query<{ n: number }>(
      "select count(*)::int as n from public.rank_user_achievements where user_id = $1",
      [USER_EQUIP],
    );
    return { unlocks: res.rows[0]!.n, achievements: achievements.rows[0]!.n };
  });
  assert.deepEqual(foreign, { unlocks: 0, achievements: 0 });
});

test("equip: a random unlock id cannot mint ownership", async () => {
  await assert.rejects(
    () =>
      asUser(USER_EQUIP, (tx) =>
        equipRankUnlockLocal(tx, "00000000-0000-4000-8000-000000000123", "badge"),
      ),
    (error: unknown) => /unlock_not_owned/i.test(String((error as Error).message)),
  );
});

test("security: clients cannot write achievements, unlocks or cosmetics", async () => {
  const achievement = await achievementRow(USER_EQUIP, "first-step");
  const unlock = await asUser(USER_EQUIP, async (tx) => {
    const res = await tx.query<{ id: string }>(
      "select id from public.rank_user_unlocks where user_id = $1 limit 1",
      [USER_EQUIP],
    );
    return res.rows[0]!.id;
  });

  const statements: { sql: string; params: unknown[] }[] = [
    {
      sql: `insert into public.rank_user_achievements
              (user_id, definition_id, scope, scope_key, title_en, title_vi,
               description_en, description_vi, progress, target, xp_reward)
            select $1, id, 'lifetime', 'lifetime', 'Forged', 'Forged', 'Forged', 'Forged', 999, 1, 500
              from public.rank_achievement_definitions limit 1`,
      params: [USER_EQUIP],
    },
    {
      sql: "update public.rank_user_achievements set xp_granted = 5000 where user_id = $1",
      params: [USER_EQUIP],
    },
    {
      sql: "delete from public.rank_user_achievements where user_id = $1",
      params: [USER_EQUIP],
    },
    {
      sql: `insert into public.rank_user_unlocks (user_id, definition_id, achievement_id, unlock_type)
            select $1, d.id, $2, d.type
              from public.rank_unlock_definitions d where d.is_active limit 1`,
      params: [USER_EQUIP, achievement[0]!.id],
    },
    {
      sql: "delete from public.rank_user_unlocks where user_id = $1",
      params: [USER_EQUIP],
    },
    {
      sql: `insert into public.rank_profile_cosmetics (user_id, equipped_badge_id)
            values ($1, $2)`,
      params: [USER_EQUIP, unlock],
    },
    {
      sql: "update public.rank_profile_cosmetics set equipped_title_id = $2 where user_id = $1",
      params: [USER_EQUIP, unlock],
    },
  ];

  for (const statement of statements) {
    await assert.rejects(
      () => asUser(USER_EQUIP, (tx) => tx.query(statement.sql, statement.params)),
      (error: unknown) =>
        /permission denied|backend only|invalid_input/i.test(String((error as Error).message)),
      `expected ${statement.sql.slice(0, 48)}… to be rejected`,
    );
  }
});

test("security: the evaluator and its helpers are internal", async () => {
  await assert.rejects(
    () =>
      asUser(USER_EQUIP, (tx) =>
        tx.query("select public.fn_rank_evaluate_achievements($1)", [USER_EQUIP]),
      ),
    (error: unknown) => /permission denied/i.test(String((error as Error).message)),
  );

  // A trigger function cannot be called directly at all (no arguments).
  await assert.rejects(
    () => asUser(USER_EQUIP, (tx) => tx.query("select public.fn_rank_achievement_checkpoint()")),
    (error: unknown) => /permission denied|trigger function/i.test(String((error as Error).message)),
  );
});

test("security: RPCs take no user id and are closed to anon", async () => {
  await assert.rejects(
    () =>
      asUser(USER_EQUIP, (tx) =>
        tx.query("select public.rpc_get_rank_achievements($1)", [USER_OTHER]),
      ),
    (error: unknown) => /does not exist/i.test(String((error as Error).message)),
  );

  await assert.rejects(
    () =>
      asUser(USER_EQUIP, (tx) =>
        tx.query("select public.rpc_equip_rank_unlock($1, $2, $3)", [
          null,
          "badge",
          USER_OTHER,
        ]),
      ),
    (error: unknown) => /does not exist/i.test(String((error as Error).message)),
  );

  await db.exec("reset role; set role anon;");
  try {
    await assert.rejects(
      () => db.query("select public.rpc_get_rank_achievements()"),
      (error: unknown) => /permission denied/i.test(String((error as Error).message)),
    );
    await assert.rejects(
      () => db.query("select public.rpc_equip_rank_unlock(null, 'badge')"),
      (error: unknown) => /permission denied/i.test(String((error as Error).message)),
    );
  } finally {
    await db.exec("reset role");
  }
});

test("security: achievements never touch the reward wallet", async () => {
  const before = await db.query<{ n: number }>("select count(*)::int as n from public.reward_ledger");
  await readAchievements(USER_EQUIP);
  await readAchievements(USER_FIRST);
  const after = await db.query<{ n: number }>("select count(*)::int as n from public.reward_ledger");
  assert.equal(after.rows[0]!.n, before.rows[0]!.n);
});

// ---------------------------------------------------------------------------
// Contract mapping
// ---------------------------------------------------------------------------

function definitionPayload(overrides: Record<string, unknown> = {}) {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    key: "first-step",
    category: "productivity",
    title: "First Step",
    titleVi: "Bước đầu tiên",
    description: "Complete your first plan task.",
    descriptionVi: "Hoàn thành nhiệm vụ đầu tiên.",
    domain: null,
    scope: "lifetime",
    conditionType: "tasks_completed",
    target: 1,
    xpReward: 20,
    tier: null,
    sortOrder: 10,
    ...overrides,
  };
}

function achievementPayload(overrides: Record<string, unknown> = {}) {
  return {
    definition: definitionPayload(),
    progress: {
      definitionId: "11111111-1111-4111-8111-111111111111",
      status: "unlocked",
      progress: 1,
      target: 1,
      unlockedAt: "2026-12-04T10:00:00+00:00",
      xpReward: 20,
      xpGranted: 20,
    },
    unlock: {
      id: "22222222-2222-4222-8222-222222222222",
      definitionId: "33333333-3333-4333-8333-333333333333",
      key: "first-spark",
      type: "badge",
      title: "First Spark",
      titleVi: "Tia lửa đầu",
      description: "A badge for the very first completed task.",
      descriptionVi: "Huy hiệu cho nhiệm vụ đầu tiên.",
      rarity: "common",
      icon: "✦",
      color: "#c2452d",
      unlockedAt: "2026-12-04T10:00:00+00:00",
    },
    ...overrides,
  };
}

function overviewPayload(overrides: Record<string, unknown> = {}) {
  return {
    seasonId: "99999999-9999-4999-8999-999999999999",
    timezone: "Asia/Ho_Chi_Minh",
    unlockedCount: 1,
    totalCount: 1,
    completionPercent: 100,
    achievements: [achievementPayload()],
    recent: [achievementPayload()],
    unlocks: [
      {
        id: "22222222-2222-4222-8222-222222222222",
        definitionId: "33333333-3333-4333-8333-333333333333",
        key: "first-spark",
        type: "badge",
        title: "First Spark",
        titleVi: "Tia lửa đầu",
        description: "A badge.",
        descriptionVi: "Một huy hiệu.",
        rarity: "common",
        icon: "✦",
        color: "#c2452d",
        unlockedAt: "2026-12-04T10:00:00+00:00",
      },
    ],
    equipped: { badgeId: "22222222-2222-4222-8222-222222222222", titleId: null },
    dailyXp: "35",
    dailyCap: 120,
    updatedAt: "2026-12-04T10:00:00+00:00",
    userId: "spoofed-user-id",
    ...overrides,
  };
}

test("mapping: a well-formed payload maps onto the contracts", () => {
  const overview = mapRankAchievementOverview(overviewPayload(), USER_EQUIP);

  assert.equal(overview.userId, USER_EQUIP, "identity comes from the session");
  assert.equal(overview.unlockedCount, 1);
  assert.equal(overview.achievements.length, 1);
  assert.equal(overview.achievements[0]!.definition.titleVi, "Bước đầu tiên");
  assert.equal(overview.achievements[0]!.progress.xpGranted, 20);
  assert.equal(overview.achievements[0]!.unlock?.rarity, "common");
  assert.equal(overview.equipped.badgeId, "22222222-2222-4222-8222-222222222222");
  assert.equal(overview.dailyXp, 35);

  const equip = mapRankEquipResult({
    slot: "title",
    badgeId: null,
    titleId: "22222222-2222-4222-8222-222222222222",
    updatedAt: "2026-12-04T10:00:00+00:00",
  });
  assert.equal(equip.slot, "title");
  assert.equal(equip.equipped.titleId, "22222222-2222-4222-8222-222222222222");

  const identity = mapRankEquippedIdentity({
    badge: { title: "First Spark", titleVi: "Tia lửa đầu", icon: "✦", color: "#c2452d" },
    title: null,
  });
  assert.equal(identity.badge?.title, "First Spark");
  assert.equal(identity.title, null);
});

test("mapping: malformed payloads throw instead of fabricating state", () => {
  assert.throws(() => mapRankAchievementOverview(null, USER_EQUIP), /not an object/);

  assert.throws(
    () =>
      mapRankAchievementOverview(
        overviewPayload({ achievements: [achievementPayload({ progress: { status: "unlocked" } })] }),
        USER_EQUIP,
      ),
    /Invalid rank achievement data/,
  );

  assert.throws(
    () =>
      mapRankAchievementOverview(
        overviewPayload({
          achievements: [
            achievementPayload({
              definition: definitionPayload({ conditionType: "gaming" }),
            }),
          ],
        }),
        USER_EQUIP,
      ),
    /conditionType/,
  );

  assert.throws(
    () =>
      mapRankAchievementOverview(
        overviewPayload({
          achievements: [
            achievementPayload({ definition: definitionPayload({ scope: "weekly" }) }),
          ],
        }),
        USER_EQUIP,
      ),
    /scope/,
  );

  assert.throws(
    () => mapRankAchievementOverview(overviewPayload({ totalCount: 5 }), USER_EQUIP),
    /lists 1 achievements but reports 5/,
  );

  assert.throws(
    () =>
      mapRankAchievementOverview(
        overviewPayload({ equipped: { badgeId: "44444444-4444-4444-8444-444444444444", titleId: null } }),
        USER_EQUIP,
      ),
    /not in the inventory/,
  );

  assert.throws(
    () =>
      mapRankAchievementOverview(
        overviewPayload({
          achievements: [
            achievementPayload({
              unlock: { ...achievementPayload().unlock, type: "crown" },
            }),
          ],
          recent: [],
        }),
        USER_EQUIP,
      ),
    /type/,
  );

  assert.throws(() => mapRankEquipResult({ slot: "hat" }), /slot/);
  assert.throws(() => mapRankEquippedIdentity("nope"), /not an object/);
});

// ---------------------------------------------------------------------------
// Net XP conditions (Phase 7, migration 0027)
// ---------------------------------------------------------------------------
// Rank is derived from `SUM(xp)` including negative adjustments. Achievement
// conditions used to filter `xp > 0`, so a refunded ledger could show a lower
// tier in the dashboard while still unlocking a tier achievement. These four
// regressions pin the shared rule.

/** Net and gross ledger totals under RLS, for the same rows the evaluator reads. */
async function ledgerTotals(
  userId: string,
  seasonId: string | null,
  domain: string | null,
): Promise<{ net: number; gross: number }> {
  return asUser(userId, async (tx) => {
    const res = await tx.query<{ net: number; gross: number }>(
      `select coalesce(sum(xp), 0)::int as net,
              coalesce(sum(xp) filter (where xp > 0), 0)::int as gross
         from public.rank_xp_ledger
        where user_id = $1
          and ($2::uuid is null or season_id = $2::uuid)
          and ($3::text is null or domain = $3::text)`,
      [userId, seasonId, domain],
    );
    return res.rows[0]!;
  });
}

test("net XP: +2,200 with a -300 adjustment stays below Diamond", async () => {
  const seasonId = await ensureSeasonId(USER_NET_SEASON);
  await seedLedgerXp(USER_NET_SEASON, seasonId, 2200, "career");
  await seedLedgerXp(USER_NET_SEASON, seasonId, -300, "career");

  const totals = await ledgerTotals(USER_NET_SEASON, seasonId, null);
  assert.equal(totals.net, 1900);
  assert.equal(totals.gross, 2200, "gross positive XP is 2,200 and must not be used");

  const overview = await readAchievements(USER_NET_SEASON);
  const diamond = overview.achievements.find((entry) => entry.definition.key === "diamond-path")!;
  assert.equal(diamond.progress.status, "locked", "1,900 net season XP is not Diamond");
  assert.equal(diamond.progress.progress, null);
});

test("net XP: +2,400 with a -200 adjustment unlocks Diamond at 2,200 net", async () => {
  const seasonId = await ensureSeasonId(USER_NET_GAIN);
  await seedLedgerXp(USER_NET_GAIN, seasonId, 2400, "career");
  await seedLedgerXp(USER_NET_GAIN, seasonId, -200, "career");

  const totals = await ledgerTotals(USER_NET_GAIN, seasonId, null);
  assert.equal(totals.net, 2200);

  const overview = await readAchievements(USER_NET_GAIN);
  const diamond = overview.achievements.find((entry) => entry.definition.key === "diamond-path")!;
  assert.equal(diamond.progress.status, "unlocked");
  assert.equal(diamond.progress.progress, 2100, "the snapshot is the tier threshold");
  assert.ok(diamond.unlock, "the cosmetic is granted with the unlock");

  const grandmaster = overview.achievements.find(
    (entry) => entry.definition.key === "grandmaster",
  )!;
  assert.equal(grandmaster.progress.status, "locked");
});

test("net XP: a domain achievement needs net domain XP, not gross", async () => {
  const seasonId = await ensureSeasonId(USER_NET_DOMAIN);
  await seedLedgerXp(USER_NET_DOMAIN, seasonId, 600, "knowledge");
  await seedLedgerXp(USER_NET_DOMAIN, seasonId, -150, "knowledge");

  const totals = await ledgerTotals(USER_NET_DOMAIN, seasonId, "knowledge");
  assert.equal(totals.net, 450);
  assert.equal(totals.gross, 600, "gross Knowledge XP already passed the 500 target");

  const locked = await readAchievements(USER_NET_DOMAIN);
  const before = locked.achievements.find(
    (entry) => entry.definition.key === "knowledge-seeker",
  )!;
  assert.equal(before.progress.status, "locked", "450 net Knowledge XP is short of 500");

  await seedLedgerXp(USER_NET_DOMAIN, seasonId, 100, "knowledge");
  const unlocked = await readAchievements(USER_NET_DOMAIN);
  const after = unlocked.achievements.find(
    (entry) => entry.definition.key === "knowledge-seeker",
  )!;
  assert.equal(after.progress.status, "unlocked");
  assert.equal(after.progress.progress, 500);
  assert.equal(after.unlock?.type, "badge");
});

test("net XP: lifetime XP spans seasons and is net across them", async () => {
  const seasonOne = await ensureSeasonId(USER_NET_LIFETIME);
  await seedLedgerXp(USER_NET_LIFETIME, seasonOne, 600, "knowledge");

  // Close the season before any read, so the gross 600 can never unlock the
  // lifetime badge on the way through.
  await asWriter(async () => {
    await db.query(
      "update public.rank_seasons set ends_at = now() - interval '1 second' where id = $1",
      [seasonOne],
    );
  });
  const seasonTwo = await ensureSeasonId(USER_NET_LIFETIME);
  assert.notEqual(seasonTwo, seasonOne);
  await seedLedgerXp(USER_NET_LIFETIME, seasonTwo, -400, "knowledge");

  const lifetime = await ledgerTotals(USER_NET_LIFETIME, null, "knowledge");
  assert.equal(lifetime.net, 200);
  assert.equal(lifetime.gross, 600);

  const thisSeason = await ledgerTotals(USER_NET_LIFETIME, seasonTwo, "knowledge");
  assert.equal(thisSeason.net, -400, "the refund landed in the new season only");

  const overview = await readAchievements(USER_NET_LIFETIME);
  const seeker = overview.achievements.find(
    (entry) => entry.definition.key === "knowledge-seeker",
  )!;
  assert.equal(seeker.progress.status, "locked", "200 net lifetime XP is short of 500");
});

test("net XP: a negative adjustment never revokes an earned achievement", async () => {
  const before = await readAchievements(USER_NET_GAIN);
  const diamondBefore = before.achievements.find(
    (entry) => entry.definition.key === "diamond-path",
  )!;
  assert.equal(diamondBefore.progress.status, "unlocked");

  const seasonId = before.seasonId;
  await seedLedgerXp(USER_NET_GAIN, seasonId, -500, "career");

  const after = await readAchievements(USER_NET_GAIN);
  const diamondAfter = after.achievements.find(
    (entry) => entry.definition.key === "diamond-path",
  )!;
  assert.equal(diamondAfter.progress.status, "unlocked", "achievements are permanent");
  assert.equal(
    diamondAfter.progress.unlockedAt,
    diamondBefore.progress.unlockedAt,
    "the original unlock record is untouched",
  );
  assert.equal((await achievementRow(USER_NET_GAIN, "diamond-path")).length, 1);

  const unlocks = await asUser(USER_NET_GAIN, async (tx) => {
    const res = await tx.query<{ n: number }>(
      `select count(*)::int as n
         from public.rank_user_unlocks u
         join public.rank_unlock_definitions d on d.id = u.definition_id
        where u.user_id = $1 and d.key = 'diamond-shard'`,
      [USER_NET_GAIN],
    );
    return res.rows[0]!.n;
  });
  assert.equal(unlocks, 1, "the cosmetic stays owned");
});

test("diagnostics: getRankAchievementOverview failure logs step attribution without degrading to empty catalog", async () => {
  const logs: string[] = [];
  const rpcError = createRankRpcError({
    message: "relation public.rank_achievement_definitions does not exist",
    code: "42P01",
    hint: "Apply Supabase rank migrations 0022-0029",
  });

  await assert.rejects(
    () =>
      loadRankWithDiagnostics(
        "/rank",
        "supabase",
        {
          getRankOverview: async () => ({ seasonXp: 0 }),
          getRankChallengeOverview: async () => ({ daily: [] }),
          getRankAchievementOverview: async () => {
            throw rpcError;
          },
          getV2Settings: async () => ({ language: "vi" }),
        },
        (line) => logs.push(line),
      ),
    (err: unknown) => err === rpcError,
  );

  assert.equal(logs.length, 1);
  const parsed = JSON.parse(logs[0]!) as Record<string, unknown>;
  assert.equal(parsed.step, "getRankAchievementOverview");
  assert.equal(parsed.errorCode, "42P01");
  assert.equal(parsed.errorHint, "Apply Supabase rank migrations 0022-0029");
});
