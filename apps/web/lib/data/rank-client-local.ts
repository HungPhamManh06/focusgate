import type { PGlite } from "@electric-sql/pglite";
import type { RankClientAchievementActivity } from "@focusgate/shared-contracts";
import {
  RANK_CLIENT_MAX_RECENT_ACHIEVEMENTS,
  isValidRankIsoTimestamp,
} from "@focusgate/shared-contracts";

/**
 * Local PGlite read for the native "recent achievements" band, plus the payload
 * mapping both backends share (Phase 8).
 *
 * Like the other `*-local.ts` modules this one has no `server-only` marker, so
 * the Node test runner can drive `rpc_get_rank_recent_achievements()` against
 * PGlite. Nothing here evaluates achievements, grants XP or writes: the RPC is
 * a projection of unlocks that already exist.
 */

function invalid(context: string): Error {
  return new Error(`Invalid rank achievement activity: ${context}`);
}

function asRecord(value: unknown, context: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw invalid(`${context} is not an object`);
  }
  return value as Record<string, unknown>;
}

function requiredString(record: Record<string, unknown>, key: string, context: string): string {
  const value = record[key];
  if (typeof value !== "string" || value.trim().length === 0) {
    throw invalid(`${context}.${key} is missing`);
  }
  return value;
}

function optionalString(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}

function count(record: Record<string, unknown>, key: string, context: string): number {
  const value = record[key];
  if (typeof value !== "number" || !Number.isFinite(value) || !Number.isInteger(value) || value < 0) {
    throw invalid(`${context}.${key} is not a non-negative integer`);
  }
  return value;
}

function timestamp(record: Record<string, unknown>, key: string, context: string): string {
  const value = requiredString(record, key, context);
  if (!isValidRankIsoTimestamp(value)) throw invalid(`${context}.${key} is not a valid date`);
  return value;
}

export function mapRankRecentAchievements(payload: unknown): RankClientAchievementActivity[] {
  if (payload === null || payload === undefined) return [];
  if (!Array.isArray(payload)) throw invalid("payload is not an array");
  if (payload.length > RANK_CLIENT_MAX_RECENT_ACHIEVEMENTS) {
    throw invalid(`payload has more than ${RANK_CLIENT_MAX_RECENT_ACHIEVEMENTS} entries`);
  }

  return payload.map((row, index) => {
    const context = `recent[${index}]`;
    const record = asRecord(row, context);
    return {
      achievementTitle: requiredString(record, "achievementTitle", context),
      achievementTitleVi: optionalString(record, "achievementTitleVi"),
      cosmeticTitle: optionalString(record, "cosmeticTitle"),
      cosmeticTitleVi: optionalString(record, "cosmeticTitleVi"),
      cosmeticIcon: optionalString(record, "cosmeticIcon"),
      cosmeticColor: optionalString(record, "cosmeticColor"),
      unlockedAt: timestamp(record, "unlockedAt", context),
      xpGranted: count(record, "xpGranted", context),
    };
  });
}

export async function loadRankRecentAchievementsLocal(
  db: PGlite,
  limit = RANK_CLIENT_MAX_RECENT_ACHIEVEMENTS,
): Promise<RankClientAchievementActivity[]> {
  const result = await db.query<{ res: unknown }>(
    "select public.rpc_get_rank_recent_achievements($1::integer) as res",
    [limit],
  );
  const row = result.rows[0];
  if (!row) return [];
  return mapRankRecentAchievements(row.res);
}
