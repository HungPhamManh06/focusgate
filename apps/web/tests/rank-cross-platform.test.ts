import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { after, before, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { parseRankClientSummary } from "@focusgate/shared-contracts";
import { applyLocalMigrations } from "../lib/db/migrations.ts";
import { checkRankDeviceAccessLocal } from "../lib/data/rank-device-access-local.ts";
import {
  equipRankUnlockLocal,
  loadRankAchievementsLocal,
  loadRankEquippedIdentityLocal,
} from "../lib/data/rank-achievements-local.ts";
import { loadRankChallengesLocal } from "../lib/data/rank-challenges-local.ts";
import { loadRankRecentAchievementsLocal } from "../lib/data/rank-client-local.ts";
import { buildRankClientSummary } from "../lib/data/rank-client-summary.ts";
import { loadRankOverviewLocal } from "../lib/data/rank-local.ts";
import { resolveRankApiGuard } from "../lib/domain/rank-native-api.ts";

const REPO_ROOT = path.resolve(process.cwd(), "../..");
const MIGRATIONS_DIR = path.join(REPO_ROOT, "supabase", "migrations");
const BOOTSTRAP_SQL = path.join(process.cwd(), "lib", "db", "local", "bootstrap.sql");

const U_CROSS = "63000000-0000-4000-8000-000000000001";

let db: PGlite;
let androidDeviceId: string;
let windowsDeviceId: string;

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

async function readNativeSummary(userId: string) {
  const overview = await asUser(userId, (tx) => loadRankOverviewLocal(tx, userId));
  const challenges = await asUser(userId, (tx) => loadRankChallengesLocal(tx, userId));
  const identity = await asUser(userId, (tx) => loadRankEquippedIdentityLocal(tx, userId));
  const recentAchievements = await asUser(userId, (tx) => loadRankRecentAchievementsLocal(tx, 5));
  return {
    overview,
    challenges,
    identity,
    recentAchievements,
    summary: buildRankClientSummary({
      overview,
      challenges,
      identity,
      recentAchievements,
    }),
  };
}

before(async () => {
  db = new PGlite();
  await db.exec(await readFile(BOOTSTRAP_SQL, "utf8"));
  await applyLocalMigrations(db, MIGRATIONS_DIR);

  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data)
     values ($1, 'cross@focusgate.local', '{"display_name":"Cross User"}'::jsonb)`,
    [U_CROSS],
  );
  await db.query("update public.profiles set timezone = 'UTC' where id = $1", [U_CROSS]);

  const d1 = await db.query<{ id: string }>(
    `insert into public.devices (user_id, name, platform, status)
     values ($1, 'android-cross', 'android', 'active') returning id`,
    [U_CROSS],
  );
  const d2 = await db.query<{ id: string }>(
    `insert into public.devices (user_id, name, platform, status)
     values ($1, 'windows-cross', 'windows', 'active') returning id`,
    [U_CROSS],
  );
  androidDeviceId = d1.rows[0]!.id;
  windowsDeviceId = d2.rows[0]!.id;
});

after(async () => {
  await db.close();
});

test("cross-platform summary matches Web overview and updates after task completion and equip", async () => {
  const beforeData = await readNativeSummary(U_CROSS);
  const parsedBefore = parseRankClientSummary(beforeData.summary);
  assert.equal(parsedBefore.ok, true);
  assert.equal(beforeData.summary.seasonXp, 0);
  assert.equal(beforeData.summary.tier.tier, beforeData.overview.rank.tier);

  // Complete a task on Web -> triggers authoritative XP + challenge progress + achievement unlock.
  await asUser(U_CROSS, async (tx) => {
    const task = await tx.query<{ id: string }>(
      `insert into public.tasks
         (user_id, title, category, kind, priority, estimated_minutes,
          required_focus_minutes, rank_domain)
       values ($1, 'Ship Cross-Platform Rank', 'work', 'must_do', 'medium', 45, 0, 'career')
       returning id`,
      [U_CROSS],
    );
    const plan = await tx.query<{ id: string }>(
      `insert into public.daily_plans (user_id, plan_date, status)
       values ($1, current_date, 'draft') returning id`,
      [U_CROSS],
    );
    const planTask = await tx.query<{ id: string }>(
      `insert into public.daily_plan_tasks (plan_id, task_id, user_id, kind)
       values ($1, $2, $3, 'must_do') returning id`,
      [plan.rows[0]!.id, task.rows[0]!.id, U_CROSS],
    );
    await tx.query("update public.daily_plan_tasks set completed_at = now() where id = $1", [
      planTask.rows[0]!.id,
    ]);
  });

  // Web achievements evaluation unlocks the first-step cosmetic, and user equips it.
  const achievements = await asUser(U_CROSS, (tx) => loadRankAchievementsLocal(tx, U_CROSS));
  const badgeUnlock = achievements.unlocks.find((u) => u.type === "badge");
  assert.ok(badgeUnlock?.id, "expected a newly unlocked badge cosmetic");
  await asUser(U_CROSS, (tx) => equipRankUnlockLocal(tx, badgeUnlock.id, "badge"));

  // Measure native read summary after mutation.
  const t0 = performance.now();
  const afterData = await readNativeSummary(U_CROSS);
  const readElapsedMs = performance.now() - t0;

  const parsedAfter = parseRankClientSummary(afterData.summary);
  assert.equal(parsedAfter.ok, true);

  // Cross-platform parity checks against authoritative Web state:
  assert.ok(afterData.summary.seasonXp > beforeData.summary.seasonXp);
  assert.equal(afterData.summary.seasonXp, afterData.overview.seasonXp);
  assert.equal(afterData.summary.lifetimeXp, afterData.overview.lifetimeXp);
  assert.equal(afterData.summary.tier.tier, afterData.overview.rank.tier);
  assert.equal(
    afterData.summary.tier.percentToNextTier,
    afterData.overview.rank.percentToNextTier,
  );
  assert.deepEqual(
    afterData.summary.domains.map((d) => ({ domain: d.domain, xp: d.xp, tier: d.tier })),
    afterData.overview.domains.map((d) => ({ domain: d.domain, xp: d.xp, tier: d.tier })),
  );
  assert.equal(
    afterData.summary.challenges.daily.completed,
    afterData.challenges.daily.filter((q) => q.status === "completed").length,
  );
  assert.equal(afterData.summary.boss?.progress, afterData.challenges.boss?.progress ?? null);
  assert.equal(afterData.summary.identity.badge?.title, afterData.identity.badge?.title);
  assert.ok(afterData.summary.recentAchievements.length >= 1);

  // Payload compactness budget (< 8 KB JSON).
  const serializedBytes = Buffer.byteLength(JSON.stringify(afterData.summary), "utf8");
  assert.ok(serializedBytes < 8192, `Expected compact payload < 8KB, got ${serializedBytes}B`);
  console.log(
    `RANK_METRIC cross_platform_bytes=${serializedBytes} pglite_read_ms=${readElapsedMs.toFixed(2)}`,
  );
});

test("revoking one native device blocks only that device while Web and active sibling remain usable", async () => {
  await db.query("update public.devices set status = 'revoked' where id = $1", [androidDeviceId]);

  const androidAccess = await checkRankDeviceAccessLocal(db, U_CROSS, androidDeviceId);
  const windowsAccess = await checkRankDeviceAccessLocal(db, U_CROSS, windowsDeviceId);

  const androidGuard = resolveRankApiGuard({
    authorized: true,
    sessionResolved: true,
    authMode: "bearer",
    deviceId: androidDeviceId,
    deviceAccess: androidAccess,
  });
  const windowsGuard = resolveRankApiGuard({
    authorized: true,
    sessionResolved: true,
    authMode: "bearer",
    deviceId: windowsDeviceId,
    deviceAccess: windowsAccess,
  });

  assert.equal(androidGuard.status, 403);
  assert.equal(windowsGuard.status, 200);

  // Web Rank overview still loads seamlessly for the user.
  const webOverview = await asUser(U_CROSS, (tx) => loadRankOverviewLocal(tx, U_CROSS));
  assert.ok(webOverview.seasonXp > 0);
});

test("shared fixtures: all canonical Rank client fixtures match TypeScript validation", async () => {
  const fixturePath = path.join(
    REPO_ROOT,
    "packages",
    "shared-contracts",
    "fixtures",
    "rank-client-fixtures.json",
  );
  const raw = JSON.parse(await readFile(fixturePath, "utf8")) as {
    fixtures: Array<{ name: string; valid: boolean; payload: unknown }>;
  };
  assert.ok(raw.fixtures.length >= 30);

  const requiredNames = new Set([
    "valid_summary",
    "valid_iso_offset_timestamp",
    "timestamp_missing_timezone",
    "timestamp_date_only",
    "timestamp_nonexistent_date",
    "timestamp_empty",
    "invalid_timestamp",
    "quest_missing_expires_at",
    "missing_quest_expires_at",
    "achievement_invalid_unlocked_at",
    "season_invalid_starts_at",
    "inverted_season_window",
    "invalid_recent_achievement_cosmetic_title_vi",
  ]);
  const actualNames = new Set(raw.fixtures.map((f) => f.name));
  for (const reqName of requiredNames) {
    assert.ok(actualNames.has(reqName), `missing required Phase D fixture '${reqName}'`);
  }

  for (const fixture of raw.fixtures) {
    const parsed = parseRankClientSummary(fixture.payload);
    assert.equal(
      parsed.ok,
      fixture.valid,
      `fixture '${fixture.name}' expected valid=${fixture.valid}, got ${JSON.stringify(parsed)}`,
    );
  }
});
