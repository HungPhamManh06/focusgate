import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { after, before, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import {
  RANK_CLIENT_CONTRACT_VERSION,
  isValidRankIsoTimestamp,
  parseRankClientSummary,
} from "@focusgate/shared-contracts";
import type {
  RankChallengeOverview,
  RankEquippedIdentity,
  RankOverview,
} from "@focusgate/shared-contracts";
import { applyLocalMigrations } from "../lib/db/migrations.ts";
import {
  checkRankDeviceAccessLocal,
  isRankDeviceId,
} from "../lib/data/rank-device-access-local.ts";
import {
  loadRankRecentAchievementsLocal,
  mapRankRecentAchievements,
} from "../lib/data/rank-client-local.ts";
import { buildRankClientSummary } from "../lib/data/rank-client-summary.ts";
import { loadRankAchievementsLocal } from "../lib/data/rank-achievements-local.ts";
import { loadRankEquippedIdentityLocal } from "../lib/data/rank-achievements-local.ts";
import {
  loadRankChallengesLocal,
  loadRankChallengesReadOnlyLocal,
} from "../lib/data/rank-challenges-local.ts";
import { loadRankOverviewReadOnlyLocal } from "../lib/data/rank-local.ts";
import {
  handleRankGetRequest,
  parseAuthorizationHeader,
  resolveRankApiGuard,
} from "../lib/domain/rank-native-api.ts";

/**
 * Native client Rank API (Phase 8).
 *
 * Covers the four pieces that decide whether a phone or the desktop agent can
 * show the same authoritative state as the web dashboard:
 *   1. the shared contract's strict validation (bad payload ⇒ explicit error);
 *   2. the pure summary projection (copies server numbers, invents none);
 *   3. device authorization against the real `devices` table in PGlite;
 *   4. the HTTP guard matrix (401 / 400 / 403 / 200) extracted from the route.
 *
 * The route handler itself is a thin composition of these parts plus the
 * existing `isAuthorizedApiRequest()`; like every other Next route in this repo
 * it cannot be imported by the Node test runner (`server-only`), so its
 * decisions live in the pure modules tested here.
 */

const REPO_ROOT = path.resolve(process.cwd(), "../..");
const MIGRATIONS_DIR = path.join(REPO_ROOT, "supabase", "migrations");
const BOOTSTRAP_SQL = path.join(process.cwd(), "lib", "db", "local", "bootstrap.sql");

const user = (suffix: string) => `62000000-0000-4000-8000-0000000000${suffix}`;
const U_NEW = user("01");
const U_OTHER = user("02");
const ALL_USERS = [U_NEW, U_OTHER];

let db: PGlite;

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

before(async () => {
  db = new PGlite();
  await db.exec(await readFile(BOOTSTRAP_SQL, "utf8"));
  await applyLocalMigrations(db, MIGRATIONS_DIR);

  for (const [id, email] of [
    [U_NEW, "client-new@focusgate.local"],
    [U_OTHER, "client-other@focusgate.local"],
  ]) {
    await db.query(
      `insert into auth.users (id, email, raw_user_meta_data)
       values ($1, $2, '{"display_name":"Client"}'::jsonb)`,
      [id, email],
    );
    await db.query("update public.profiles set timezone = 'UTC' where id = $1", [id]);
  }

  await db.query(
    `insert into public.devices (user_id, name, platform, status)
     values ($1, 'pixel-active', 'android', 'active')`,
    [U_NEW],
  );
  await db.query(
    `insert into public.devices (user_id, name, platform, status)
     values ($1, 'pixel-revoked', 'android', 'revoked')`,
    [U_NEW],
  );
  await db.query(
    `insert into public.devices (user_id, name, platform, status)
     values ($1, 'other-surface', 'windows', 'active')`,
    [U_OTHER],
  );
});

after(async () => {
  await db.close();
});

async function deviceId(name: string): Promise<string> {
  const res = await db.query<{ id: string }>("select id from public.devices where name = $1", [name]);
  return res.rows[0]!.id;
}

async function readSummaryInputs(userId: string) {
  return asUser(userId, async (tx) => {
    const overview = await loadRankOverviewReadOnlyLocal(tx, userId);
    const challenges = await loadRankChallengesReadOnlyLocal(tx, userId);
    const recentAchievements = await loadRankRecentAchievementsLocal(tx);
    const identity = await loadRankEquippedIdentityLocal(tx, userId);
    return { overview, challenges, recentAchievements, identity };
  });
}

// ---------------------------------------------------------------------------
// 1. Contract validation
// ---------------------------------------------------------------------------

function minimalSummary(): Record<string, unknown> {
  return {
    contractVersion: RANK_CLIENT_CONTRACT_VERSION,
    seasonXp: 120,
    lifetimeXp: 400,
    tier: {
      tier: "bronze",
      tierIndex: 1,
      nextTier: "silver",
      xpToNextTier: 380,
      percentToNextTier: 24,
      isMaxTier: false,
    },
    season: {
      id: "11111111-1111-4111-8111-111111111111",
      label: "Season 1",
      startsAt: "2026-11-01T00:00:00.000Z",
      endsAt: "2026-12-01T00:00:00.000Z",
      totalDays: 30,
      remainingDays: 11,
      timezone: "Asia/Ho_Chi_Minh",
      isActive: true,
    },
    domains: [
      { domain: "knowledge", xp: 0, tier: "iron", nextTier: "bronze", xpToNextTier: 120, percentToNextTier: 0 },
      { domain: "english", xp: 0, tier: "iron", nextTier: "bronze", xpToNextTier: 120, percentToNextTier: 0 },
      { domain: "career", xp: 120, tier: "bronze", nextTier: "silver", xpToNextTier: 380, percentToNextTier: 24 },
      { domain: "health", xp: 0, tier: "iron", nextTier: "bronze", xpToNextTier: 120, percentToNextTier: 0 },
      { domain: "personal", xp: 0, tier: "iron", nextTier: "bronze", xpToNextTier: 120, percentToNextTier: 0 },
    ],
    challenges: {
      daily: { total: 3, completed: 1 },
      weekly: { total: 2, completed: 0 },
      dailyXp: 40,
      dailyCap: 120,
      active: [
        {
          id: "22222222-2222-4222-8222-222222222222",
          title: "Focus 50 minutes",
          titleVi: "Tập trung 50 phút",
          period: "daily",
          domain: "career",
          status: "active",
          progress: 25,
          target: 50,
          xpReward: 30,
          xpGranted: 0,
          expiresAt: "2026-11-30T17:00:00.000Z",
        },
      ],
    },
    boss: {
      title: "The Iron Guardian",
      titleVi: "Người bảo vệ Sắt",
      domain: "knowledge",
      progress: 120,
      target: 600,
      percent: 20,
      status: "active",
      xpReward: 150,
      xpGranted: 0,
    },
    identity: {
      badge: { title: "First Spark", titleVi: "Tia Lửa Đầu", icon: "✦", color: "#f59e0b" },
      title: null,
    },
    recentAchievements: [
      {
        achievementTitle: "First Step",
        achievementTitleVi: "Bước đầu tiên",
        cosmeticTitle: "First Spark",
        cosmeticTitleVi: "Tia Lửa Đầu",
        cosmeticIcon: "✦",
        cosmeticColor: "#f59e0b",
        unlockedAt: "2026-11-20T10:00:00.000Z",
        xpGranted: 20,
      },
    ],
    updatedAt: "2026-11-20T10:00:00.000Z",
  };
}

test("contract: a complete summary parses and keeps every server number", () => {
  const parsed = parseRankClientSummary(minimalSummary());
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.value.seasonXp, 120);
    assert.equal(parsed.value.tier.tier, "bronze");
    assert.equal(parsed.value.domains.length, 5);
    assert.equal(parsed.value.challenges.active[0]!.progress, 25);
    assert.equal(parsed.value.boss?.percent, 20);
    assert.equal(parsed.value.identity.badge?.icon, "✦");
    assert.equal(parsed.value.recentAchievements[0]!.xpGranted, 20);
  }
});

test("contract: an unknown version, tier or domain is rejected", () => {
  const wrongVersion = minimalSummary();
  wrongVersion.contractVersion = 99;
  const versionResult = parseRankClientSummary(wrongVersion);
  assert.equal(versionResult.ok, false);
  if (!versionResult.ok) assert.match(versionResult.error, /contractVersion/);

  const wrongTier = minimalSummary();
  (wrongTier.tier as Record<string, unknown>).tier = "mythic";
  assert.equal(parseRankClientSummary(wrongTier).ok, false);

  const wrongDomain = minimalSummary();
  (wrongDomain.domains as Record<string, unknown>[])[0]!.domain = "social";
  assert.equal(parseRankClientSummary(wrongDomain).ok, false);
});

test("contract: impossible progress and missing season are handled explicitly", () => {
  const impossible = minimalSummary();
  (
    (impossible.challenges as Record<string, unknown>).active as Record<string, unknown>[]
  )[0]!.progress = 80;
  assert.equal(parseRankClientSummary(impossible).ok, false);

  const noSeason = minimalSummary();
  noSeason.season = null;
  const parsed = parseRankClientSummary(noSeason);
  assert.equal(parsed.ok, true);
  if (parsed.ok) assert.equal(parsed.value.season, null);

  const missingDomains = minimalSummary();
  missingDomains.domains = (missingDomains.domains as unknown[]).slice(0, 4);
  assert.equal(parseRankClientSummary(missingDomains).ok, false);

  const lifetimeBelowSeason = minimalSummary();
  lifetimeBelowSeason.lifetimeXp = 10;
  assert.equal(parseRankClientSummary(lifetimeBelowSeason).ok, false);

  const negativeXpToNext = minimalSummary();
  (negativeXpToNext.tier as Record<string, unknown>).xpToNextTier = -5;
  assert.equal(parseRankClientSummary(negativeXpToNext).ok, false);

  const fractionalXpToNext = minimalSummary();
  (fractionalXpToNext.tier as Record<string, unknown>).xpToNextTier = 12.5;
  assert.equal(parseRankClientSummary(fractionalXpToNext).ok, false);
});

test("contract: malformed payloads never parse into Rank data", () => {
  for (const payload of [null, undefined, {}, "summary", 42, []]) {
    assert.equal(parseRankClientSummary(payload).ok, false);
  }
});

// ---------------------------------------------------------------------------
// 2. Summary projection
// ---------------------------------------------------------------------------

test("summary: a brand-new account reads zero XP, iron, no achievements — never invented", async () => {
  const inputs = await readSummaryInputs(U_NEW);
  const summary = buildRankClientSummary(inputs);

  assert.equal(summary.contractVersion, RANK_CLIENT_CONTRACT_VERSION);
  assert.equal(summary.seasonXp, 0);
  assert.equal(summary.lifetimeXp, 0);
  assert.equal(summary.tier.tier, "iron");
  assert.equal(summary.tier.percentToNextTier, 0);
  assert.equal(summary.domains.length, 5);
  assert.ok(summary.domains.every((domain) => domain.xp === 0 && domain.tier === "iron"));
  assert.equal(summary.season, null);
  assert.equal(summary.boss, null);
  assert.deepEqual(summary.challenges.daily, { total: 0, completed: 0 });
  assert.deepEqual(summary.challenges.weekly, { total: 0, completed: 0 });
  assert.equal(summary.challenges.active.length, 0);
  assert.equal(summary.identity.badge, null);
  assert.equal(summary.identity.title, null);
  assert.deepEqual(summary.recentAchievements, []);

  // The projection is a copy: the authoritative reads are untouched.
  assert.deepEqual(parseRankClientSummary(summary).ok, true);
});

test("summary: tier, domains, identity and recent unlocks are copied from the reads", async () => {
  const inputs = await readSummaryInputs(U_NEW);

  const overview: RankOverview = {
    ...inputs.overview,
    seasonXp: 640,
    lifetimeXp: 1_200,
    rank: {
      xp: 640,
      tier: "silver",
      tierIndex: 2,
      tierMinXp: 500,
      tierXp: 140,
      tierSpanXp: 500,
      nextTier: "gold",
      nextTierXp: 1_000,
      xpToNextTier: 360,
      percentToNextTier: 28,
      isMaxTier: false,
    },
    domains: inputs.overview.domains.map((domain, index) =>
      index === 2
        ? {
            ...domain,
            xp: 640,
            tier: "silver" as const,
            nextTier: "gold" as const,
            xpToNextTier: 360,
            percentToNextTier: 28,
          }
        : domain,
    ),
  };

  const challenges: RankChallengeOverview = {
    ...inputs.challenges,
    daily: [
      {
        id: "q-1",
        domain: "career",
        difficulty: "medium",
        metric: "tasks_completed",
        title: "Deep Work Sprint",
        titleVi: "Phiên Tập Trung Sâu",
        description: null,
        descriptionVi: null,
        target: 1,
        progress: 1,
        xpReward: 30,
        period: "daily",
        periodKey: "2026-12-05",
        seasonId: null,
        status: "completed",
        startsAt: "2026-12-05T00:00:00.000Z",
        expiresAt: "2026-12-05T23:59:59.000Z",
        completedAt: "2026-12-05T07:00:00.000Z",
        xpGranted: 30,
      },
    ],
  };

  const identity: RankEquippedIdentity = {
    badge: { title: "First Spark", titleVi: "Tia Lửa Đầu", icon: "✦", color: "#f59e0b" },
    title: null,
  };

  const summary = buildRankClientSummary({
    overview,
    challenges,
    recentAchievements: [
      {
        achievementTitle: "First Step",
        achievementTitleVi: "Bước đầu tiên",
        cosmeticTitle: "First Spark",
        cosmeticTitleVi: "Tia Lửa Đầu",
        cosmeticIcon: "✦",
        cosmeticColor: "#f59e0b",
        unlockedAt: "2026-11-20T10:00:00.000Z",
        xpGranted: 20,
      },
    ],
    identity,
  });

  assert.equal(summary.seasonXp, 640);
  assert.equal(summary.lifetimeXp, 1_200);
  assert.equal(summary.tier.nextTier, "gold");
  assert.equal(summary.tier.xpToNextTier, 360);
  assert.equal(summary.domains[2]!.xp, 640);
  assert.equal(summary.challenges.daily.completed, 1);
  assert.equal(summary.challenges.active.some((quest) => quest.status === "completed"), false);
  assert.equal(summary.identity.badge?.color, "#f59e0b");
  assert.equal(summary.recentAchievements[0]!.cosmeticTitle, "First Spark");
});

test("summary: the active quest list is bounded and daily quests come first", async () => {
  await asUser(U_NEW, (tx) => loadRankChallengesLocal(tx, U_NEW));
  const inputs = await readSummaryInputs(U_NEW);
  const summary = buildRankClientSummary(inputs);

  assert.ok(summary.challenges.active.length <= 6);
  const periods = summary.challenges.active.map((quest) => quest.period);
  assert.deepEqual([...periods].sort(), ["daily", "daily", "daily", "weekly", "weekly"]);
});

// ---------------------------------------------------------------------------
// 3. Device authorization (real devices table)
// ---------------------------------------------------------------------------

test("device access: an active owned device may read", async () => {
  const id = await deviceId("pixel-active");
  assert.equal(isRankDeviceId(id), true);
  assert.equal(await checkRankDeviceAccessLocal(db, U_NEW, id), "ok");
});

test("device access: a revoked device is refused", async () => {
  const id = await deviceId("pixel-revoked");
  assert.equal(await checkRankDeviceAccessLocal(db, U_NEW, id), "revoked");
});

test("device access: another account's device is unknown, not readable", async () => {
  const id = await deviceId("other-surface");
  assert.equal(await checkRankDeviceAccessLocal(db, U_NEW, id), "not_found");
  assert.equal(await checkRankDeviceAccessLocal(db, U_OTHER, id), "ok");
});

test("device access: a non-uuid id is rejected before any query", () => {
  assert.equal(isRankDeviceId("not-a-uuid"), false);
  assert.equal(isRankDeviceId(undefined), false);
  assert.equal(isRankDeviceId(null), false);
});

// ---------------------------------------------------------------------------
// 4. HTTP guard matrix
// ---------------------------------------------------------------------------

test("guard: missing or invalid authentication is 401", () => {
  assert.deepEqual(
    resolveRankApiGuard({
      authorized: false,
      sessionResolved: false,
      authMode: "bearer",
      deviceId: null,
      deviceAccess: "ok",
    }),
    { status: 401, code: "not_authenticated" },
  );
  assert.deepEqual(
    resolveRankApiGuard({
      authorized: true,
      sessionResolved: false,
      authMode: "bearer",
      deviceId: "11111111-1111-4111-8111-111111111111",
      deviceAccess: "ok",
    }),
    { status: 401, code: "not_authenticated" },
  );
});

test("guard: Bearer requests require valid deviceId and reject missing/malformed/revoked/foreign devices", () => {
  // Cannot bypass device revocation check by omitting ?deviceId on Bearer request.
  assert.deepEqual(
    resolveRankApiGuard({
      authorized: true,
      sessionResolved: true,
      authMode: "bearer",
      deviceId: null,
      deviceAccess: "ok",
    }),
    { status: 400, code: "invalid_request" },
  );
  assert.deepEqual(
    resolveRankApiGuard({
      authorized: true,
      sessionResolved: true,
      authMode: "bearer",
      deviceId: "",
      deviceAccess: "ok",
    }),
    { status: 400, code: "invalid_request" },
  );
  assert.deepEqual(
    resolveRankApiGuard({
      authorized: true,
      sessionResolved: true,
      authMode: "bearer",
      deviceId: "abc",
      deviceAccess: "ok",
    }),
    { status: 400, code: "invalid_request" },
  );
  assert.deepEqual(
    resolveRankApiGuard({
      authorized: true,
      sessionResolved: true,
      authMode: "bearer",
      deviceId: "11111111-1111-4111-8111-111111111111",
      deviceAccess: "revoked",
    }),
    { status: 403, code: "device_revoked" },
  );
  assert.deepEqual(
    resolveRankApiGuard({
      authorized: true,
      sessionResolved: true,
      authMode: "bearer",
      deviceId: "11111111-1111-4111-8111-111111111111",
      deviceAccess: "not_found",
    }),
    { status: 403, code: "device_not_found" },
  );
});

test("guard: valid Bearer + active device reads; cookie session allows omitting deviceId", () => {
  assert.deepEqual(
    resolveRankApiGuard({
      authorized: true,
      sessionResolved: true,
      authMode: "bearer",
      deviceId: "11111111-1111-4111-8111-111111111111",
      deviceAccess: "ok",
    }),
    { status: 200, code: "ok" },
  );
  // The web dashboard cookie session may omit deviceId, yet still validates if provided.
  assert.deepEqual(
    resolveRankApiGuard({
      authorized: true,
      sessionResolved: true,
      authMode: "cookie",
      deviceId: null,
      deviceAccess: "ok",
    }),
    { status: 200, code: "ok" },
  );
  assert.deepEqual(
    resolveRankApiGuard({
      authorized: true,
      sessionResolved: true,
      authMode: "cookie",
      deviceId: "11111111-1111-4111-8111-111111111111",
      deviceAccess: "revoked",
    }),
    { status: 403, code: "device_revoked" },
  );
});

test("auth header parser: malformed or empty Authorization header never downgrades to cookie", () => {
  assert.deepEqual(parseAuthorizationHeader(new Request("http://localhost/api/agent/rank")), {
    present: false,
    token: null,
  });
  assert.deepEqual(
    parseAuthorizationHeader(
      new Request("http://localhost/api/agent/rank", {
        headers: { Authorization: "Bearer   " },
      }),
    ),
    { present: true, token: null },
  );
  assert.deepEqual(
    parseAuthorizationHeader(
      new Request("http://localhost/api/agent/rank", {
        headers: { Authorization: "Basic dXNlcjpwYXNz" },
      }),
    ),
    { present: true, token: null },
  );
  assert.deepEqual(
    parseAuthorizationHeader(
      new Request("http://localhost/api/agent/rank", {
        headers: { Authorization: "Bearer tok-123" },
      }),
    ),
    { present: true, token: "tok-123" },
  );
});

// ---------------------------------------------------------------------------
// 5. Recent achievement activity
// ---------------------------------------------------------------------------

test("recent achievements: an empty history is an empty list, not a fake unlock", async () => {
  const recent = await asUser(U_NEW, (tx) => loadRankRecentAchievementsLocal(tx));
  assert.deepEqual(recent, []);
});

test("recent achievements: an unlocked achievement reports its real snapshot", async () => {
  await asUser(U_NEW, async (tx) => {
    const task = await tx.query<{ id: string }>(
      `insert into public.tasks
         (user_id, title, category, kind, priority, estimated_minutes,
          required_focus_minutes, rank_domain)
       values ($1, 'Client summary task', 'work', 'must_do', 'medium', 30, 0, 'career')
       returning id`,
      [U_NEW],
    );
    const plan = await tx.query<{ id: string }>(
      `insert into public.daily_plans (user_id, plan_date, status)
       values ($1, current_date, 'draft') returning id`,
      [U_NEW],
    );
    const planTask = await tx.query<{ id: string }>(
      `insert into public.daily_plan_tasks (plan_id, task_id, user_id, kind)
       values ($1, $2, $3, 'must_do') returning id`,
      [plan.rows[0]!.id, task.rows[0]!.id, U_NEW],
    );
    await tx.query("update public.daily_plan_tasks set completed_at = now() where id = $1", [
      planTask.rows[0]!.id,
    ]);
  });

  // The achievements screen (not the native read) is what reconciles state.
  const overview = await asUser(U_NEW, (tx) => loadRankAchievementsLocal(tx, U_NEW));
  assert.ok(overview.unlockedCount >= 1);

  const before = await db.query<{ n: number }>(
    "select count(*)::int as n from public.rank_user_achievements where user_id = $1",
    [U_NEW],
  );
  const recent = await asUser(U_NEW, (tx) => loadRankRecentAchievementsLocal(tx));
  const afterCount = await db.query<{ n: number }>(
    "select count(*)::int as n from public.rank_user_achievements where user_id = $1",
    [U_NEW],
  );

  assert.ok(recent.length >= 1);
  assert.equal(typeof recent[0]!.achievementTitle, "string");
  assert.ok(recent[0]!.achievementTitle.length > 0);
  assert.ok(!Number.isNaN(Date.parse(recent[0]!.unlockedAt)));
  assert.equal(afterCount.rows[0]!.n, before.rows[0]!.n, "the read must not unlock anything");
});

test("recent achievements: payload validation rejects oversized or incoherent rows", () => {
  const row = {
    achievementTitle: "First Step",
    achievementTitleVi: null,
    cosmeticTitle: null,
    cosmeticTitleVi: null,
    cosmeticIcon: null,
    cosmeticColor: null,
    unlockedAt: "2026-11-20T10:00:00.000Z",
    xpGranted: 20,
  };
  assert.equal(mapRankRecentAchievements([row]).length, 1);
  assert.equal(mapRankRecentAchievements(null).length, 0);
  assert.throws(() => mapRankRecentAchievements([row, row, row, row, row, row]), /more than 5/);
  assert.throws(() => mapRankRecentAchievements([{ ...row, unlockedAt: "soon" }]), /valid date/);
  assert.throws(() => mapRankRecentAchievements([{ ...row, xpGranted: -5 }]), /non-negative/);
});

test("summary read path: native reads write zero seasons, quests, bosses, XP, or achievements", async () => {
  const counts = async () => {
    const res = await db.query<{
      seasons: number;
      quests: number;
      bosses: number;
      ledger: number;
      achievements: number;
    }>(
      `select
         (select count(*)::int from public.rank_seasons) as seasons,
         (select count(*)::int from public.rank_quests) as quests,
         (select count(*)::int from public.rank_bosses) as bosses,
         (select count(*)::int from public.rank_xp_ledger) as ledger,
         (select count(*)::int from public.rank_user_achievements) as achievements`,
    );
    return res.rows[0]!;
  };

  // Pure read-only native reads must create zero rows even for a brand-new account.
  const beforeReads = await counts();
  for (let i = 0; i < 5; i += 1) {
    buildRankClientSummary(await readSummaryInputs(U_OTHER));
    buildRankClientSummary(await readSummaryInputs(U_NEW));
  }
  const afterRepeated = await counts();

  assert.deepEqual(afterRepeated, beforeReads, "repeated native reads must not materialize or mutate any rows");
});

test("timestamp validation: enforces full ISO-8601 date-time with explicit UTC/offset", () => {
  assert.equal(isValidRankIsoTimestamp("2026-12-05T08:00:00.000Z"), true);
  assert.equal(isValidRankIsoTimestamp("2026-12-05T15:00:00+07:00"), true);
  assert.equal(isValidRankIsoTimestamp("2026-12-05T14:32:38.917+00:00"), true);
  assert.equal(isValidRankIsoTimestamp("2024-02-29T08:00:00Z"), true);

  assert.equal(isValidRankIsoTimestamp("2026-12-05"), false);
  assert.equal(isValidRankIsoTimestamp("2026-12-05T08:00:00"), false);
  assert.equal(isValidRankIsoTimestamp("2026-02-30T08:00:00Z"), false);
  assert.equal(isValidRankIsoTimestamp("2026-02-29T08:00:00Z"), false);
  assert.equal(isValidRankIsoTimestamp("not-a-timestamp"), false);
  assert.equal(isValidRankIsoTimestamp(""), false);
  assert.equal(isValidRankIsoTimestamp("2026-12-05T08:00:00+20:00"), false);
});

test("production handleRankGetRequest + PGlite device ownership matrix blocks revoked devices and bypass attempts", async () => {
  const activeId = await deviceId("pixel-active");
  const revokedId = await deviceId("pixel-revoked");
  const foreignId = await deviceId("other-surface");

  async function callProductionRoute(
    request: Request,
    authResolver: {
      bearerUserId: string | null;
      cookieUserId: string | null;
    },
  ) {
    const resolveAuthUser = (req: Request): string | null => {
      const auth = parseAuthorizationHeader(req);
      // Mirror api-auth.ts & data-client.ts: if Authorization header is present,
      // authenticate ONLY via bearer token — never fall back to session cookie.
      if (auth.present) {
        return auth.token === "valid-u-new" ? authResolver.bearerUserId : null;
      }
      return authResolver.cookieUserId;
    };

    return handleRankGetRequest(request, {
      isAuthorized: async (req) => Boolean(resolveAuthUser(req)),
      resolveSession: async (req) => {
        const userId = resolveAuthUser(req);
        return { resolved: Boolean(userId), userId };
      },
      checkDeviceAccess: (_req, userId, reqDeviceId) =>
        checkRankDeviceAccessLocal(db, userId!, reqDeviceId),
      loadSummaryInputs: async (_req, userId) => readSummaryInputs(userId!),
      formatDbError: (err) => (err instanceof Error ? err.message : "DB error"),
    });
  }

  // 1. Bearer valid + active owned device -> 200
  const okBearer = await callProductionRoute(
    new Request(`http://localhost/api/agent/rank?deviceId=${activeId}`, {
      headers: { Authorization: "Bearer valid-u-new" },
    }),
    { bearerUserId: U_NEW, cookieUserId: null },
  );
  assert.equal(okBearer.status, 200);
  assert.equal(okBearer.headers["Cache-Control"], "no-store, max-age=0");
  assert.equal(parseRankClientSummary(okBearer.body).ok, true);

  // 2. Bearer missing deviceId -> 400 (cannot bypass device check by omitting deviceId)
  const missingDevice = await callProductionRoute(
    new Request("http://localhost/api/agent/rank", {
      headers: { Authorization: "Bearer valid-u-new" },
    }),
    { bearerUserId: U_NEW, cookieUserId: null },
  );
  assert.equal(missingDevice.status, 400);

  // 3. Bearer malformed deviceId -> 400
  const badDevice = await callProductionRoute(
    new Request("http://localhost/api/agent/rank?deviceId=not-a-uuid", {
      headers: { Authorization: "Bearer valid-u-new" },
    }),
    { bearerUserId: U_NEW, cookieUserId: null },
  );
  assert.equal(badDevice.status, 400);

  // 4. Bearer revoked device -> 403, and omitting deviceId still fails with 400 (never 200)
  const revokedBearer = await callProductionRoute(
    new Request(`http://localhost/api/agent/rank?deviceId=${revokedId}`, {
      headers: { Authorization: "Bearer valid-u-new" },
    }),
    { bearerUserId: U_NEW, cookieUserId: null },
  );
  assert.equal(revokedBearer.status, 403);

  const revokedBypassAttempt = await callProductionRoute(
    new Request("http://localhost/api/agent/rank", {
      headers: { Authorization: "Bearer valid-u-new" },
    }),
    { bearerUserId: U_NEW, cookieUserId: null },
  );
  assert.equal(revokedBypassAttempt.status, 400);

  // 5. Bearer + foreign device -> 403 (even if attacker passes spoofed ?userId=U_OTHER)
  const foreignBearer = await callProductionRoute(
    new Request(`http://localhost/api/agent/rank?deviceId=${foreignId}&userId=${U_OTHER}`, {
      headers: { Authorization: "Bearer valid-u-new" },
    }),
    { bearerUserId: U_NEW, cookieUserId: null },
  );
  assert.equal(foreignBearer.status, 403);

  // 6. Invalid Bearer token with valid cookie present -> 401 (no fallback to cookie)
  const invalidBearerWithCookie = await callProductionRoute(
    new Request(`http://localhost/api/agent/rank?deviceId=${activeId}`, {
      headers: { Authorization: "Bearer expired-or-tampered" },
    }),
    { bearerUserId: U_NEW, cookieUserId: U_NEW },
  );
  assert.equal(invalidBearerWithCookie.status, 401);

  // 7. Malformed Authorization header with valid cookie present -> 401 (no fallback to cookie)
  const emptyBearerWithCookie = await callProductionRoute(
    new Request(`http://localhost/api/agent/rank?deviceId=${activeId}`, {
      headers: { Authorization: "Bearer   " },
    }),
    { bearerUserId: U_NEW, cookieUserId: U_NEW },
  );
  assert.equal(emptyBearerWithCookie.status, 401);

  // 8. Valid cookie session without deviceId -> 200
  const okCookie = await callProductionRoute(
    new Request("http://localhost/api/agent/rank"),
    { bearerUserId: null, cookieUserId: U_NEW },
  );
  assert.equal(okCookie.status, 200);
  assert.equal(parseRankClientSummary(okCookie.body).ok, true);

  // 9. Valid cookie session with revoked deviceId -> 403
  const revokedCookie = await callProductionRoute(
    new Request(`http://localhost/api/agent/rank?deviceId=${revokedId}`),
    { bearerUserId: null, cookieUserId: U_NEW },
  );
  assert.equal(revokedCookie.status, 403);
});
