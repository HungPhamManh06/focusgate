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

/** Reads the user-facing `note` out of an event's metadata blob. */
export function noteFromMetadata(metadata: unknown): string | null {
  if (!isJsonObject(metadata)) return null;
  return toNullableString(metadata.note);
}

/**
 * Parses a value that may arrive as a JSON number or as a numeric string
 * (`bigint`/`numeric` columns and jsonb casts both show up as strings).
 *
 * Returns 0 for a missing value; rejects NaN, Infinity, fractions and garbage
 * instead of leaking them into a rank calculation. A fraction is rejected, not
 * truncated: `12.9` is a broken payload, and silently turning it into `12`
 * would hide a data bug behind a plausible-looking balance.
 */
export function toRankInteger(value: unknown, field: string): number {
  if (value === null || value === undefined) return 0;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw invalidRankData(`${field} is not a finite number`);
    if (!Number.isInteger(value)) throw invalidRankData(`${field} is not an integer`);
    if (!Number.isSafeInteger(value)) throw invalidRankData(`${field} is out of range`);
    return value;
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

/**
 * Maps the `rpc_ensure_current_rank_season()` payload to the shared contract.
 *
 * `timezone` is carried through deliberately: season days are local dates of
 * that zone, so dropping it here would make `getSeasonProgress()` fall back to
 * UTC and count a different number of days than the season really has.
 */
export function mapRankSeasonPayload(payload: unknown): RankSeason {
  if (!isJsonObject(payload)) throw invalidRankData("season payload is not an object");
  const timezone = toNullableString(payload.timezone);
  return {
    id: readIdentifier(payload, ["seasonId", "id"], "season.id"),
    label: requireString(payload, "label", "season"),
    startsAt: toRankTimestamp(payload.startsAt, "season.startsAt"),
    endsAt: toRankTimestamp(payload.endsAt, "season.endsAt"),
    lengthDays: toXpBalance(payload.lengthDays, "season.lengthDays"),
    ...(timezone === null ? {} : { timezone }),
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
    recentEvents: events,
    season,
    updatedAt:
      payload.updatedAt === null || payload.updatedAt === undefined
        ? (seasonWindow?.startsAt ?? now.toISOString())
        : toRankTimestamp(payload.updatedAt, "updatedAt"),
  };
}

/**
 * Fills in missing `note` fields on `task_completion` and `focus_session`
 * events with the linked task's title so recent activity and XP history always
 * show which task earned the XP. Read-only, RLS-scoped, and non-fatal.
 */
export async function enrichRankXpEventsLocal(
  db: PGlite,
  userId: string,
  events: RankXpEvent[],
): Promise<RankXpEvent[]> {
  const planTaskIds = Array.from(
    new Set(
      events
        .filter((e) => e.source === "task_completion" && !e.note && e.sourceId)
        .map((e) => e.sourceId as string),
    ),
  );
  const focusSessionIds = Array.from(
    new Set(
      events
        .filter((e) => e.source === "focus_session" && !e.note && e.sourceId)
        .map((e) => e.sourceId as string),
    ),
  );

  if (planTaskIds.length === 0 && focusSessionIds.length === 0) {
    return events;
  }

  const planTaskTitles = new Map<string, string>();
  const focusSessionLabels = new Map<string, string>();

  try {
    if (planTaskIds.length > 0) {
      const res = await db.query<{ id: string; title: string }>(
        `select dpt.id, t.title
           from public.daily_plan_tasks dpt
           join public.tasks t on t.id = dpt.task_id and t.user_id = dpt.user_id
          where dpt.user_id = $1
            and dpt.id = any($2::uuid[])`,
        [userId, planTaskIds],
      );
      for (const row of res.rows) {
        if (row.title && row.title.trim().length > 0) {
          planTaskTitles.set(row.id, row.title.trim());
        }
      }
    }

    if (focusSessionIds.length > 0) {
      const res = await db.query<{ id: string; title: string; credited_minutes: number | null }>(
        `select fs.id, t.title, fs.credited_minutes
           from public.focus_sessions fs
           join public.tasks t on t.id = fs.task_id and t.user_id = fs.user_id
          where fs.user_id = $1
            and fs.id = any($2::uuid[])`,
        [userId, focusSessionIds],
      );
      for (const row of res.rows) {
        const title = row.title?.trim();
        if (!title) continue;
        const mins = typeof row.credited_minutes === "number" && row.credited_minutes > 0
          ? row.credited_minutes
          : null;
        focusSessionLabels.set(row.id, mins ? `${title} · ${mins}m` : title);
      }
    }
  } catch {
    return events;
  }

  return events.map((event) => {
    if (event.note || !event.sourceId) return event;
    if (event.source === "task_completion") {
      const title = planTaskTitles.get(event.sourceId);
      return title ? { ...event, note: title } : event;
    }
    if (event.source === "focus_session") {
      const label = focusSessionLabels.get(event.sourceId);
      return label ? { ...event, note: label } : event;
    }
    return event;
  });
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
  const overview = mapRankOverviewPayload(row.res, userId);
  return {
    ...overview,
    recentEvents: await enrichRankXpEventsLocal(db, userId, overview.recentEvents),
  };
}

/** Pure write-free read for native clients; never materializes a season row. */
export async function loadRankOverviewReadOnlyLocal(
  db: PGlite,
  userId: string,
): Promise<RankOverview> {
  const result = await db.query<{ res: unknown }>(
    "select public.rpc_get_rank_overview_readonly() as res",
  );
  const row = result.rows[0];
  if (!row) throw new Error("Rank overview read-only query returned no row.");
  const overview = mapRankOverviewPayload(row.res, userId);
  return {
    ...overview,
    recentEvents: await enrichRankXpEventsLocal(db, userId, overview.recentEvents),
  };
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

// ---------------------------------------------------------------------------
// XP history – stable keyset pagination
// ---------------------------------------------------------------------------

export const RANK_HISTORY_DEFAULT_LIMIT = 20;
export const RANK_HISTORY_MAX_LIMIT = 50;

/** Position in the `(created_at DESC, id DESC)` order, with microsecond exactness. */
export interface RankHistoryCursor {
  createdAt: string;
  id: string;
}

export interface RankXpHistoryPage {
  events: RankXpEvent[];
  /** Opaque cursor for the next page, or null at the end of the history. */
  nextCursor: string | null;
}

/**
 * Clamps a requested page size into `1..50`. Missing, NaN and infinite values
 * fall back to the default instead of producing an unbounded query.
 */
export function normalizeRankHistoryLimit(limit?: number | null): number {
  if (typeof limit !== "number" || !Number.isFinite(limit)) {
    return RANK_HISTORY_DEFAULT_LIMIT;
  }
  return Math.min(RANK_HISTORY_MAX_LIMIT, Math.max(1, Math.trunc(limit)));
}

const UUID_PATTERN = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/**
 * Cursors carry the full-precision `created_at` string, not a millisecond
 * Date: truncating microseconds could skip or repeat rows that share a
 * millisecond.
 */
export function encodeRankHistoryCursor(cursor: RankHistoryCursor): string {
  return Buffer.from(`${cursor.createdAt}|${cursor.id}`, "utf8").toString("base64url");
}

/**
 * Decodes a cursor produced by `encodeRankHistoryCursor`. A missing cursor
 * means "first page"; a malformed one throws rather than silently restarting
 * the page and duplicating rows for the caller.
 */
export function decodeRankHistoryCursor(value?: string | null): RankHistoryCursor | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string") throw new Error("Invalid rank history cursor.");

  const raw = Buffer.from(value, "base64url").toString("utf8");
  const separator = raw.lastIndexOf("|");
  if (separator <= 0) throw new Error("Invalid rank history cursor.");

  const createdAt = raw.slice(0, separator);
  const id = raw.slice(separator + 1);
  if (Number.isNaN(Date.parse(createdAt)) || !UUID_PATTERN.test(id)) {
    throw new Error("Invalid rank history cursor.");
  }

  return { createdAt, id };
}

interface RankHistoryRow {
  id: string;
  domain: string;
  xp: number;
  source: string;
  source_id: string | null;
  occurred_at: string;
  note: string | null;
}

/**
 * One page of the local XP history, newest first.
 *
 * Reads `limit + 1` rows so `nextCursor` is known without a second query, and
 * pages with a keyset comparison on `(created_at, id)` instead of OFFSET, so a
 * new event arriving between pages cannot shift the window.
 */
export async function loadRankXpHistoryLocal(
  db: PGlite,
  userId: string,
  limit?: number | null,
  cursor: RankHistoryCursor | null = null,
): Promise<RankXpHistoryPage> {
  const pageSize = normalizeRankHistoryLimit(limit);
  const params: unknown[] = [userId];
  let keyset = "";

  if (cursor) {
    params.push(cursor.createdAt);
    const timestamp = `$${params.length}::timestamptz`;
    params.push(cursor.id);
    const id = `$${params.length}::uuid`;
    keyset = `and (created_at < ${timestamp}
                   or (created_at = ${timestamp} and id < ${id}))`;
  }

  params.push(pageSize + 1);
  const result = await db.query<RankHistoryRow>(
    `select id, domain, xp, source, source_id,
            to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as occurred_at,
            metadata ->> 'note' as note
       from public.rank_xp_ledger
      where user_id = $1 ${keyset}
      order by created_at desc, id desc
      limit $${params.length}`,
    params,
  );

  const rows = result.rows.slice(0, pageSize);
  const last = rows[rows.length - 1];
  const nextCursor =
    result.rows.length > pageSize && last
      ? encodeRankHistoryCursor({ createdAt: last.occurred_at, id: last.id })
      : null;

  const mappedEvents = rows.map((row) => mapRankXpEvent(row, userId));
  return {
    events: await enrichRankXpEventsLocal(db, userId, mappedEvents),
    nextCursor,
  };
}
