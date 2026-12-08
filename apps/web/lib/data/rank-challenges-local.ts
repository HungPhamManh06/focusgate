import type { PGlite } from "@electric-sql/pglite";
import type {
  RankBoss,
  RankBossStatus,
  RankChallengeOverview,
  RankDomain,
  RankQuest,
  RankQuestDifficulty,
  RankQuestMetric,
  RankQuestPeriod,
  RankQuestStatus,
} from "@focusgate/shared-contracts";
import {
  RANK_DOMAINS,
  RANK_QUEST_DIFFICULTIES,
  RANK_QUEST_METRICS,
  RANK_QUEST_PERIODS,
  RANK_QUEST_STATUSES,
} from "../domain/rank-config.ts";
import { toRankInteger } from "./rank-local.ts";

/**
 * Local PGlite read path for LIFE RANK challenges and the payload → contract
 * mapping that both backends share.
 *
 * Like `rank-local.ts`, this module carries no `server-only` marker and no `@/`
 * alias, so `apps/web/tests/rank-challenges.test.ts` can import it directly and
 * exercise the real RPC against PGlite.
 *
 * Everything here is read-only. Quest and boss state is written only by the
 * SECURITY DEFINER functions in migration 0024.
 */

type JsonObject = Record<string, unknown>;

export const RANK_CHALLENGE_DAILY_CAP_FALLBACK = 120;

function invalidChallengeData(context: string): Error {
  return new Error(`Invalid rank challenge data: ${context}`);
}

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireString(record: JsonObject, key: string, context: string): string {
  const value = record[key];
  if (typeof value !== "string" || value.trim().length === 0) {
    throw invalidChallengeData(`${context}.${key} is missing`);
  }
  return value;
}

function toNullableString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function toTimestamp(value: unknown, field: string): string {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) throw invalidChallengeData(`${field} is not a valid date`);
    return value.toISOString();
  }
  if (typeof value !== "string" || value.trim().length === 0) {
    throw invalidChallengeData(`${field} is missing`);
  }
  if (Number.isNaN(Date.parse(value))) throw invalidChallengeData(`${field} is not a valid date`);
  return value;
}

function toOptionalTimestamp(value: unknown, field: string): string | null {
  if (value === null || value === undefined) return null;
  return toTimestamp(value, field);
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], field: string): T {
  if (typeof value === "string" && (allowed as readonly string[]).includes(value)) {
    return value as T;
  }
  throw invalidChallengeData(`${field} is not a recognised value`);
}

function toTarget(value: unknown, field: string): number {
  const parsed = toRankInteger(value, field);
  if (parsed <= 0) throw invalidChallengeData(`${field} must be positive`);
  return parsed;
}

function toNonNegative(value: unknown, field: string): number {
  const parsed = toRankInteger(value, field);
  if (parsed < 0) throw invalidChallengeData(`${field} cannot be negative`);
  return parsed;
}

function toArray(value: unknown, field: string): unknown[] {
  if (value === null || value === undefined) return [];
  if (!Array.isArray(value)) throw invalidChallengeData(`${field} is not an array`);
  return value;
}

/**
 * Maps one quest row. Progress is clamped to `target` only when it is already a
 * valid integer; a malformed payload throws instead of being "repaired", so a
 * broken server payload never renders a plausible but wrong progress bar.
 */
export function mapRankQuest(row: unknown, context = "quest"): RankQuest {
  if (!isJsonObject(row)) throw invalidChallengeData(`${context} is not an object`);

  const target = toTarget(row.target, `${context}.target`);
  const progress = Math.min(toNonNegative(row.progress, `${context}.progress`), target);
  const status = oneOf<RankQuestStatus>(row.status, RANK_QUEST_STATUSES, `${context}.status`);
  const completedAt = toOptionalTimestamp(row.completedAt, `${context}.completedAt`);

  if (status === "completed" && completedAt === null) {
    throw invalidChallengeData(`${context}.completedAt is missing for a completed quest`);
  }
  if (status !== "completed" && completedAt !== null) {
    throw invalidChallengeData(`${context}.completedAt is set on a ${status} quest`);
  }

  const startsAt = toTimestamp(row.startsAt, `${context}.startsAt`);
  const expiresAt = toTimestamp(row.expiresAt, `${context}.expiresAt`);
  if (Date.parse(startsAt) >= Date.parse(expiresAt)) {
    throw invalidChallengeData(`${context} window is inverted`);
  }

  return {
    id: requireString(row, "id", context),
    title: requireString(row, "title", context),
    titleVi: toNullableString(row.titleVi),
    description: toNullableString(row.description),
    descriptionVi: toNullableString(row.descriptionVi),
    domain: oneOf<RankDomain>(row.domain, RANK_DOMAINS, `${context}.domain`),
    difficulty: oneOf<RankQuestDifficulty>(
      row.difficulty,
      RANK_QUEST_DIFFICULTIES,
      `${context}.difficulty`,
    ),
    metric: oneOf<RankQuestMetric>(row.metric, RANK_QUEST_METRICS, `${context}.metric`),
    target,
    progress,
    xpReward: toNonNegative(row.xpReward, `${context}.xpReward`),
    period: oneOf<RankQuestPeriod>(row.period, RANK_QUEST_PERIODS, `${context}.period`),
    periodKey: requireString(row, "periodKey", context),
    seasonId: toNullableString(row.seasonId),
    startsAt,
    expiresAt,
    status,
    completedAt,
    xpGranted: toNonNegative(row.xpGranted, `${context}.xpGranted`),
  };
}

export function mapRankBoss(row: unknown, context = "boss"): RankBoss {
  if (!isJsonObject(row)) throw invalidChallengeData(`${context} is not an object`);

  const target = toTarget(row.target, `${context}.target`);
  const progress = Math.min(toNonNegative(row.progress, `${context}.progress`), target);
  const status = oneOf<RankBossStatus>(
    row.status,
    ["active", "defeated", "expired"] as const,
    `${context}.status`,
  );
  const defeatedAt = toOptionalTimestamp(row.defeatedAt, `${context}.defeatedAt`);

  if (status === "defeated" && defeatedAt === null) {
    throw invalidChallengeData(`${context}.defeatedAt is missing for a defeated boss`);
  }
  if (status !== "defeated" && defeatedAt !== null) {
    throw invalidChallengeData(`${context}.defeatedAt is set on a ${status} boss`);
  }

  const startsAt = toTimestamp(row.startsAt, `${context}.startsAt`);
  const endsAt = toTimestamp(row.endsAt, `${context}.endsAt`);
  if (Date.parse(startsAt) >= Date.parse(endsAt)) {
    throw invalidChallengeData(`${context} window is inverted`);
  }

  return {
    id: requireString(row, "id", context),
    title: requireString(row, "title", context),
    titleVi: toNullableString(row.titleVi),
    description: toNullableString(row.description),
    descriptionVi: toNullableString(row.descriptionVi),
    domain: oneOf<RankDomain>(row.domain, RANK_DOMAINS, `${context}.domain`),
    metric: oneOf<RankQuestMetric>(row.metric, RANK_QUEST_METRICS, `${context}.metric`),
    target,
    progress,
    xpReward: toNonNegative(row.xpReward, `${context}.xpReward`),
    status,
    startsAt,
    endsAt,
    defeatedAt,
    xpGranted: toNonNegative(row.xpGranted, `${context}.xpGranted`),
  };
}

/**
 * Maps `rpc_get_rank_challenges()` to `RankChallengeOverview`.
 *
 * `userId` always comes from the authenticated session, never from the payload.
 * A missing daily/weekly/boss value is mapped to an empty list or `null`; a
 * malformed one throws, because silently showing "no quests" would hide a
 * backend failure.
 */
export function mapRankChallengeOverview(payload: unknown, userId: string): RankChallengeOverview {
  if (!isJsonObject(payload)) throw invalidChallengeData("overview payload is not an object");

  const bossRaw = payload.boss;
  if (bossRaw !== null && bossRaw !== undefined && !isJsonObject(bossRaw)) {
    throw invalidChallengeData("overview.boss is not an object");
  }

  return {
    userId,
    seasonId: requireString(payload, "seasonId", "overview"),
    timezone: requireString(payload, "timezone", "overview"),
    daily: toArray(payload.daily, "overview.daily").map((row, index) =>
      mapRankQuest(row, `daily[${index}]`),
    ),
    weekly: toArray(payload.weekly, "overview.weekly").map((row, index) =>
      mapRankQuest(row, `weekly[${index}]`),
    ),
    boss:
      bossRaw === null || bossRaw === undefined ? null : mapRankBoss(bossRaw),
    history: toArray(payload.history, "overview.history").map((row, index) =>
      mapRankQuest(row, `history[${index}]`),
    ),
    dailyXp: toNonNegative(payload.dailyXp, "overview.dailyXp"),
    dailyCap:
      payload.dailyCap === null || payload.dailyCap === undefined
        ? RANK_CHALLENGE_DAILY_CAP_FALLBACK
        : toNonNegative(payload.dailyCap, "overview.dailyCap"),
    updatedAt:
      payload.updatedAt === null || payload.updatedAt === undefined
        ? new Date().toISOString()
        : toTimestamp(payload.updatedAt, "overview.updatedAt"),
  };
}

/**
 * Local read of the challenge overview. Runs inside an `authenticated`
 * transaction with `request.jwt.claim.sub` set (see `withUser`), so `auth.uid()`
 * and RLS behave exactly as they do behind PostgREST.
 */
export async function loadRankChallengesLocal(
  db: PGlite,
  userId: string,
): Promise<RankChallengeOverview> {
  const result = await db.query<{ res: unknown }>(
    "select public.rpc_get_rank_challenges() as res",
  );
  const row = result.rows[0];
  if (!row) throw new Error("Rank challenge query returned no row.");
  return mapRankChallengeOverview(row.res, userId);
}

/** Pure write-free challenge read for native clients; never materializes rows. */
export async function loadRankChallengesReadOnlyLocal(
  db: PGlite,
  userId: string,
): Promise<RankChallengeOverview> {
  const result = await db.query<{ res: unknown }>(
    "select public.rpc_get_rank_challenges_readonly() as res",
  );
  const row = result.rows[0];
  if (!row) throw new Error("Rank challenge read-only query returned no row.");
  return mapRankChallengeOverview(row.res, userId);
}
