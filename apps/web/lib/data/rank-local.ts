import type { PGlite } from "@electric-sql/pglite";
import type {
  RankDomain,
  RankOverview,
  RankSeason,
  RankSeasonProgress,
  RankSeasonStatus,
  RankXpEvent,
  RankXpSource,
} from "@focusgate/shared-contracts";
import {
  buildRankDomainStats,
  getRankProgress,
  getSeasonProgress,
  type RankDomainTotal,
} from "../domain/rank-engine.ts";
import { RANK_DOMAINS, RANK_XP_SOURCES } from "../domain/rank-config.ts";

/**
 * Local PGlite read path for LIFE RANK and the payload → contract mapping that
 * both backends share.
 *
 * This module deliberately carries no `server-only` marker and no `@/` path
 * alias: `apps/web/tests/rank-data.test.ts` imports it directly with Node's
 * type stripping to exercise the real SQL against PGlite, exactly like
 * `lib/db/migrations.ts` is tested. Production reads go through `rank.ts`,
 * which is `server-only` and chooses between Supabase and this module.
 *
 * Everything here is read-only. XP is only ever written by the database
 * triggers introduced in migration 0022.
 */

type JsonObject = Record<string, unknown>;

function invalidRankData(context: string): Error {
  return new Error(`Invalid rank data: ${context}`);
}

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireString(record: JsonObject, key: string, context: string): string {
  const value = record[key];
  if (typeof value !== "string" || value.length === 0) {
    throw invalidRankData(`${context}.${key} is missing`);
  }
  return value;
}

function readIdentifier(record: JsonObject, keys: readonly string[], context: string): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.length > 0) return value;
  }
  throw invalidRankData(`${context} is missing`);
}

function toNullableString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

/**
 * Parses a value that may arrive as a JSON number or as a numeric string
 * (`bigint`/`numeric` columns and jsonb casts both show up as strings).
 * Returns 0 for a missing value; rejects NaN, Infinity, fractions and garbage
 * instead of leaking them into a rank calculation.
 */
export function toRankInteger(value: unknown, field: string): number {
  if (value === null || value === undefined) return 0;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw invalidRankData(`${field} is not a finite number`);
    const truncated = Math.trunc(value);
    if (!Number.isSafeInteger(truncated)) throw invalidRankData(`${field} is out of range`);
    return truncated;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!/^[+-]?\d+$/.test(trimmed)) throw invalidRankData(`${field} is not an integer`);
    const parsed = Number.parseInt(trimmed, 10);
    if (!Number.isSafeInteger(parsed)) throw invalidRankData(`${field} is out of range`);
    return parsed;
  }
  throw invalidRankData(`${field} is not numeric`);
}

/** XP balances are never displayed as negative; the ladder clamps at 0. */
function toXpBalance(value: unknown, field: string): number {
  return Math.max(0, toRankInteger(value, field));
}

function toRankTimestamp(value: unknown, field: string): string {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) throw invalidRankData(`${field} is not a valid date`);
    return value.toISOString();
  }
  if (typeof value !== "string" || value.trim().length === 0) {
    throw invalidRankData(`${field} is missing`);
  }
  if (Number.isNaN(Date.parse(value))) throw invalidRankData(`${field} is not a valid date`);
  return value;
}

function toRankDomain(value: unknown): RankDomain {
  if (typeof value === "string" && (RANK_DOMAINS as readonly string[]).includes(value)) {
    return value as RankDomain;
  }
  throw invalidRankData("unknown rank domain");
}

function toRankXpSource(value: unknown): RankXpSource {
  if (typeof value === "string" && (RANK_XP_SOURCES as readonly string[]).includes(value)) {
    return value as RankXpSource;
  }
  throw invalidRankData("unknown XP source");
}

/** Maps the `rpc_ensure_current_rank_season()` payload to the shared contract. */
export function mapRankSeasonPayload(payload: unknown): RankSeason {
  if (!isJsonObject(payload)) throw invalidRankData("season payload is not an object");
  return {
    id: readIdentifier(payload, ["seasonId", "id"], "season.id"),
    label: requireString(payload, "label", "season"),
    startsAt: toRankTimestamp(payload.startsAt, "season.startsAt"),
    endsAt: toRankTimestamp(payload.endsAt, "season.endsAt"),
    lengthDays: toXpBalance(payload.lengthDays, "season.lengthDays"),
  };
}

/**
 * Maps one XP event row to `RankXpEvent`.
 *
 * Accepts the RPC shape (`sourceId`, `occurredAt`) and the raw column shape
 * (`source_id`, `created_at`) so the overview payload, the paginated history
 * SELECT and any future server-side caller share one validation path.
 * `userId` is always supplied by the data layer from the authenticated session;
 * it is never read from the payload.
 */
export function mapRankXpEvent(row: unknown, userId: string): RankXpEvent {
  if (!isJsonObject(row)) throw invalidRankData("xp event is not an object");

  return {
    id: readIdentifier(row, ["id"], "xp event id"),
    userId,
    domain: toRankDomain(row.domain),
    xp: toRankInteger(row.xp, "xp event xp"),
    source: toRankXpSource(row.source),
    sourceId: toNullableString(row.sourceId ?? row.source_id),
    occurredAt: toRankTimestamp(row.occurredAt ?? row.occurred_at ?? row.created_at, "xp event occurredAt"),
    note: toNullableString(row.note),
  };
}

/**
 * Maps `rpc_get_rank_overview()` (or an equivalent local payload) to the
 * shared `RankOverview` contract.
 *
 * Rank is always derived from `seasonXp`, never from `lifetimeXp`. Domain
 * stats come from the SQL aggregate and go through the same
 * `buildRankDomainStats` the in-memory engine uses, so both paths agree.
 * Malformed values throw: the read layer must never quietly render fake XP.
 */
export function mapRankOverviewPayload(
  payload: unknown,
  userId: string,
  now: Date = new Date(),
): RankOverview {
  if (!isJsonObject(payload)) throw invalidRankData("overview payload is not an object");

  let season: RankSeasonProgress | null = null;
  let seasonWindow: RankSeason | null = null;

  const rawSeason = payload.season;
  if (rawSeason !== null && rawSeason !== undefined) {
    if (!isJsonObject(rawSeason)) throw invalidRankData("overview.season is not an object");
    seasonWindow = mapRankSeasonPayload(rawSeason);

    const seasonNumber =
      rawSeason.seasonNumber === null || rawSeason.seasonNumber === undefined
        ? null
        : toRankInteger(rawSeason.seasonNumber, "season.seasonNumber");
    const timezone = toNullableString(rawSeason.timezone);
    const status: RankSeasonStatus | null =
      rawSeason.status === "active" || rawSeason.status === "completed" ? rawSeason.status : null;

    season = {
      ...getSeasonProgress(seasonWindow, now),
      ...(seasonNumber === null ? {} : { seasonNumber }),
      ...(timezone === null ? {} : { timezone }),
      ...(status === null ? {} : { status }),
    };
  }

  const seasonXp = season === null ? 0 : toXpBalance(payload.seasonXp, "seasonXp");
  const lifetimeXp = toXpBalance(payload.lifetimeXp, "lifetimeXp");

  const domainTotals: RankDomainTotal[] = [];
  const rawDomains = payload.domains;
  if (rawDomains !== null && rawDomains !== undefined) {
    if (!Array.isArray(rawDomains)) throw invalidRankData("overview.domains is not an array");
    for (const entry of rawDomains) {
      if (!isJsonObject(entry)) throw invalidRankData("overview.domains[] is not an object");
      domainTotals.push({
        domain: toRankDomain(entry.domain),
        xp: toRankInteger(entry.xp, "domains[].xp"),
        eventCount: Math.max(0, toRankInteger(entry.eventCount, "domains[].eventCount")),
      });
    }
  }

  const events: RankXpEvent[] = [];
  const rawEvents = payload.recentEvents;
  if (rawEvents !== null && rawEvents !== undefined) {
    if (!Array.isArray(rawEvents)) throw invalidRankData("overview.recentEvents is not an array");
    for (const entry of rawEvents) {
      events.push(mapRankXpEvent(entry, userId));
    }
  }

  return {
    userId,
    seasonXp,
    lifetimeXp,
    rank: getRankProgress(seasonXp),
    domains: buildRankDomainStats(domainTotals),
    season,
    updatedAt:
      payload.updatedAt === null || payload.updatedAt === undefined
        ? (seasonWindow?.startsAt ?? now.toISOString())
        : toRankTimestamp(payload.updatedAt, "updatedAt"),
  };
}

/**
 * Local read of the overview. Runs inside an `authenticated` transaction with
 * `request.jwt.claim.sub` set (see `withUser`), so `auth.uid()` and RLS behave
 * exactly as they do behind PostgREST.
 */
export async function loadRankOverviewLocal(db: PGlite, userId: string): Promise<RankOverview> {
  const result = await db.query<{ res: unknown }>(
    "select public.rpc_get_rank_overview() as res",
  );
  const row = result.rows[0];
  if (!row) throw new Error("Rank overview query returned no row.");
  return mapRankOverviewPayload(row.res, userId);
}

/** Local read of the current season, materialising it through the same RPC. */
export async function loadRankSeasonLocal(db: PGlite): Promise<RankSeason> {
  const result = await db.query<{ res: unknown }>(
    "select public.rpc_ensure_current_rank_season() as res",
  );
  const row = result.rows[0];
  if (!row) throw new Error("Rank season query returned no row.");
  return mapRankSeasonPayload(row.res);
}
