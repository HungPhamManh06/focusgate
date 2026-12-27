import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { after, before, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { applyLocalMigrations } from "../lib/db/migrations.ts";
import { loadRankChallengesLocal } from "../lib/data/rank-challenges-local.ts";
import {
  equipRankUnlockLocal,
  loadRankAchievementsLocal,
  loadRankEquippedIdentityLocal,
} from "../lib/data/rank-achievements-local.ts";
import { loadRankOverviewLocal } from "../lib/data/rank-local.ts";
import {
  RANK_DAILY_XP_CAP,
  RANK_TIERS,
  getRankTierConfig,
} from "../lib/domain/rank-config.ts";
import { formatDate } from "../lib/data/format.ts";
import { loadRankWithDiagnostics } from "../lib/data/rank-diagnostics.ts";
import type { RankQuest } from "@focusgate/shared-contracts";

/**
 * LIFE RANK end-to-end integration (Phase 7).
 *
 * Unlike the per-feature suites, this file drives whole journeys against the
 * real migrations: a brand-new account → task → XP → quest → achievement →
 * cosmetic; a focus session → XP → quest → boss → achievement; quest completion,
 * expiry and season rollover; multi-account RLS; the shared daily cap; and the
 * read-path round-trip budget.
 *
 * Every client call runs inside an `authenticated` transaction with
 * `request.jwt.claim.sub` set — the same context `withUser()` provides in the
 * app — so RLS and the SECURITY DEFINER RPCs are exercised, not bypassed.
 *
 * LIMITATION: PGlite has a single connection. Multi-connection races (two awards
 * at once, two concurrent assignments) cannot be proven here; they are covered
 * by `scripts/verify-rank-concurrency.mjs`, which runs on a real PostgreSQL
 * staging database and reports NOT RUN when no credentials are configured.
 */

const REPO_ROOT = path.resolve(process.cwd(), "../..");
const MIGRATIONS_DIR = path.join(REPO_ROOT, "supabase", "migrations");
const BOOTSTRAP_SQL = path.join(process.cwd(), "lib", "db", "local", "bootstrap.sql");

const user = (suffix: string) => `52000000-0000-4000-8000-0000000000${suffix}`;

const U_JOURNEY = user("01");
const U_FOCUS = user("02");
const U_QUEST_DAILY = user("03");
const U_QUEST_WEEKLY = user("04");
const U_QUEST_EXPIRY = user("05");
const U_CAP = user("06");
const U_TIERS = user("07");
const U_SECURITY_A = user("08");
const U_SECURITY_B = user("09");
const U_PERF = user("0a");
const U_BAD_TZ = user("0b");
const U_FEEDBACK_MUST = user("0c");
const U_FEEDBACK_SHOULD = user("0d");
const U_FEEDBACK_BONUS = user("0e");
const U_FEEDBACK_REPEAT = user("0f");
const U_FEEDBACK_CAP = user("10");

const ALL_USERS = [
  U_JOURNEY,
  U_FOCUS,
  U_QUEST_DAILY,
  U_QUEST_WEEKLY,
  U_QUEST_EXPIRY,
  U_CAP,
  U_TIERS,
  U_SECURITY_A,
  U_SECURITY_B,
  U_PERF,
  U_BAD_TZ,
  U_FEEDBACK_MUST,
  U_FEEDBACK_SHOULD,
  U_FEEDBACK_BONUS,
  U_FEEDBACK_REPEAT,
  U_FEEDBACK_CAP,
];

let db: PGlite;
let clientCounter = 0;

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

/** Superuser bypass, used only for fixtures the product writes elsewhere. */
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

const readOverview = (userId: string) =>
  asUser(userId, (tx) => loadRankOverviewLocal(tx, userId));
const readChallenges = (userId: string) =>
  asUser(userId, (tx) => loadRankChallengesLocal(tx, userId));
const readAchievements = (userId: string) =>
  asUser(userId, (tx) => loadRankAchievementsLocal(tx, userId));
const readIdentity = (userId: string) =>
  asUser(userId, (tx) => loadRankEquippedIdentityLocal(tx, userId));

/** The caller's active season id, through the public RPC. */
async function ensureSeasonId(userId: string): Promise<string> {
  return asUser(userId, async (tx) => {
    const res = await tx.query<{ res: { seasonId: string } }>(
      "select public.rpc_ensure_current_rank_season() as res",
    );
    return res.rows[0]!.res.seasonId;
  });
}

/** A plan for the user's current date, reused across calls. */
async function ensurePlanId(userId: string): Promise<string> {
  return asUser(userId, async (tx) => {
    const existing = await tx.query<{ id: string }>(
      "select id from public.daily_plans where user_id = $1 and plan_date = current_date",
      [userId],
    );
    if (existing.rows[0]) return existing.rows[0].id;
    const plan = await tx.query<{ id: string }>(
      `insert into public.daily_plans (user_id, plan_date, status)
       values ($1, current_date, 'draft') returning id`,
      [userId],
    );
    return plan.rows[0]!.id;
  });
}

async function ensureDeviceId(userId: string): Promise<string> {
  return asUser(userId, async (tx) => {
    const device = await tx.query<{ id: string }>(
      `insert into public.devices (user_id, name, platform)
       values ($1, 'rank-integration-device', 'web')
       on conflict (user_id, name) do update set platform = 'web'
       returning id`,
      [userId],
    );
    return device.rows[0]!.id;
  });
}

/** Creates a task plus its daily plan task in one domain. */
async function createPlanTask(
  userId: string,
  domain: string,
  kind: "must_do" | "should_do" | "bonus" = "must_do",
): Promise<{ taskId: string; planTaskId: string; planId: string }> {
  const planId = await ensurePlanId(userId);
  return asUser(userId, async (tx) => {
    const task = await tx.query<{ id: string }>(
      `insert into public.tasks
         (user_id, title, category, kind, priority, estimated_minutes,
          required_focus_minutes, rank_domain)
       values ($1, 'Integration task', 'other', $2::public.task_kind, 'medium', 30, 0, $3)
       returning id`,
      [userId, kind, domain],
    );
    const planTask = await tx.query<{ id: string }>(
      `insert into public.daily_plan_tasks (plan_id, task_id, user_id, kind)
       values ($1, $2, $3, $4::public.task_kind) returning id`,
      [planId, task.rows[0]!.id, userId, kind],
    );
    return {
      taskId: task.rows[0]!.id,
      planTaskId: planTask.rows[0]!.id,
      planId,
    };
  });
}

async function completeTask(userId: string, planTaskId: string): Promise<void> {
  await asUser(userId, (tx) =>
    tx.query("update public.daily_plan_tasks set completed_at = now() where id = $1", [
      planTaskId,
    ]),
  );
}

async function completeTasks(userId: string, domain: string, count: number): Promise<void> {
  for (let index = 0; index < count; index += 1) {
    const { planTaskId } = await createPlanTask(userId, domain);
    await completeTask(userId, planTaskId);
  }
}

interface SessionResult {
  sessionId: string;
  actualMinutes: number;
  creditedMinutes: number;
  isValid: boolean;
  idempotent: boolean;
}

/**
 * Starts a session through the production RPC, moves the session's start time
 * back so it has real elapsed minutes, then completes it through the RPC.
 * `taskId: null` starts an unlinked session, which uses the personal domain for
 * focus XP and Season Boss damage.
 */
async function runSession(
  userId: string,
  options: {
    plannedMinutes: number;
    elapsedMinutes: number;
    taskId?: string | null;
    planId?: string | null;
    complete?: boolean;
    cancelInstead?: boolean;
  },
): Promise<SessionResult> {
  const deviceId = await ensureDeviceId(userId);
  clientCounter += 1;
  const clientId = `rank-integration-${clientCounter}`;

  const sessionId = await asUser(userId, async (tx) => {
    const started = await tx.query<{ res: { sessionId: string } }>(
      `select public.rpc_start_focus_session(
         $1, $2, $3, 'custom'::public.focus_mode, $4, $5
       ) as res`,
      [deviceId, clientId, options.plannedMinutes, options.taskId ?? null, options.planId ?? null],
    );
    return started.rows[0]!.res.sessionId;
  });

  await asWriter(() =>
    db.query(
      `update public.focus_sessions
          set started_at = now() - ($2::text || ' minutes')::interval - interval '5 seconds'
        where id = $1`,
      [sessionId, options.elapsedMinutes],
    ),
  );

  if (options.cancelInstead) {
    await asUser(userId, (tx) =>
      tx.query("select public.rpc_cancel_focus_session($1)", [sessionId]),
    );
    return {
      sessionId,
      actualMinutes: 0,
      creditedMinutes: 0,
      isValid: false,
      idempotent: false,
    };
  }

  if (options.complete === false) {
    return { sessionId, actualMinutes: 0, creditedMinutes: 0, isValid: false, idempotent: false };
  }

  const result = await asUser(userId, async (tx) => {
    const completed = await tx.query<{ res: SessionResult & Record<string, unknown> }>(
      "select public.rpc_complete_focus_session($1) as res",
      [sessionId],
    );
    return completed.rows[0]!.res;
  });

  return {
    sessionId,
    actualMinutes: result.actualMinutes,
    creditedMinutes: result.creditedMinutes,
    isValid: result.isValid,
    idempotent: result.idempotent,
  };
}

async function ledgerRows(userId: string, source?: string) {
  return asWriter(async () => {
    const res = await db.query<{
      source: string;
      xp: number;
      domain: string;
      source_id: string | null;
      earned_on: string;
    }>(
      `select source, xp, domain, source_id, earned_on::text as earned_on
         from public.rank_xp_ledger where user_id = $1
        ${source ? "and source = $2" : ""}
        order by created_at, id`,
      source ? [userId, source] : [userId],
    );
    return res.rows;
  });
}

const positiveToday = async (userId: string) =>
  asWriter(async () => {
    const res = await db.query<{ total: number; rows: number }>(
      `select coalesce(sum(xp), 0)::int as total, count(*)::int as rows
         from public.rank_xp_ledger
        where user_id = $1
          and xp > 0
          and earned_on = (now() at time zone 'UTC')::date`,
      [userId],
    );
    return res.rows[0]!;
  });

async function seedLedgerXp(
  userId: string,
  seasonId: string,
  xp: number,
  domain = "personal",
  earnedDaysAgo = 1,
): Promise<void> {
  clientCounter += 1;
  await asWriter(() =>
    db.query(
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
        `integration-seed-${String(clientCounter).padStart(6, "0")}`,
        earnedDaysAgo,
      ],
    ),
  );
}

/** Drives one active quest to its target using only verified events. */
async function driveQuest(userId: string, quest: RankQuest): Promise<void> {
  if (quest.metric === "tasks_completed") {
    await completeTasks(userId, quest.domain, quest.target);
    return;
  }
  if (quest.metric === "focus_minutes") {
    const { taskId, planId } = await createPlanTask(userId, quest.domain);
    await runSession(userId, {
      plannedMinutes: quest.target,
      elapsedMinutes: quest.target,
      taskId,
      planId,
    });
    return;
  }
  if (quest.metric === "sessions") {
    const { taskId, planId } = await createPlanTask(userId, quest.domain);
    for (let index = 0; index < quest.target; index += 1) {
      await runSession(userId, {
        plannedMinutes: 25,
        elapsedMinutes: 25,
        taskId,
        planId,
      });
    }
    return;
  }
  throw new Error(`quest metric ${quest.metric} cannot be driven inside one local day`);
}

function pickDrivable(quests: RankQuest[]): RankQuest {
  const quest = quests.find((entry) => entry.metric !== "days");
  assert.ok(quest, "the catalog always assigns at least one non-day quest");
  return quest;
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
       values ($1, $2, '{"display_name":"Integration"}'::jsonb)`,
      [userId, `${userId}@focusgate.local`],
    );
    await db.query("update public.profiles set timezone = 'UTC' where id = $1", [userId]);
  }
  // A short session must be invalid for the "invalid session" assertions.
  await db.query(
    "update public.user_settings set min_valid_focus_minutes = 5 where user_id = $1",
    [U_FOCUS],
  );
});

after(async () => {
  await db.close();
});

// ---------------------------------------------------------------------------
// B1 — new user journey
// ---------------------------------------------------------------------------

test("journey: a brand-new account has no rank state at all", async () => {
  const counts = await asWriter(async () => {
    const res = await db.query<{ seasons: number; ledger: number; quests: number; achievements: number }>(
      `select
         (select count(*)::int from public.rank_seasons where user_id = $1) as seasons,
         (select count(*)::int from public.rank_xp_ledger where user_id = $1) as ledger,
         (select count(*)::int from public.rank_quests where user_id = $1) as quests,
         (select count(*)::int from public.rank_user_achievements where user_id = $1) as achievements`,
      [U_JOURNEY],
    );
    return res.rows[0]!;
  });

  assert.deepEqual(counts, { seasons: 0, ledger: 0, quests: 0, achievements: 0 });
});

test("journey: the first task pays XP, assigns quests and unlocks First Step before any rank read", async () => {
  const { planTaskId } = await createPlanTask(U_JOURNEY, "knowledge");
  await completeTask(U_JOURNEY, planTaskId);

  // No overview / challenges / achievements read has happened yet.
  const taskRows = await ledgerRows(U_JOURNEY, "task_completion");
  assert.equal(taskRows.length, 1);
  assert.equal(taskRows[0]!.xp, 15, "must_do pays 15");
  assert.equal(taskRows[0]!.domain, "knowledge", "the task domain, not a client value");

  const achievementRows = await ledgerRows(U_JOURNEY, "achievement");
  assert.equal(achievementRows.length, 1);
  assert.equal(achievementRows[0]!.xp, 20, "First Step pays its configured reward");

  const state = await asWriter(async () => {
    const quests = await db.query<{ period: string; status: string }>(
      "select period, status from public.rank_quests where user_id = $1",
      [U_JOURNEY],
    );
    const unlocks = await db.query<{ unlock_type: string; key: string }>(
      `select u.unlock_type, d.key
         from public.rank_user_unlocks u
         join public.rank_unlock_definitions d on d.id = u.definition_id
        where u.user_id = $1`,
      [U_JOURNEY],
    );
    return { quests: quests.rows, unlocks: unlocks.rows };
  });

  assert.equal(state.quests.filter((q) => q.period === "daily").length, 3);
  assert.equal(state.quests.filter((q) => q.period === "weekly").length, 2);
  assert.ok(state.quests.every((q) => q.status === "active"));
  assert.deepEqual(state.unlocks, [{ unlock_type: "badge", key: "first-spark" }]);
});

test("journey: /rank and /rank/achievements read consistent server state and equip both slots", async () => {
  // Only the first task has run; every quest was materialised by that event.
  const [overview, challenges, achievements, identity] = await Promise.all([
    readOverview(U_JOURNEY),
    readChallenges(U_JOURNEY),
    readAchievements(U_JOURNEY),
    readIdentity(U_JOURNEY),
  ]);

  assert.equal(overview.seasonXp, 35, "15 task XP + 20 First Step XP");
  assert.equal(overview.lifetimeXp, 35);
  assert.equal(overview.rank.tier, "iron");
  assert.equal(overview.domains.find((entry) => entry.domain === "knowledge")!.xp, 15);
  assert.equal(overview.domains.length, 5);

  assert.equal(challenges.daily.length, 3);
  assert.equal(challenges.weekly.length, 2);
  assert.equal(challenges.dailyCap, 0);
  assert.equal(challenges.dailyXp, 35);

  assert.equal(achievements.unlockedCount, 1);
  assert.equal(achievements.totalCount, 19);
  assert.equal(achievements.unlocks.length, 1);
  assert.equal(achievements.recent[0]!.definition.key, "first-step");
  assert.equal(achievements.equipped.badgeId, null);
  assert.equal(identity.badge, null);

  const badgeId = achievements.unlocks[0]!.id;
  const equipped = await asUser(U_JOURNEY, (tx) =>
    equipRankUnlockLocal(tx, badgeId, "badge"),
  );
  assert.equal(equipped.equipped.badgeId, badgeId);

  const afterEquip = await readIdentity(U_JOURNEY);
  assert.equal(afterEquip.badge?.title, "First Spark");
  assert.equal(afterEquip.title, null);

  // Reload: the equipped state is persisted, not client state.
  const reloaded = await readAchievements(U_JOURNEY);
  assert.equal(reloaded.equipped.badgeId, badgeId);
  assert.equal(
    reloaded.unlocks.find((unlock) => unlock.id === badgeId)?.type,
    "badge",
  );

  const unequipped = await asUser(U_JOURNEY, (tx) => equipRankUnlockLocal(tx, null, "badge"));
  assert.equal(unequipped.equipped.badgeId, null);
});

// ---------------------------------------------------------------------------
// B2 — focus session journey
// ---------------------------------------------------------------------------

test("journey: a valid linked session pays XP, advances matching quests and damages the boss", async () => {
  const before = await readChallenges(U_FOCUS);
  assert.ok(before.boss, "the read materialises the personal boss");
  const boss = before.boss!;

  // Work in the boss's domain so the same verified events can damage it.
  const { taskId, planId } = await createPlanTask(U_FOCUS, boss.domain);
  const session = await runSession(U_FOCUS, {
    plannedMinutes: 50,
    elapsedMinutes: 50,
    taskId,
    planId,
  });

  assert.equal(session.isValid, true);
  assert.equal(session.creditedMinutes, 50);

  const focusRows = await ledgerRows(U_FOCUS, "focus_session");
  assert.equal(focusRows.length, 1);
  assert.equal(focusRows[0]!.xp, 10, "floor(50 / 25) * 5");
  assert.equal(focusRows[0]!.domain, boss.domain);
  assert.equal(focusRows[0]!.source_id, session.sessionId);

  const after = await readChallenges(U_FOCUS);
  assert.equal(after.boss!.progress, 75, "50 credited minutes in weakness domain deal 1.5x (75) damage");

  for (const quest of [...after.daily, ...after.weekly]) {
    if (quest.domain !== boss.domain) continue;
    if (quest.metric === "focus_minutes") assert.equal(quest.progress, 50);
    if (quest.metric === "sessions") assert.equal(quest.progress, 1);
  }
});

test("journey: a replayed session adds no XP, progress or achievement", async () => {
  const [sessionId] = (await ledgerRows(U_FOCUS, "focus_session")).map((row) => row.source_id);
  const before = await readChallenges(U_FOCUS);
  const ledgersBefore = (await ledgerRows(U_FOCUS)).length;

  const replay = await asUser(U_FOCUS, async (tx) => {
    const completed = await tx.query<{ res: { idempotent: boolean; creditedMinutes: number } }>(
      "select public.rpc_complete_focus_session($1) as res",
      [sessionId],
    );
    return completed.rows[0]!.res;
  });

  assert.equal(replay.idempotent, true);
  assert.equal((await ledgerRows(U_FOCUS)).length, ledgersBefore, "no second ledger row");
  const after = await readChallenges(U_FOCUS);
  assert.equal(after.boss!.progress, before.boss!.progress, "no second damage");
  assert.deepEqual(
    after.daily.map((quest) => quest.progress),
    before.daily.map((quest) => quest.progress),
  );
});

test("journey: invalid and cancelled sessions never count; unlinked sessions earn personal XP and damage the boss as personal focus", async () => {
  const before = await ledgerRows(U_FOCUS);
  const beforeChallenges = await readChallenges(U_FOCUS);

  // Below `min_valid_focus_minutes = 5` for this user.
  const { taskId, planId } = await createPlanTask(U_FOCUS, beforeChallenges.boss!.domain);
  const tooShort = await runSession(U_FOCUS, {
    plannedMinutes: 25,
    elapsedMinutes: 3,
    taskId,
    planId,
  });
  assert.equal(tooShort.isValid, false);
  assert.equal(tooShort.creditedMinutes, 0);

  // Cancelled after real elapsed time.
  const cancelTask = await createPlanTask(U_FOCUS, beforeChallenges.boss!.domain);
  await runSession(U_FOCUS, {
    plannedMinutes: 50,
    elapsedMinutes: 50,
    taskId: cancelTask.taskId,
    planId: cancelTask.planId,
    cancelInstead: true,
  });

  // Valid and long, but not linked to a task: personal-domain focus XP and
  // personal-domain Season Boss damage (1.5x when personal is the weakness).
  const unlinked = await runSession(U_FOCUS, {
    plannedMinutes: 50,
    elapsedMinutes: 50,
    taskId: null,
  });

  const afterRows = await ledgerRows(U_FOCUS);
  assert.equal(afterRows.length, before.length + 1);
  const unlinkedRow = afterRows.find(
    (row) => row.source === "focus_session" && row.source_id === unlinked.sessionId,
  );
  assert.ok(unlinkedRow, "unlinked session writes one focus XP row");
  assert.equal(unlinkedRow!.domain, "personal");
  assert.equal(unlinkedRow!.xp, 10);
  const after = await readChallenges(U_FOCUS);
  const expectedDamage = beforeChallenges.boss!.domain === "personal" ? 75 : 50;
  assert.equal(
    after.boss!.progress,
    beforeChallenges.boss!.progress + expectedDamage,
    "unlinked verified minutes damage the boss as personal focus",
  );
});

// ---------------------------------------------------------------------------
// B3 — quest and boss journey
// ---------------------------------------------------------------------------

test("journey: 1,000 credited minutes unlock Deep Focus, its title, and defeat the boss exactly once", async () => {
  const start = await readChallenges(U_FOCUS);
  const boss = start.boss!;

  const { taskId, planId } = await createPlanTask(U_FOCUS, boss.domain);
  // 50 credited minutes already landed above; 17 × 60 brings the career of
  // verified focus minutes past 1,000 and the boss past 600.
  for (let index = 0; index < 17; index += 1) {
    const session = await runSession(U_FOCUS, {
      plannedMinutes: 60,
      elapsedMinutes: 60,
      taskId,
      planId,
    });
    assert.equal(session.isValid, true);
  }

  const challenges = await readChallenges(U_FOCUS);
  assert.equal(challenges.boss!.status, "defeated");
  assert.equal(challenges.boss!.progress, challenges.boss!.target);
  assert.ok(challenges.boss!.xpGranted >= 0 && challenges.boss!.xpGranted <= 150);

  // The boss reward obeys the same 120 XP day: on a full day the boss is still
  // defeated, but nothing (or only a partial amount) is paid.
  const bossRows = await ledgerRows(U_FOCUS, "boss");
  assert.ok(bossRows.length <= 1, "at most one boss award");
  if (challenges.boss!.xpGranted > 0) {
    assert.equal(bossRows.length, 1);
    assert.equal(bossRows[0]!.xp, challenges.boss!.xpGranted);
  } else {
    assert.equal(bossRows.length, 0, "a fully capped day pays nothing");
  }

  // Reading again never pays the defeat a second time.
  await readChallenges(U_FOCUS);
  assert.equal((await ledgerRows(U_FOCUS, "boss")).length, bossRows.length);

  const achievements = await readAchievements(U_FOCUS);
  const byKey = new Map(achievements.achievements.map((entry) => [entry.definition.key, entry]));
  assert.equal(byKey.get("focused-mind")!.progress.status, "unlocked");
  assert.equal(byKey.get("deep-focus")!.progress.status, "unlocked");
  assert.equal(byKey.get("boss-slayer")!.progress.status, "unlocked");

  const titleUnlock = byKey.get("deep-focus")!.unlock;
  assert.equal(titleUnlock?.type, "title", "Deep Focus grants a title");

  // Daily XP is unlimited (migration 0049): every verified session, boss defeat,
  // and achievement pays its full XP in the same day.
  const today = await positiveToday(U_FOCUS);
  assert.ok(today.total > 0, `expected a positive daily total, got ${today.total}`);
  assert.equal(RANK_DAILY_XP_CAP, 0, "0 means unlimited daily XP");

  const equipped = await asUser(U_FOCUS, (tx) =>
    equipRankUnlockLocal(tx, titleUnlock!.id, "title"),
  );
  assert.equal(equipped.equipped.titleId, titleUnlock!.id);

  const badge = byKey.get("focused-mind")!.unlock!;
  const withBadge = await asUser(U_FOCUS, (tx) =>
    equipRankUnlockLocal(tx, badge.id, "badge"),
  );
  assert.equal(withBadge.equipped.badgeId, badge.id);
  assert.equal(withBadge.equipped.titleId, titleUnlock!.id, "the other slot is preserved");

  const identity = await readIdentity(U_FOCUS);
  assert.equal(identity.title?.title, titleUnlock!.title);
  assert.equal(identity.badge?.title, badge.title);
});

test("journey: a daily quest completes once, pays at most once and never double-counts a source", async () => {
  const initial = await readChallenges(U_QUEST_DAILY);
  const quest = pickDrivable(initial.daily);

  await driveQuest(U_QUEST_DAILY, quest);
  const after = await readChallenges(U_QUEST_DAILY);
  const completed = after.daily.find((entry) => entry.id === quest.id);
  assert.ok(completed);
  assert.equal(completed!.status, "completed");
  assert.equal(completed!.progress, completed!.target);
  assert.ok(completed!.xpGranted <= completed!.xpReward);

  const questRows = await ledgerRows(U_QUEST_DAILY, "quest");
  assert.equal(questRows.length, 1);
  assert.equal(questRows[0]!.source_id, quest.id);

  // Re-running the same verified events cannot raise the progress again.
  await driveQuest(U_QUEST_DAILY, quest);
  const replayed = await readChallenges(U_QUEST_DAILY);
  const stillOne = replayed.daily.find((entry) => entry.id === quest.id)!;
  assert.equal(stillOne.progress, stillOne.target);
  assert.equal((await ledgerRows(U_QUEST_DAILY, "quest")).length, 1);
});

test("journey: a weekly quest completes through the same engine and pays full XP past 120 XP", async () => {
  const initial = await readChallenges(U_QUEST_WEEKLY);

  await completeTasks(U_QUEST_WEEKLY, "personal", 12);
  const busyDay = await positiveToday(U_QUEST_WEEKLY);
  assert.ok(busyDay.total >= 12 * 15);

  const quest = pickDrivable(initial.weekly);
  await driveQuest(U_QUEST_WEEKLY, quest);

  const after = await readChallenges(U_QUEST_WEEKLY);
  const completed = after.weekly.find((entry) => entry.id === quest.id)!;
  assert.equal(completed.status, "completed", "the quest completes");
  assert.equal(completed.xpGranted, completed.xpReward, "pays full quest reward with unlimited daily XP");

  const rows = (await ledgerRows(U_QUEST_WEEKLY, "quest")).filter(
    (row) => row.source_id === quest.id,
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0]!.xp, completed.xpReward);
});

test("journey: an expired quest window closes the batch and its progress never carries", async () => {
  const initial = await readChallenges(U_QUEST_EXPIRY);
  const progressQuest = initial.daily.find((quest) => quest.metric === "tasks_completed");
  if (progressQuest) {
    await completeTasks(U_QUEST_EXPIRY, progressQuest.domain, 1);
  }

  await asWriter(() =>
    db.query(
      "update public.rank_quests set expires_at = now() - interval '1 second' where user_id = $1 and status = 'active'",
      [U_QUEST_EXPIRY],
    ),
  );

  const after = await readChallenges(U_QUEST_EXPIRY);
  assert.deepEqual(after.daily, [], "the finished period is not re-assigned");
  assert.ok(
    after.history.some((quest) => quest.status === "expired"),
    "expired rows stay in history",
  );

  const statuses = await asWriter(async () => {
    const res = await db.query<{ status: string; progress: number }>(
      "select status, progress from public.rank_quests where user_id = $1",
      [U_QUEST_EXPIRY],
    );
    return res.rows;
  });
  assert.ok(statuses.every((row) => row.status === "expired"));
});

test("journey: a season rollover expires quests and the next season starts from zero", async () => {
  const initial = await readChallenges(U_QUEST_EXPIRY);
  const seasonId = initial.seasonId;

  await asWriter(() =>
    db.query("update public.rank_seasons set ends_at = now() - interval '1 second' where id = $1", [
      seasonId,
    ]),
  );

  const rolled = await readChallenges(U_QUEST_EXPIRY);
  assert.notEqual(rolled.seasonId, seasonId);
  assert.equal(rolled.daily.length, 3, "a fresh season gets a fresh batch");
  assert.ok(rolled.daily.every((quest) => quest.progress === 0));
  assert.ok(rolled.daily.every((quest) => quest.status === "active"));
  assert.ok(rolled.weekly.every((quest) => quest.progress === 0));
  assert.ok(rolled.boss, "the new season has its own boss");
  assert.equal(rolled.boss!.progress, 0);

  const seasonCount = await asWriter(async () => {
    const res = await db.query<{ n: number }>(
      "select count(*)::int as n from public.rank_seasons where user_id = $1",
      [U_QUEST_EXPIRY],
    );
    return res.rows[0]!.n;
  });
  assert.equal(seasonCount, 2);
});

// ---------------------------------------------------------------------------
// B5 — XP economy
// ---------------------------------------------------------------------------

test("economy: unlimited daily XP pays full rewards for every completed task and achievement", async () => {
  await completeTasks(U_CAP, "personal", 8);

  const today = await positiveToday(U_CAP);
  const taskRows = await ledgerRows(U_CAP, "task_completion");
  const achievementRows = await ledgerRows(U_CAP, "achievement");

  assert.equal(taskRows.length, 8);
  assert.equal(achievementRows[0]!.xp, 20, "the achievement was paid in full");

  const taskSum = taskRows.reduce((sum, row) => sum + row.xp, 0);
  assert.equal(taskSum, 8 * 15, `every task paid its full 15 XP (${taskSum})`);
  assert.ok(today.total >= 8 * 15 + 20, `daily total includes all tasks + achievements (${today.total})`);
});

test("economy: net season XP maps onto every configured tier threshold", async () => {
  const seasonId = await ensureSeasonId(U_TIERS);
  const start = await readOverview(U_TIERS);
  assert.equal(start.rank.tier, "iron");
  assert.equal(start.seasonXp, 0);

  for (const tier of RANK_TIERS) {
    const current = await readOverview(U_TIERS);
    const delta = tier.minXp - current.seasonXp;
    assert.equal(delta, 0, `seeded exactly at ${tier.tier}`);
    assert.equal(current.rank.tier, tier.tier);
    // Advance to the next threshold with one adjustment row.
    const next = RANK_TIERS[RANK_TIERS.indexOf(tier) + 1];
    if (next) {
      await seedLedgerXp(U_TIERS, seasonId, next.minXp - tier.minXp);
    }
  }

  const maxed = await readOverview(U_TIERS);
  assert.equal(maxed.rank.tier, "challenger");
  assert.equal(maxed.rank.isMaxTier, true);
  assert.equal(getRankTierConfig("challenger").minXp, maxed.seasonXp);
});

test("economy: a negative adjustment lowers season and lifetime XP together", async () => {
  const before = await readOverview(U_JOURNEY);
  const seasonId = await ensureSeasonId(U_JOURNEY);

  await seedLedgerXp(U_JOURNEY, seasonId, -5);

  const after = await readOverview(U_JOURNEY);
  assert.equal(after.seasonXp, before.seasonXp - 5);
  assert.equal(after.lifetimeXp, before.lifetimeXp - 5);
  assert.equal(
    after.domains.reduce((sum, entry) => sum + entry.xp, 0),
    after.seasonXp,
    "domain totals add up to season XP",
  );
});

// ---------------------------------------------------------------------------
// C1 — RLS and direct-write protection
// ---------------------------------------------------------------------------

test("security: two accounts cannot read or use each other's rank state", async () => {
  // Account B has a badge; account A must see none of it.
  const bState = await readAchievements(U_FOCUS);
  assert.ok(bState.unlocks.length > 0);

  const foreign = await asUser(U_SECURITY_A, async (tx) => {
    const achievements = await tx.query<{ n: number }>(
      "select count(*)::int as n from public.rank_user_achievements where user_id = $1",
      [U_FOCUS],
    );
    const unlocks = await tx.query<{ n: number }>(
      "select count(*)::int as n from public.rank_user_unlocks where user_id = $1",
      [U_FOCUS],
    );
    const quests = await tx.query<{ n: number }>(
      "select count(*)::int as n from public.rank_quests where user_id = $1",
      [U_FOCUS],
    );
    const bosses = await tx.query<{ n: number }>(
      "select count(*)::int as n from public.rank_bosses where user_id = $1",
      [U_FOCUS],
    );
    const ledger = await tx.query<{ n: number }>(
      "select count(*)::int as n from public.rank_xp_ledger where user_id = $1",
      [U_FOCUS],
    );
    const catalog = await tx.query<{ n: number }>(
      "select count(*)::int as n from public.rank_unlock_definitions",
    );
    return {
      achievements: achievements.rows[0]!.n,
      unlocks: unlocks.rows[0]!.n,
      quests: quests.rows[0]!.n,
      bosses: bosses.rows[0]!.n,
      ledger: ledger.rows[0]!.n,
      catalog: catalog.rows[0]!.n,
    };
  });

  assert.deepEqual(
    {
      achievements: foreign.achievements,
      unlocks: foreign.unlocks,
      quests: foreign.quests,
      bosses: foreign.bosses,
      ledger: foreign.ledger,
    },
    { achievements: 0, unlocks: 0, quests: 0, bosses: 0, ledger: 0 },
  );
  assert.equal(foreign.catalog, 19, "the catalog is public read-only reference data");

  await assert.rejects(
    () =>
      asUser(U_SECURITY_A, (tx) =>
        equipRankUnlockLocal(tx, bState.unlocks[0]!.id, "badge"),
      ),
    (error: unknown) => /unlock_not_owned/i.test(String((error as Error).message)),
  );

  // A's own equipped row is untouched by the failed attempt.
  const aOwn = await asUser(U_SECURITY_A, async (tx) => {
    const res = await tx.query<{ n: number }>(
      "select count(*)::int as n from public.rank_profile_cosmetics where user_id = $1",
      [U_SECURITY_A],
    );
    return res.rows[0]!.n;
  });
  assert.equal(aOwn, 0);
});

test("security: clients cannot write rank tables, mint XP or call internal RPCs", async () => {
  await readChallenges(U_SECURITY_B);

  const statement = (sql: string, params: unknown[] = []) => ({
    sql,
    params,
  });

  const forbidden = [
    statement(
      `insert into public.rank_quests
         (user_id, template_id, season_id, title_en, title_vi, description_en,
          description_vi, domain, difficulty, metric, target, xp_reward, period,
          period_key, starts_at, expires_at, timezone_snapshot)
       select $1, t.id, s.id, 'Forged', 'Forged', 'Forged', 'Forged', 'personal',
              'easy', 'tasks_completed', 1, 100, 'daily', '2026-01-01',
              now(), now() + interval '1 day', 'UTC'
         from public.rank_quest_templates t,
              public.rank_seasons s
        where s.user_id = $1 limit 1`,
      [U_SECURITY_B],
    ),
    statement("update public.rank_quests set progress = target, status = 'completed' where user_id = $1", [
      U_SECURITY_B,
    ]),
    statement("delete from public.rank_quests where user_id = $1", [U_SECURITY_B]),
    statement("update public.rank_bosses set progress = target where user_id = $1", [U_SECURITY_B]),
    statement(
      "insert into public.rank_xp_ledger (user_id, season_id, domain, xp, source, idempotency_key, earned_on, timezone_snapshot) select $1, id, 'personal', 500, 'adjustment', 'forged-key-0001', current_date, 'UTC' from public.rank_seasons where user_id = $1 limit 1",
      [U_SECURITY_B],
    ),
    statement("update public.rank_profile_cosmetics set equipped_badge_id = null where user_id = $1", [
      U_SECURITY_B,
    ]),
  ];

  for (const entry of forbidden) {
    await assert.rejects(
      () => asUser(U_SECURITY_B, (tx) => tx.query(entry.sql, entry.params)),
      (error: unknown) =>
        /permission denied|backend only|invalid_input/i.test(String((error as Error).message)),
      `expected rejection: ${entry.sql.slice(0, 56)}…`,
    );
  }

  // No RPC accepts a caller-supplied user id or an XP amount.
  await assert.rejects(
    () => asUser(U_SECURITY_B, (tx) => tx.query("select public.fn_rank_award_xp($1, 'personal', 500, 'adjustment', null, 'forged-key-0002', '{}'::jsonb)", [U_SECURITY_B])),
    (error: unknown) => /permission denied/i.test(String((error as Error).message)),
  );
  for (const signature of [
    "select public.rpc_get_rank_challenges($1)",
    "select public.rpc_get_rank_achievements($1)",
    "select public.rpc_equip_rank_unlock($1, $2, $3)",
  ]) {
    await assert.rejects(
      () =>
        asUser(U_SECURITY_B, (tx) =>
          tx.query(signature, [
            U_SECURITY_A,
            "badge",
            U_SECURITY_A,
          ]),
        ),
      (error: unknown) => /does not exist/i.test(String((error as Error).message)),
      `${signature} must not accept a user id`,
    );
  }

  // `anon` cannot reach any rank RPC, including the read-only ones.
  await db.exec("reset role; set role anon;");
  try {
    for (const sql of [
      "select public.rpc_get_rank_challenges()",
      "select public.rpc_get_rank_achievements()",
      "select public.rpc_equip_rank_unlock(null, 'badge')",
      "select public.rpc_get_rank_overview()",
      "select public.rpc_ensure_current_rank_season()",
    ]) {
      await assert.rejects(
        () => db.query(sql),
        (error: unknown) => /permission denied/i.test(String((error as Error).message)),
        `anon must be denied: ${sql}`,
      );
    }
  } finally {
    await db.exec("reset role");
  }
});

// ---------------------------------------------------------------------------
// E — read-path round trips
// ---------------------------------------------------------------------------

/**
 * Wraps the PGlite handle so every statement the data layer issues is counted.
 * Each rank read must be exactly one statement: the RPCs own the joins, so there
 * must be no TypeScript-side N+1 over the catalog or the inventory.
 */
function countingDb() {
  const state = { count: 0 };
  const proxy = {
    query: (...args: unknown[]) => {
      state.count += 1;
      return (db.query as (...inner: unknown[]) => Promise<unknown>)(...args);
    },
    exec: (sql: string) => {
      state.count += 1;
      return db.exec(sql);
    },
  } as unknown as PGlite;
  return { proxy, state };
}

test("performance: each rank read is one round trip and the dashboard stays within four", async () => {
  const reads = {
    overview: (tx: PGlite) =>
      loadRankOverviewLocal(tx, U_PERF).then((value) => {
        assert.ok(value.season);
      }),
    challenges: (tx: PGlite) => loadRankChallengesLocal(tx, U_PERF).then(() => undefined),
    achievements: (tx: PGlite) => loadRankAchievementsLocal(tx, U_PERF).then(() => undefined),
    identity: (tx: PGlite) => loadRankEquippedIdentityLocal(tx, U_PERF).then(() => undefined),
  };

  for (const [name, read] of Object.entries(reads)) {
    const { proxy, state } = countingDb();
    await asUser(U_PERF, (tx) => {
      void tx;
      return read(proxy);
    });
    assert.equal(state.count, 1, `${name} must be exactly one statement`);
  }

  // /rank issues three reads; the app shell adds one identity read.
  const dashboard = countingDb();
  await asUser(U_PERF, async () => {
    await reads.overview(dashboard.proxy);
    await reads.challenges(dashboard.proxy);
    await reads.achievements(dashboard.proxy);
    await reads.identity(dashboard.proxy);
  });
  assert.equal(dashboard.state.count, 4, "/rank stays within four statements");
});

test("regression: full /rank page data sequence succeeds in local PGlite with Asia/Ho_Chi_Minh and safe date formatting", async () => {
  await db.exec("reset role");
  await db.query("update public.profiles set timezone = 'Asia/Ho_Chi_Minh' where id = $1", [
    U_BAD_TZ,
  ]);

  const logs: string[] = [];
  const { overview, challenges, achievements, identity } = await loadRankWithDiagnostics(
    "/rank",
    "local",
    {
      overview: () => readOverview(U_BAD_TZ),
      challenges: () => readChallenges(U_BAD_TZ),
      achievements: () => readAchievements(U_BAD_TZ),
      identity: () => asUser(U_BAD_TZ, (tx) => loadRankEquippedIdentityLocal(tx, U_BAD_TZ)),
    },
    (line) => logs.push(line),
  );

  assert.equal(logs.length, 0);
  assert.equal(overview.season?.timezone, "Asia/Ho_Chi_Minh");
  assert.equal(challenges.timezone, "Asia/Ho_Chi_Minh");
  assert.equal(achievements.timezone, "Asia/Ho_Chi_Minh");
  assert.equal(achievements.totalCount, 19);
  assert.equal(identity.badge, null);
  assert.equal(identity.title, null);
  assert.match(
    formatDate(overview.updatedAt, { day: "numeric", month: "short" }, "Asia/Ho_Chi_Minh", "vi"),
    /\d+/,
  );
  assert.match(
    formatDate(overview.updatedAt, { day: "numeric", month: "short" }, "localtime", "vi"),
    /\d+/,
  );
});

test("regression: new zero-XP user and empty challenges/achievements payloads load cleanly", async () => {
  const result = await loadRankWithDiagnostics("/rank", "local", {
    overview: () => readOverview(U_BAD_TZ),
    challenges: () =>
      Promise.resolve({
        userId: U_BAD_TZ,
        seasonId: "00000000-0000-4000-8000-000000000001",
        timezone: "UTC",
        daily: [],
        weekly: [],
        boss: null,
        history: [],
        dailyXp: 0,
        dailyCap: 120,
        updatedAt: "2026-12-05T00:00:00Z",
      }),
    achievements: () => readAchievements(U_BAD_TZ),
  });

  assert.equal(result.overview.seasonXp, 0);
  assert.equal(result.overview.rank.tier, "iron");
  assert.deepEqual(result.challenges.daily, []);
  assert.deepEqual(result.challenges.weekly, []);
  assert.equal(result.challenges.boss, null);
  assert.equal(result.achievements.unlockedCount, 0);
  assert.deepEqual(result.achievements.recent, []);
});

// ---------------------------------------------------------------------------
// B10 — completion feedback: the toast reports the ledger row, not a guess
// ---------------------------------------------------------------------------

test("feedback: a plan task pays 15 / 10 / 5 by its stored kind", async () => {
  const cases = [
    { userId: U_FEEDBACK_MUST, kind: "must_do" as const, xp: 15 },
    { userId: U_FEEDBACK_SHOULD, kind: "should_do" as const, xp: 10 },
    { userId: U_FEEDBACK_BONUS, kind: "bonus" as const, xp: 5 },
  ];

  for (const item of cases) {
    const { planTaskId } = await createPlanTask(item.userId, "knowledge", item.kind);
    await completeTask(item.userId, planTaskId);

    const rows = (await ledgerRows(item.userId, "task_completion")).filter(
      (row) => row.source_id === planTaskId,
    );
    assert.equal(rows.length, 1, `${item.kind} wrote one ledger row`);
    assert.equal(rows[0]!.xp, item.xp, `${item.kind} pays ${item.xp}`);
  }
});

test("feedback: completing the same plan task twice never adds a second row", async () => {
  const { planTaskId } = await createPlanTask(U_FEEDBACK_REPEAT, "career");
  await completeTask(U_FEEDBACK_REPEAT, planTaskId);

  const first = await ledgerRows(U_FEEDBACK_REPEAT, "task_completion");
  assert.equal(first.length, 1);

  // `trg_rank_task_completion` only fires on NULL -> NOT NULL, so a
  // reopen/re-complete cycle cannot pay twice. This row presence is what the
  // toast reports as "already counted".
  await completeTask(U_FEEDBACK_REPEAT, planTaskId);

  const after = await ledgerRows(U_FEEDBACK_REPEAT, "task_completion");
  assert.equal(after.length, 1);
  assert.equal(after[0]!.xp, first[0]!.xp);
});

test("feedback: completing more tasks past 120 XP still writes task_completion rows under unlimited daily XP", async () => {
  await completeTasks(U_FEEDBACK_CAP, "personal", 8);
  const filled = await positiveToday(U_FEEDBACK_CAP);
  assert.ok(filled.total >= 8 * 15);

  const { planTaskId } = await createPlanTask(U_FEEDBACK_CAP, "personal");
  await completeTask(U_FEEDBACK_CAP, planTaskId);

  const rows = await ledgerRows(U_FEEDBACK_CAP, "task_completion");
  assert.equal(
    rows.some((row) => row.source_id === planTaskId && row.xp === 15),
    true,
    "the 9th task paid its full 15 XP with unlimited daily XP",
  );
  assert.equal((await positiveToday(U_FEEDBACK_CAP)).total, filled.total + 15);
});
