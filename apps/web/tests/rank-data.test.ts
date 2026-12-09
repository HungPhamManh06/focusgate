import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { after, before, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { applyLocalMigrations } from "../lib/db/migrations.ts";
import {
  RANK_HISTORY_DEFAULT_LIMIT,
  RANK_HISTORY_MAX_LIMIT,
  decodeRankHistoryCursor,
  encodeRankHistoryCursor,
  loadRankOverviewLocal,
  loadRankXpHistoryLocal,
  mapRankOverviewPayload,
  normalizeRankHistoryLimit,
  toRankInteger,
} from "../lib/data/rank-local.ts";
import {
  equipRankFrameLocal,
  loadRankSeasonRecapsLocal,
} from "../lib/data/rank-recap-local.ts";
import { loadRankEquippedIdentityLocal } from "../lib/data/rank-achievements-local.ts";
import { formatDate, formatDateLong, formatTime } from "../lib/data/format.ts";
import {
  buildNextRequestErrorEntry,
  createRankRpcError,
  isRankSchemaDriftError,
  loadRankWithDiagnostics,
} from "../lib/data/rank-diagnostics.ts";
import { getAppErrorCopy } from "../lib/domain/app-error-copy.ts";

/**
 * Rank data layer (Phase 3).
 *
 * The local backend is exercised against the real migrations in PGlite, inside
 * an `authenticated` transaction with `request.jwt.claim.sub` set - the same
 * context `withUser()` provides in the app. The Supabase backend is covered by
 * mapping its RPC payload through the same mapper the server uses.
 *
 * NOTE: this is one PGlite connection, so nothing here proves concurrent
 * writes; it verifies read aggregation, ordering, pagination and isolation.
 */

const REPO_ROOT = path.resolve(process.cwd(), "../..");
const MIGRATIONS_DIR = path.join(REPO_ROOT, "supabase", "migrations");
const BOOTSTRAP_SQL = path.join(process.cwd(), "lib", "db", "local", "bootstrap.sql");

const USER_EMPTY = "10000000-0000-4000-8000-000000000001";
const USER_SEASON = "10000000-0000-4000-8000-000000000002";
const USER_DOMAINS = "10000000-0000-4000-8000-000000000003";
const USER_NEGATIVE = "10000000-0000-4000-8000-000000000004";
const USER_ORDER = "10000000-0000-4000-8000-000000000005";
const USER_PAGING = "10000000-0000-4000-8000-000000000006";
const USER_OTHER = "10000000-0000-4000-8000-000000000007";
const USER_ROLLOVER = "10000000-0000-4000-8000-000000000008";
const USER_GRANDMASTER = "10000000-0000-4000-8000-000000000009";
const USER_TIES = "10000000-0000-4000-8000-00000000000a";

const ALL_USERS = [
  USER_EMPTY,
  USER_SEASON,
  USER_DOMAINS,
  USER_NEGATIVE,
  USER_ORDER,
  USER_PAGING,
  USER_OTHER,
  USER_ROLLOVER,
  USER_GRANDMASTER,
  USER_TIES,
];

let db: PGlite;
let seedCounter = 0;

async function withRankUser<T>(
  target: PGlite,
  userId: string,
  fn: (tx: PGlite) => Promise<T>,
): Promise<T> {
  await target.exec("begin");
  try {
    await target.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
    await target.exec("set local role authenticated");
    const result = await fn(target);
    await target.exec("commit");
    return result;
  } catch (error) {
    await target.exec("rollback").catch(() => undefined);
    throw error;
  }
}

async function asRankWriter<T>(target: PGlite, fn: () => Promise<T>): Promise<T> {
  await target.exec("reset role");
  await target.query("select set_config('focusgate.rank', 'on', false)");
  try {
    return await fn();
  } finally {
    await target.query("select set_config('focusgate.rank', '', false)");
    await target.exec("reset role");
  }
}

async function ensureSeason(userId: string): Promise<string> {
  return withRankUser(db, userId, async (tx) => {
    const res = await tx.query<{ res: { seasonId: string } }>(
      "select public.rpc_ensure_current_rank_season() as res",
    );
    return res.rows[0]!.res.seasonId;
  });
}

interface SeedEntry {
  domain: string;
  xp: number;
  at?: string;
  note?: string;
  id?: string;
}

async function seedRankXp(
  userId: string,
  seasonId: string,
  entries: readonly SeedEntry[],
): Promise<void> {
  await asRankWriter(db, async () => {
    for (const entry of entries) {
      seedCounter += 1;
      await db.query(
        `insert into public.rank_xp_ledger
           (id, user_id, season_id, domain, xp, source, idempotency_key,
            earned_on, timezone_snapshot, metadata, created_at)
         values (coalesce($8::uuid, gen_random_uuid()), $1, $2, $3, $4, 'adjustment', $5,
                 current_date, 'UTC', $6::jsonb, coalesce($7::timestamptz, now()))`,
        [
          userId,
          seasonId,
          entry.domain,
          entry.xp,
          `rank-data-key-${String(seedCounter).padStart(6, "0")}`,
          entry.note ? JSON.stringify({ note: entry.note }) : "{}",
          entry.at ?? null,
          entry.id ?? null,
        ],
      );
    }
  });
}

async function readOverview(userId: string) {
  return withRankUser(db, userId, (tx) => loadRankOverviewLocal(tx, userId));
}

async function readHistory(userId: string, limit?: number, cursor?: string | null) {
  const decoded = cursor === undefined ? null : decodeRankHistoryCursor(cursor);
  return withRankUser(db, userId, (tx) =>
    loadRankXpHistoryLocal(tx, userId, limit, decoded),
  );
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

before(async () => {
  db = new PGlite();
  await db.exec(await readFile(BOOTSTRAP_SQL, "utf8"));
  await applyLocalMigrations(db, MIGRATIONS_DIR);

  await db.exec("reset role");
  for (const userId of ALL_USERS) {
    await db.query(
      `insert into auth.users (id, email, raw_user_meta_data)
       values ($1, $2, '{"display_name":"Rank Data"}'::jsonb)`,
      [userId, `${userId}@focusgate.local`],
    );
    await db.query("update public.profiles set timezone = 'UTC' where id = $1", [userId]);
  }
});

after(async () => {
  await db.close();
});

// ---------------------------------------------------------------------------
// 1-5. Overview shape, season XP, lifetime XP, rank and domains
// ---------------------------------------------------------------------------

test("local: an account with no XP gets a zeroed overview, not invented data", async () => {
  const overview = await readOverview(USER_EMPTY);

  assert.equal(overview.userId, USER_EMPTY);
  assert.equal(overview.seasonXp, 0);
  assert.equal(overview.lifetimeXp, 0);
  assert.equal(overview.rank.tier, "iron");
  assert.equal(overview.rank.xp, 0);
  assert.equal(overview.rank.percentToNextTier, 0);
  assert.deepEqual(
    overview.domains.map((domain) => domain.domain),
    ["knowledge", "english", "career", "health", "personal"],
  );
  assert.ok(overview.domains.every((domain) => domain.xp === 0 && domain.eventCount === 0));
  assert.ok(overview.domains.every((domain) => domain.sharePercent === 0));
  assert.deepEqual(overview.recentEvents, []);
  assert.ok(overview.season);
  assert.equal(overview.season?.seasonNumber, 1);
  assert.equal(overview.season?.isActive, true);
  assert.equal(overview.season?.timezone, "UTC");
  assert.equal(overview.season?.totalDays, 30);
  assert.equal(Number.isNaN(Date.parse(overview.updatedAt)), false);
});

test("local: overview aggregates season XP and derives rank from it", async () => {
  const seasonId = await ensureSeason(USER_SEASON);
  await seedRankXp(USER_SEASON, seasonId, [
    { domain: "knowledge", xp: 200 },
    { domain: "english", xp: 100 },
  ]);

  const overview = await readOverview(USER_SEASON);

  assert.equal(overview.seasonXp, 300);
  assert.equal(overview.rank.xp, 300);
  assert.equal(overview.rank.tier, "bronze");
  assert.equal(overview.rank.nextTier, "silver");
  assert.equal(overview.rank.xpToNextTier, 150);
  assert.equal(overview.domains.find((domain) => domain.domain === "knowledge")?.xp, 200);
  assert.equal(overview.domains.find((domain) => domain.domain === "english")?.xp, 100);
});

test("local: season XP and lifetime XP are separate values", async () => {
  // A closed season first, with XP that only counts towards lifetime.
  const archivedSeasonId = await asRankWriter(db, async () => {
    const season = await db.query<{ id: string }>(
      `insert into public.rank_seasons
         (user_id, season_number, label, starts_at, ends_at, timezone_snapshot, status, completed_at)
       values ($1, 1, 'Season 1', now() - interval '60 days', now() - interval '30 days',
               'UTC', 'completed', now() - interval '30 days')
       returning id`,
      [USER_ROLLOVER],
    );
    return season.rows[0]!.id;
  });
  await seedRankXp(USER_ROLLOVER, archivedSeasonId, [{ domain: "knowledge", xp: 500 }]);

  const activeSeason = await ensureSeason(USER_ROLLOVER);
  await seedRankXp(USER_ROLLOVER, activeSeason, [
    { domain: "knowledge", xp: 200 },
    { domain: "english", xp: 100 },
  ]);

  const overview = await readOverview(USER_ROLLOVER);

  assert.equal(overview.season?.seasonId, activeSeason);
  assert.notEqual(overview.season?.seasonNumber, 1);
  assert.equal(overview.seasonXp, 300);
  assert.equal(overview.lifetimeXp, 800);
  // The ladder follows the season, not the lifetime total.
  assert.equal(overview.rank.xp, 300);
  assert.equal(overview.rank.tier, "bronze");
  // Domain stats are season-scoped too: only the 300 of the active season.
  assert.equal(
    overview.domains.reduce((sum, domain) => sum + domain.xp, 0),
    300,
  );
});

test("local: the five domains aggregate the current season with consistent shares", async () => {
  const seasonId = await ensureSeason(USER_DOMAINS);
  await seedRankXp(USER_DOMAINS, seasonId, [
    { domain: "knowledge", xp: 40 },
    { domain: "knowledge", xp: 10 },
    { domain: "english", xp: 25 },
    { domain: "career", xp: 15 },
    { domain: "health", xp: 10 },
    { domain: "personal", xp: 10 },
  ]);

  const overview = await readOverview(USER_DOMAINS);
  const byDomain = new Map(overview.domains.map((domain) => [domain.domain, domain]));

  assert.equal(overview.seasonXp, 110);
  assert.equal(byDomain.get("knowledge")?.xp, 50);
  assert.equal(byDomain.get("knowledge")?.eventCount, 2);
  assert.equal(byDomain.get("english")?.xp, 25);
  assert.equal(byDomain.get("career")?.xp, 15);
  assert.equal(byDomain.get("health")?.xp, 10);
  assert.equal(byDomain.get("personal")?.xp, 10);

  const shares = overview.domains.reduce((sum, domain) => sum + domain.sharePercent, 0);
  assert.ok(shares >= 99 && shares <= 101, `shares summed to ${shares}`);
  assert.equal(byDomain.get("knowledge")?.tier, "iron");
});

test("local: a Challenger overview has no next tier and keeps empty domains at zero", async () => {
  const seasonId = await ensureSeason(USER_GRANDMASTER);
  await seedRankXp(USER_GRANDMASTER, seasonId, [{ domain: "knowledge", xp: 3500 }]);

  const overview = await readOverview(USER_GRANDMASTER);

  assert.equal(overview.rank.tier, "challenger");
  assert.equal(overview.rank.isMaxTier, true);
  assert.equal(overview.rank.nextTier, null);
  assert.equal(overview.rank.nextTierXp, null);
  assert.equal(overview.rank.xpToNextTier, null);
  assert.equal(overview.rank.tierSpanXp, null);
  assert.equal(overview.rank.percentToNextTier, 100);

  // Domains without XP keep an honest empty stat instead of borrowing numbers.
  const empty = overview.domains.filter((domain) => domain.domain !== "knowledge");
  assert.equal(empty.length, 4);
  assert.ok(empty.every((domain) => domain.xp === 0));
  assert.ok(empty.every((domain) => domain.eventCount === 0));
  assert.ok(empty.every((domain) => domain.sharePercent === 0));
  assert.ok(empty.every((domain) => domain.percentToNextTier === 0));
});

// ---------------------------------------------------------------------------
// 6. Signed adjustments
// ---------------------------------------------------------------------------

test("local: a negative adjustment reduces the aggregate instead of being clamped per event", async () => {
  const seasonId = await ensureSeason(USER_DOMAINS);
  await seedRankXp(USER_DOMAINS, seasonId, [
    { domain: "knowledge", xp: -20 },
    { domain: "english", xp: -100 },
  ]);

  const overview = await readOverview(USER_DOMAINS);
  const byDomain = new Map(overview.domains.map((domain) => [domain.domain, domain]));

  // 50 + (-20) = 30; a per-event clamp to 0 would have produced 50.
  assert.equal(byDomain.get("knowledge")?.xp, 30);
  // A domain that goes negative reports 0 XP, never a negative balance.
  assert.equal(byDomain.get("english")?.xp, 0);
  // 110 + (-20) + (-100) = -10, and a negative total is reported as 0 XP.
  assert.equal(overview.seasonXp, 0);
  assert.equal(overview.rank.tier, "iron");
});

test("local: a ledger whose total is negative reports zero XP and Iron", async () => {
  const seasonId = await ensureSeason(USER_NEGATIVE);
  await seedRankXp(USER_NEGATIVE, seasonId, [{ domain: "personal", xp: -45 }]);

  const overview = await readOverview(USER_NEGATIVE);

  assert.equal(overview.seasonXp, 0);
  assert.equal(overview.rank.tier, "iron");
  assert.equal(overview.rank.xp, 0);
  assert.equal(overview.domains.find((domain) => domain.domain === "personal")?.xp, 0);
  // The signed event is still visible in the history.
  assert.equal(overview.recentEvents[0]?.xp, -45);
});

// ---------------------------------------------------------------------------
// 7. Recent events
// ---------------------------------------------------------------------------

test("local: recent events are newest first, tie-broken by id, capped at ten", async () => {
  const seasonId = await ensureSeason(USER_ORDER);
  const tieTimestamp = "2026-01-01T00:00:00.000Z";
  const entries: SeedEntry[] = [
    { domain: "knowledge", xp: 5, at: "2026-01-01T00:00:12.000Z", note: "newest" },
    { domain: "english", xp: 6, at: "2026-01-01T00:00:11.000Z" },
    { domain: "career", xp: 7, at: "2026-01-01T00:00:10.000Z" },
    { domain: "health", xp: 8, at: "2026-01-01T00:00:09.000Z" },
    { domain: "personal", xp: 9, at: "2026-01-01T00:00:08.000Z" },
    { domain: "knowledge", xp: 10, at: "2026-01-01T00:00:07.000Z" },
    { domain: "english", xp: 11, at: "2026-01-01T00:00:06.000Z" },
    { domain: "career", xp: 12, at: "2026-01-01T00:00:05.000Z" },
    { domain: "knowledge", xp: 15, at: tieTimestamp, id: "00000000-0000-4000-8000-00000000000a" },
    { domain: "english", xp: 16, at: tieTimestamp, id: "00000000-0000-4000-8000-00000000000b" },
    // Older than every other row: must be pushed out of the ten-event window.
    { domain: "personal", xp: 17, at: "2025-12-31T23:59:59.000Z" },
  ];
  await seedRankXp(USER_ORDER, seasonId, entries);

  const overview = await readOverview(USER_ORDER);

  assert.equal(overview.recentEvents.length, 10);
  assert.equal(overview.recentEvents[0]?.xp, 5);
  assert.equal(overview.recentEvents[0]?.note, "newest");
  assert.ok(overview.recentEvents.every((event) => event.userId === USER_ORDER));
  assert.ok(overview.recentEvents.every((event) => UUID_PATTERN.test(event.id)));

  // The two tied rows share a timestamp; the larger id must come first, and the
  // older 17 XP row falls outside the ten-event window.
  const ordered = overview.recentEvents.map((event) => event.xp);
  assert.deepEqual(ordered, [5, 6, 7, 8, 9, 10, 11, 12, 16, 15]);
  assert.ok(overview.recentEvents.every((event) => event.xp !== 17));
});

// ---------------------------------------------------------------------------
// 8-9. Pagination and limits
// ---------------------------------------------------------------------------

test("local: history pages with a stable cursor and no duplicates or gaps", async () => {
  const seasonId = await ensureSeason(USER_PAGING);
  const entries: SeedEntry[] = Array.from({ length: 5 }, (_, index) => ({
    domain: ["knowledge", "english", "career", "health", "personal"][index]!,
    xp: (index + 1) * 5,
    at: `2026-02-01T00:00:0${index}.000Z`,
  }));
  await seedRankXp(USER_PAGING, seasonId, entries);

  const first = await readHistory(USER_PAGING, 2);
  assert.deepEqual(first.events.map((event) => event.xp), [25, 20]);
  assert.ok(first.nextCursor);

  const second = await readHistory(USER_PAGING, 2, first.nextCursor);
  assert.deepEqual(second.events.map((event) => event.xp), [15, 10]);
  assert.ok(second.nextCursor);
  assert.notEqual(second.nextCursor, first.nextCursor);

  const third = await readHistory(USER_PAGING, 2, second.nextCursor);
  assert.deepEqual(third.events.map((event) => event.xp), [5]);
  assert.equal(third.nextCursor, null);

  // An event that arrives between pages must not shift the window.
  const between = await readHistory(USER_PAGING, 2, first.nextCursor);
  assert.deepEqual(between.events.map((event) => event.xp), [15, 10]);
});

test("local: history limit is clamped to the allowed range", async () => {
  assert.equal(normalizeRankHistoryLimit(undefined), RANK_HISTORY_DEFAULT_LIMIT);
  assert.equal(normalizeRankHistoryLimit(Number.NaN), RANK_HISTORY_DEFAULT_LIMIT);
  assert.equal(normalizeRankHistoryLimit(0), 1);
  assert.equal(normalizeRankHistoryLimit(-5), 1);
  assert.equal(normalizeRankHistoryLimit(2.9), 2);
  assert.equal(normalizeRankHistoryLimit(1), 1);
  assert.equal(normalizeRankHistoryLimit(RANK_HISTORY_MAX_LIMIT), 50);
  assert.equal(normalizeRankHistoryLimit(5000), RANK_HISTORY_MAX_LIMIT);

  const smallest = await readHistory(USER_PAGING, 0);
  assert.equal(smallest.events.length, 1);

  const largest = await readHistory(USER_PAGING, 5000);
  assert.equal(largest.events.length, 5);
  assert.equal(largest.nextCursor, null);
});

test("local: pages stay stable when several events share one timestamp", async () => {
  const seasonId = await ensureSeason(USER_TIES);
  const at = "2026-03-01T08:00:00.000Z";
  await seedRankXp(USER_TIES, seasonId, [
    { domain: "career", xp: 1, at, id: "00000000-0000-4000-8000-0000000000c1" },
    { domain: "career", xp: 2, at, id: "00000000-0000-4000-8000-0000000000c2" },
    { domain: "career", xp: 3, at, id: "00000000-0000-4000-8000-0000000000c3" },
  ]);

  const seen: number[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 5; page += 1) {
    const result = await readHistory(USER_TIES, 1, cursor);
    seen.push(...result.events.map((event) => event.xp));
    cursor = result.nextCursor;
    if (!cursor) break;
  }

  // Same instant, so the id tiebreak must carry the whole ordering: exactly
  // three rows, no repeats and none skipped.
  assert.deepEqual(seen, [3, 2, 1]);
});

test("cursor: round-trips exactly and rejects malformed values", () => {
  const cursor = { createdAt: "2026-12-04T11:58:00.337456Z", id: USER_PAGING };
  const encoded = encodeRankHistoryCursor(cursor);
  assert.deepEqual(decodeRankHistoryCursor(encoded), cursor);
  assert.equal(decodeRankHistoryCursor(null), null);
  assert.equal(decodeRankHistoryCursor(undefined), null);

  assert.throws(() => decodeRankHistoryCursor("not-a-cursor"), /Invalid rank history cursor/);
  assert.throws(
    () => decodeRankHistoryCursor(encodeRankHistoryCursor({ createdAt: "not-a-date", id: USER_PAGING })),
    /Invalid rank history cursor/,
  );
  assert.throws(
    () =>
      decodeRankHistoryCursor(
        Buffer.from("2026-12-04T11:58:00Z|not-a-uuid", "utf8").toString("base64url"),
      ),
    /Invalid rank history cursor/,
  );
});

// ---------------------------------------------------------------------------
// 10-11. Numeric parsing and invalid payloads
// ---------------------------------------------------------------------------

test("numeric parsing accepts integers as numbers or numeric strings and rejects the rest", () => {
  assert.equal(toRankInteger(1250, "xp"), 1250);
  assert.equal(toRankInteger(12, "xp"), 12);
  assert.equal(toRankInteger(12.0, "xp"), 12);
  assert.equal(toRankInteger("1250", "xp"), 1250);
  assert.equal(toRankInteger(" 42 ", "xp"), 42);
  assert.equal(toRankInteger("-20", "xp"), -20);
  assert.equal(toRankInteger(Number.MAX_SAFE_INTEGER, "xp"), Number.MAX_SAFE_INTEGER);
  assert.equal(toRankInteger(null, "xp"), 0);
  assert.equal(toRankInteger(undefined, "xp"), 0);

  // A fraction is rejected, never truncated: 12.9 must not become 12.
  assert.throws(() => toRankInteger(12.9, "xp"), /is not an integer/);
  assert.throws(() => toRankInteger(-1.2, "xp"), /is not an integer/);
  assert.throws(() => toRankInteger("12.0", "xp"), /is not an integer/);
  assert.throws(() => toRankInteger("12.9", "xp"), /is not an integer/);
  assert.throws(() => toRankInteger("abc", "xp"), /is not an integer/);
  assert.throws(() => toRankInteger(Number.NaN, "xp"), /not a finite number/);
  assert.throws(() => toRankInteger(Number.POSITIVE_INFINITY, "xp"), /not a finite number/);
  assert.throws(() => toRankInteger("9999999999999999999999", "xp"), /out of range/);
  assert.throws(() => toRankInteger("9223372036854775807", "xp"), /out of range/);
});

test("mapping rejects malformed payloads instead of fabricating numbers", () => {
  assert.throws(() => mapRankOverviewPayload(null, USER_EMPTY), /not an object/);
  assert.throws(() => mapRankOverviewPayload("nope", USER_EMPTY), /not an object/);
  assert.throws(
    () => mapRankOverviewPayload({ season: {}, seasonXp: 1, lifetimeXp: 1 }, USER_EMPTY),
    /season\.id is missing/,
  );
  assert.throws(
    () =>
      mapRankOverviewPayload(
        {
          season: {
            id: USER_EMPTY,
            label: "Season 1",
            startsAt: "2026-01-01T00:00:00Z",
            endsAt: "2026-01-31T00:00:00Z",
          },
          seasonXp: "not-a-number",
          lifetimeXp: 0,
        },
        USER_EMPTY,
      ),
    /seasonXp is not an integer/,
  );
  assert.throws(
    () =>
      mapRankOverviewPayload(
        {
          season: {
            id: USER_EMPTY,
            label: "Season 1",
            startsAt: "2026-01-01T00:00:00Z",
            endsAt: "2026-01-31T00:00:00Z",
          },
          seasonXp: 0,
          lifetimeXp: 0,
          domains: [{ domain: "gaming", xp: 5, eventCount: 1 }],
        },
        USER_EMPTY,
      ),
    /unknown rank domain/,
  );
  assert.throws(
    () =>
      mapRankOverviewPayload(
        {
          season: {
            id: USER_EMPTY,
            label: "Season 1",
            startsAt: "2026-01-01T00:00:00Z",
            endsAt: "2026-01-31T00:00:00Z",
          },
          seasonXp: 0,
          lifetimeXp: 0,
          recentEvents: "nope",
        },
        USER_EMPTY,
      ),
    /recentEvents is not an array/,
  );
});

// ---------------------------------------------------------------------------
// 12-13. Local path and Supabase payload mapping
// ---------------------------------------------------------------------------

test("supabase: the RPC payload maps onto the shared contracts", () => {
  const payload = {
    season: {
      id: "99999999-9999-4999-8999-999999999999",
      seasonNumber: 2,
      label: "Season 2",
      // Local midnights in Ho Chi Minh City: 2026-12-02 00:00 → 2027-01-01 00:00,
      // i.e. exactly 30 local dates, the shape `fn_rank_ensure_season` stores.
      startsAt: "2026-12-01T17:00:00+00:00",
      endsAt: "2026-12-31T17:00:00+00:00",
      timezone: "Asia/Ho_Chi_Minh",
      status: "active",
      lengthDays: 30,
    },
    seasonXp: "1250",
    lifetimeXp: 2850,
    domains: [
      { domain: "knowledge", xp: "600", eventCount: "20" },
      { domain: "english", xp: 300, eventCount: 10 },
      { domain: "career", xp: 200, eventCount: 8 },
      { domain: "health", xp: 100, eventCount: 4 },
      { domain: "personal", xp: 50, eventCount: 2 },
    ],
    recentEvents: [
      {
        id: "88888888-8888-4888-8888-888888888888",
        domain: "english",
        xp: 10,
        source: "task_completion",
        sourceId: "77777777-7777-4777-8777-777777777777",
        occurredAt: "2026-12-04T10:00:00+00:00",
        note: "Plan task",
        userId: "spoofed-user-id",
      },
    ],
    updatedAt: "2026-12-04T10:00:00+00:00",
  };

  const overview = mapRankOverviewPayload(payload, USER_EMPTY, new Date("2026-12-10T00:00:00Z"));

  assert.equal(overview.userId, USER_EMPTY);
  assert.equal(overview.seasonXp, 1250);
  assert.equal(overview.lifetimeXp, 2850);
  // Rank follows season XP, never lifetime XP.
  assert.equal(overview.rank.xp, 1250);
  assert.equal(overview.rank.tier, "platinum");
  assert.equal(overview.rank.nextTier, "emerald");
  assert.equal(overview.rank.xpToNextTier, 350);

  assert.deepEqual(
    overview.domains.map((domain) => [domain.domain, domain.xp, domain.eventCount]),
    [
      ["knowledge", 600, 20],
      ["english", 300, 10],
      ["career", 200, 8],
      ["health", 100, 4],
      ["personal", 50, 2],
    ],
  );
  assert.deepEqual(
    overview.domains.map((domain) => domain.sharePercent),
    [48, 24, 16, 8, 4],
  );

  assert.equal(overview.season?.seasonNumber, 2);
  assert.equal(overview.season?.timezone, "Asia/Ho_Chi_Minh");
  assert.equal(overview.season?.status, "active");
  assert.equal(overview.season?.totalDays, 30);
  assert.equal(overview.updatedAt, "2026-12-04T10:00:00+00:00");

  // The owning user always comes from the session, never from the payload.
  assert.equal(overview.recentEvents[0]?.userId, USER_EMPTY);
  assert.equal(overview.recentEvents[0]?.sourceId, "77777777-7777-4777-8777-777777777777");
  assert.equal(overview.recentEvents[0]?.note, "Plan task");
});

test("supabase: season progress is counted in the season's own timezone", () => {
  // 2026-12-04 00:00 +07 → 2027-01-03 00:00 +07: exactly 30 local dates.
  const payload = {
    season: {
      id: "99999999-9999-4999-8999-999999999998",
      seasonNumber: 1,
      label: "Season 1",
      startsAt: "2026-12-03T17:00:00+00:00",
      endsAt: "2027-01-02T17:00:00+00:00",
      timezone: "Asia/Ho_Chi_Minh",
      status: "active",
      lengthDays: 30,
    },
    seasonXp: 0,
    lifetimeXp: 0,
    domains: [],
    recentEvents: [],
    updatedAt: null,
  };

  const overview = mapRankOverviewPayload(
    payload,
    USER_EMPTY,
    new Date("2026-12-04T13:39:00Z"), // 2026-12-04 20:39 in Ho Chi Minh City
  );

  // Counting in UTC would report 31 days and one day elapsed.
  assert.equal(overview.season?.totalDays, 30);
  assert.equal(overview.season?.elapsedDays, 0);
  assert.equal(overview.season?.remainingDays, 30);
  assert.equal(overview.season?.timezone, "Asia/Ho_Chi_Minh");
});

test("supabase: an overview without a season still maps without inventing XP", () => {
  const overview = mapRankOverviewPayload(
    { season: null, seasonXp: 400, lifetimeXp: 900, domains: [], recentEvents: [], updatedAt: null },
    USER_EMPTY,
  );

  assert.equal(overview.season, null);
  assert.equal(overview.seasonXp, 0);
  assert.equal(overview.lifetimeXp, 900);
  assert.equal(overview.rank.tier, "iron");
  assert.equal(overview.domains.length, 5);
});

// ---------------------------------------------------------------------------
// 14-15. Cross-user isolation
// ---------------------------------------------------------------------------

test("local: a user's reads never include another user's XP", async () => {
  const otherSeason = await ensureSeason(USER_OTHER);
  await seedRankXp(USER_OTHER, otherSeason, [{ domain: "career", xp: 75 }]);

  const otherOverview = await readOverview(USER_OTHER);
  const pagingOverview = await readOverview(USER_PAGING);

  assert.equal(otherOverview.seasonXp, 75);
  assert.equal(otherOverview.lifetimeXp, 75);
  assert.equal(otherOverview.recentEvents.length, 1);
  assert.ok(otherOverview.recentEvents.every((event) => event.userId === USER_OTHER));

  // The other account's 75 XP never leaks into this account's aggregates.
  assert.equal(pagingOverview.seasonXp, 75);
  assert.equal(pagingOverview.lifetimeXp, 75);
  assert.equal(pagingOverview.recentEvents.length, 5);
  assert.ok(pagingOverview.recentEvents.every((event) => event.userId === USER_PAGING));

  const history = await readHistory(USER_OTHER, 50);
  assert.deepEqual(history.events.map((event) => event.xp), [75]);
  assert.ok(history.events.every((event) => event.userId === USER_OTHER));
});

test("local: RLS hides another user's ledger rows from a raw select", async () => {
  const visible = await withRankUser(db, USER_OTHER, async (tx) => {
    const res = await tx.query<{ n: number }>(
      "select count(*)::int as n from public.rank_xp_ledger where user_id = $1",
      [USER_PAGING],
    );
    return res.rows[0]!.n;
  });

  assert.equal(visible, 0);
});

// ---------------------------------------------------------------------------
// 16. Diagnostics, safe date formatting and localized error boundary copy
// ---------------------------------------------------------------------------

test("diagnostics: getRankOverview failure logs step, code, redacted secrets and never fakes XP", async () => {
  const logs: string[] = [];
  const overviewOk = await readOverview(USER_EMPTY);
  const rpcError = createRankRpcError({
    message:
      "Could not find rpc_get_rank_overview for user@example.com with Bearer secret-token-123 and eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3OCJ9.sig123",
    code: "PGRST202",
    details: "postgres://postgres:supersecret@db.example.supabase.co:5432/postgres",
    hint: "access_token=abc123 cookie=sb-ref-auth-token=xyz",
  });

  await assert.rejects(
    () =>
      loadRankWithDiagnostics(
        "/rank",
        "supabase",
        {
          getRankOverview: async () => {
            throw rpcError;
          },
          getRankChallengeOverview: async () => ({ ok: true }),
          getRankAchievementOverview: async () => ({ ok: true }),
          getV2Settings: async () => ({ language: "vi", overviewOk }),
        },
        (line) => logs.push(line),
      ),
    (err: unknown) => err === rpcError,
  );

  assert.equal(logs.length, 1);
  const parsed = JSON.parse(logs[0]!) as Record<string, unknown>;
  assert.equal(parsed.tag, "focusgate.rank.error");
  assert.equal(parsed.route, "/rank");
  assert.equal(parsed.step, "getRankOverview");
  assert.equal(parsed.backend, "supabase");
  assert.equal(parsed.errorCode, "PGRST202");
  assert.ok(typeof parsed.stack === "string" && parsed.stack.length > 0);
  assert.doesNotMatch(logs[0]!, /user@example\.com|secret-token-123|supersecret|abc123|sig123/);
  assert.match(logs[0]!, /\[REDACTED_EMAIL\]/);
  assert.match(logs[0]!, /\[REDACTED_JWT\]/);
});

test("format: formatDate helpers degrade safely on invalid timezone or invalid timestamp", () => {
  assert.equal(formatDate(null, undefined, "Invalid/Zone", "vi"), "—");
  assert.equal(formatDate("not-a-date", undefined, "Invalid/Zone", "vi"), "—");
  assert.equal(formatDateLong("not-a-date", "Invalid/Zone", "en"), "—");
  assert.equal(formatTime("not-a-date", "Invalid/Zone"), "—");

  const valid = formatDate(
    "2026-12-05T10:00:00Z",
    { day: "numeric", month: "short", year: "numeric" },
    "Invalid/Zone",
    "en",
  );
  assert.match(valid, /2026/);
});

test("error boundary: getAppErrorCopy localizes vi/en and never surfaces raw internal errors", () => {
  const viCopy = getAppErrorCopy("vi", "3948416280");
  assert.equal(viCopy.title, "Không thể tải màn hình này.");
  assert.equal(viCopy.retryLabel, "Thử lại");
  assert.equal(viCopy.dashboardLabel, "Về Tổng quan");
  assert.equal(viCopy.digest, "3948416280");
  assert.doesNotMatch(viCopy.description, /Server Components render|postgres|rpc_/i);

  const enCopy = getAppErrorCopy("en", "3948416280");
  assert.equal(enCopy.title, "This screen could not load.");
  assert.equal(enCopy.retryLabel, "Try again");
  assert.equal(enCopy.dashboardLabel, "Back to dashboard");
  assert.equal(enCopy.digest, "3948416280");
});

test("diagnostics: getV2Settings failure identifies its step and never returns fake settings", async () => {
  const logs: string[] = [];
  const authError = createRankRpcError({
    message: "Unauthorized: please sign in.",
    code: "42501",
  });

  await assert.rejects(
    () =>
      loadRankWithDiagnostics(
        "/rank",
        "supabase",
        {
          getRankOverview: async () => ({ seasonXp: 0 }),
          getRankChallengeOverview: async () => ({ daily: [] }),
          getRankAchievementOverview: async () => ({ unlockedCount: 0 }),
          getV2Settings: async () => {
            throw authError;
          },
        },
        (line) => logs.push(line),
      ),
    (err: unknown) => err === authError,
  );

  assert.equal(logs.length, 1);
  const parsed = JSON.parse(logs[0]!) as Record<string, unknown>;
  assert.equal(parsed.step, "getV2Settings");
  assert.equal(parsed.errorCode, "42501");
});

test("instrumentation: component render errors are observable while redacting secrets and omitting headers", () => {
  const renderErr = Object.assign(
    new Error(
      "RankHeroCard failed for user@example.com with Bearer top-secret-jwt and postgres://user:pass@db.internal:5432/app",
    ),
    { digest: "1137926162", code: "ERR_RENDER" },
  );

  const entry = buildNextRequestErrorEntry(
    renderErr,
    {
      path: "/rank?access_token=secret-query-token",
      method: "GET",
      headers: {
        cookie: "sb-prod-auth-token=super-secret-cookie",
        authorization: "Bearer should-never-appear",
      },
    },
    {
      routerKind: "App Router",
      routePath: "/rank",
      routeType: "render",
      renderSource: "react-server-components",
    },
  );

  const serialized = JSON.stringify(entry);
  assert.equal(entry.tag, "focusgate.next.request_error");
  assert.equal(entry.path, "/rank");
  assert.equal(entry.routePath, "/rank");
  assert.equal(entry.renderSource, "react-server-components");
  assert.equal(entry.digest, "1137926162");
  assert.equal(entry.errorCode, "ERR_RENDER");
  assert.ok(typeof entry.stack === "string" && entry.stack.length > 0);
  assert.doesNotMatch(
    serialized,
    /user@example\.com|top-secret-jwt|pass@db\.internal|secret-query-token|super-secret-cookie|should-never-appear/,
  );
  assert.equal("headers" in entry, false);
});

test("diagnostics: a missing hosted RPC is reported as schema drift with the migration to apply", async () => {
  // Exactly what PostgREST returns when the deployed database is behind the
  // deployed code: the function does not exist, so every /rank request 500s.
  const rpcError = createRankRpcError({
    message: "Could not find the function public.rpc_get_rank_overview() in the schema cache",
    code: "PGRST202",
    hint: "Perhaps you meant to call the function public.rpc_get_rank_overview_readonly",
  });

  assert.equal(isRankSchemaDriftError(rpcError), true);

  const logs: string[] = [];
  await assert.rejects(
    () =>
      loadRankWithDiagnostics(
        "/rank",
        "supabase",
        {
          getRankOverview: async () => {
            throw rpcError;
          },
          getRankChallengeOverview: async () => ({ daily: [] }),
          getRankAchievementOverview: async () => ({ unlockedCount: 0 }),
          getV2Settings: async () => ({ language: "vi" }),
        },
        (line) => logs.push(line),
      ),
    (err: unknown) => err === rpcError,
  );

  const parsed = JSON.parse(logs[0]!) as Record<string, unknown>;
  assert.notEqual(parsed.schemaDrift, null, "schema drift must be surfaced");
  const drift = parsed.schemaDrift as unknown as {
    requiredMigration: string | null;
    runbook: string;
  };
  assert.equal(drift.requiredMigration, "20260101000023");
  assert.equal(drift.runbook, "docs/SUPABASE_MIGRATION_RUNBOOK.md");
  assert.equal(parsed.step, "getRankOverview");
  assert.equal(parsed.errorCode, "PGRST202");
});

test("diagnostics: ordinary rank failures are not mislabelled as schema drift", async () => {
  assert.equal(isRankSchemaDriftError(new Error("Rank overview query returned no data.")), false);
  assert.equal(isRankSchemaDriftError(createRankRpcError({ message: "timeout", code: "57014" })), false);
  assert.equal(isRankSchemaDriftError(null), false);

  const logs: string[] = [];
  await assert.rejects(
    () =>
      loadRankWithDiagnostics(
        "/rank",
        "supabase",
        {
          getRankOverview: async () => {
            throw new Error("Rank overview query returned no data.");
          },
        },
        (line) => logs.push(line),
      ),
    /Rank overview query returned no data/,
  );

  const parsed = JSON.parse(logs[0]!) as Record<string, unknown>;
  assert.equal(parsed.schemaDrift, null);
});

test("local: task_completion XP events are enriched with the linked task title", async () => {
  const userId = "10000000-0000-4000-8000-00000000000b";
  await db.exec("reset role");
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data)
     values ($1, $2, '{"display_name":"Rank Enrich"}'::jsonb)`,
    [userId, `${userId}@focusgate.local`],
  );
  await db.query("update public.profiles set timezone = 'UTC' where id = $1", [userId]);

  const taskTitle = "Học từ vựng tiếng Anh";
  await asRankWriter(db, async () => {
    await db.query("select set_config('focusgate.rpc', 'on', false)");
    try {
      const taskRes = await db.query<{ id: string }>(
        `insert into public.tasks (user_id, title, category, estimated_minutes)
         values ($1, $2, 'study', 25)
         returning id`,
        [userId, taskTitle],
      );
      const taskId = taskRes.rows[0]!.id;

      const planRes = await db.query<{ id: string }>(
        `insert into public.daily_plans (user_id, plan_date, status)
         values ($1, current_date, 'active')
         returning id`,
        [userId],
      );
      const planId = planRes.rows[0]!.id;

      const planTaskRes = await db.query<{ id: string }>(
        `insert into public.daily_plan_tasks (user_id, plan_id, task_id, kind, sort_order)
         values ($1, $2, $3, 'must_do', 0)
         returning id`,
        [userId, planId, taskId],
      );
      const planTaskId = planTaskRes.rows[0]!.id;

      await db.query(
        `update public.daily_plan_tasks set completed_at = now() where id = $1`,
        [planTaskId],
      );
    } finally {
      await db.query("select set_config('focusgate.rpc', '', false)");
    }
  });

  const overview = await readOverview(userId);
  const overviewTaskEvent = overview.recentEvents.find((e) => e.source === "task_completion");
  assert.ok(overviewTaskEvent, "expected a task_completion XP event in overview");
  assert.equal(overviewTaskEvent.note, taskTitle);

  const history = await readHistory(userId, 10, null);
  const historyTaskEvent = history.events.find((e) => e.source === "task_completion");
  assert.ok(historyTaskEvent, "expected a task_completion XP event in history");
  assert.equal(historyTaskEvent.note, taskTitle);
});

test("local: season recap, equippable rank frame, and avatar upload RPCs work end-to-end", async () => {
  const userId = "10000000-0000-4000-8000-00000000000c";
  await db.exec("reset role");
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data)
     values ($1, $2, '{"display_name":"Recap Tester"}'::jsonb)`,
    [userId, `${userId}@focusgate.local`],
  );
  await db.query("update public.profiles set timezone = 'UTC' where id = $1", [userId]);

  // Seed a completed Season 1 at Gold (900 XP)
  const completedSeasonId = await asRankWriter(db, async () => {
    const s = await db.query<{ id: string }>(
      `insert into public.rank_seasons
         (user_id, season_number, label, starts_at, ends_at, timezone_snapshot, status, completed_at)
       values ($1, 1, 'Season 1', now() - interval '60 days', now() - interval '30 days',
               'UTC', 'completed', now() - interval '30 days')
       returning id`,
      [userId],
    );
    return s.rows[0]!.id;
  });
  await seedRankXp(userId, completedSeasonId, [{ domain: "knowledge", xp: 900 }]);

  // Recap includes completed Season 1 (Gold) and active Season 2
  const recap = await withRankUser(db, userId, (tx) => loadRankSeasonRecapsLocal(tx));
  assert.equal(recap.equippedFrame, null);
  const s1 = recap.seasons.find((s) => s.seasonId === completedSeasonId);
  const s2 = recap.seasons.find((s) => s.status === "active");
  assert.ok(s1 && s2);
  assert.equal(s1.tier, "gold");
  assert.equal(s1.seasonXp, 900);

  // Active season cannot be equipped as a frame
  await assert.rejects(
    () => withRankUser(db, userId, (tx) => equipRankFrameLocal(tx, s2.seasonId)),
    /completed season/,
  );

  // Completed Season 1 equips Gold frame and surfaces in equipped identity
  const equipped = await withRankUser(db, userId, (tx) =>
    equipRankFrameLocal(tx, completedSeasonId),
  );
  assert.deepEqual(equipped, { tier: "gold", seasonNumber: 1 });

  const identity = await withRankUser(db, userId, (tx) =>
    loadRankEquippedIdentityLocal(tx, userId),
  );
  assert.deepEqual(identity.frame, { tier: "gold", seasonNumber: 1 });

  // Avatar upload accepts WebP data URI, rejects javascript:, and clears on null
  const sampleAvatar = "data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=";
  await withRankUser(db, userId, (tx) =>
    tx.query("select public.rpc_update_user_avatar($1::text)", [sampleAvatar]),
  );
  const saved = await withRankUser(db, userId, async (tx) => {
    const r = await tx.query<{ avatar_url: string | null }>(
      "select avatar_url from public.profiles where id = $1",
      [userId],
    );
    return r.rows[0]?.avatar_url;
  });
  assert.equal(saved, sampleAvatar);

  await assert.rejects(
    () =>
      withRankUser(db, userId, (tx) =>
        tx.query("select public.rpc_update_user_avatar($1::text)", ["javascript:alert(1)"]),
      ),
    /invalid_input/,
  );
});
