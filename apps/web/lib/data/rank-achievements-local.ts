import type { PGlite } from "@electric-sql/pglite";
import type {
  RankAchievementCategory,
  RankAchievementConditionType,
  RankAchievementDefinition,
  RankAchievementEntry,
  RankAchievementOverview,
  RankAchievementProgress,
  RankAchievementScope,
  RankAchievementStatus,
  RankDomain,
  RankEquippedCosmetics,
  RankEquippedIdentity,
  RankEquipSlot,
  RankTier,
  RankUnlock,
  RankUnlockRarity,
  RankUnlockType,
} from "@focusgate/shared-contracts";
import {
  RANK_ACHIEVEMENT_CATEGORIES,
  RANK_ACHIEVEMENT_CONDITION_TYPES,
  RANK_ACHIEVEMENT_SCOPES,
  RANK_DOMAINS,
  RANK_TIERS,
  RANK_UNLOCK_RARITIES,
  RANK_UNLOCK_TYPES,
} from "../domain/rank-config.ts";
import { toRankInteger } from "./rank-local.ts";

/**
 * Local PGlite read/write path for LIFE RANK achievements and the payload →
 * contract mapping both backends share.
 *
 * Like `rank-challenges-local.ts` this module has no `server-only` marker and no
 * `@/` alias, so the Node test runner can import it directly and drive the real
 * RPCs against PGlite.
 *
 * Nothing here decides progress, XP or ownership: `fn_rank_evaluate_achievements`
 * owns state and `rpc_equip_rank_unlock` owns the equipped slots. These helpers
 * only validate what the server returned.
 */

type JsonObject = Record<string, unknown>;

export const RANK_ACHIEVEMENT_DAILY_CAP_FALLBACK = 120;

function invalidAchievementData(context: string): Error {
  return new Error(`Invalid rank achievement data: ${context}`);
}

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireObject(value: unknown, context: string): JsonObject {
  if (!isJsonObject(value)) throw invalidAchievementData(`${context} is not an object`);
  return value;
}

function requireString(record: JsonObject, key: string, context: string): string {
  const value = record[key];
  if (typeof value !== "string" || value.trim().length === 0) {
    throw invalidAchievementData(`${context}.${key} is missing`);
  }
  return value;
}

function toNullableString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], field: string): T {
  if (typeof value === "string" && (allowed as readonly string[]).includes(value)) {
    return value as T;
  }
  throw invalidAchievementData(`${field} is not a recognised value`);
}

function toCount(value: unknown, field: string, { allowNull = false } = {}): number | null {
  if (value === null || value === undefined) {
    if (allowNull) return null;
    throw invalidAchievementData(`${field} is missing`);
  }
  const parsed = toRankInteger(value, field);
  if (parsed < 0) throw invalidAchievementData(`${field} cannot be negative`);
  return parsed;
}

function toTimestamp(value: unknown, field: string): string {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) throw invalidAchievementData(`${field} is not a valid date`);
    return value.toISOString();
  }
  if (typeof value !== "string" || value.trim().length === 0) {
    throw invalidAchievementData(`${field} is missing`);
  }
  if (Number.isNaN(Date.parse(value))) throw invalidAchievementData(`${field} is not a valid date`);
  return value;
}

function toOptionalTimestamp(value: unknown, field: string): string | null {
  if (value === null || value === undefined) return null;
  return toTimestamp(value, field);
}

function toArray(value: unknown, field: string): unknown[] {
  if (value === null || value === undefined) return [];
  if (!Array.isArray(value)) throw invalidAchievementData(`${field} is not an array`);
  return value;
}

const TIER_VALUES: readonly RankTier[] = RANK_TIERS.map((entry) => entry.tier);

/** Maps one owned cosmetic inventory row. */
export function mapRankUnlock(row: unknown, context = "unlock"): RankUnlock {
  if (!isJsonObject(row)) throw invalidAchievementData(`${context} is not an object`);

  const type = oneOf<RankUnlockType>(row.type, RANK_UNLOCK_TYPES, `${context}.type`);

  return {
    id: requireString(row, "id", context),
    definitionId: requireString(row, "definitionId", context),
    key: requireString(row, "key", context),
    type,
    title: requireString(row, "title", context),
    titleVi: toNullableString(row.titleVi),
    description: toNullableString(row.description),
    descriptionVi: toNullableString(row.descriptionVi),
    rarity: oneOf<RankUnlockRarity>(row.rarity, RANK_UNLOCK_RARITIES, `${context}.rarity`),
    icon: requireString(row, "icon", context),
    color: requireString(row, "color", context),
    unlockedAt: toTimestamp(row.unlockedAt, `${context}.unlockedAt`),
  };
}

export function mapRankAchievementDefinition(
  row: unknown,
  context = "definition",
): RankAchievementDefinition {
  if (!isJsonObject(row)) throw invalidAchievementData(`${context} is not an object`);

  const scope = oneOf<RankAchievementScope>(
    row.scope,
    RANK_ACHIEVEMENT_SCOPES,
    `${context}.scope`,
  );
  const conditionType = oneOf<RankAchievementConditionType>(
    row.conditionType,
    RANK_ACHIEVEMENT_CONDITION_TYPES,
    `${context}.conditionType`,
  );
  const domain =
    row.domain === null || row.domain === undefined
      ? null
      : oneOf<RankDomain>(row.domain, RANK_DOMAINS, `${context}.domain`);
  const tier =
    row.tier === null || row.tier === undefined
      ? null
      : oneOf<RankTier>(row.tier, TIER_VALUES, `${context}.tier`);

  if (conditionType === "domain_xp" && domain === null) {
    throw invalidAchievementData(`${context} needs a domain for its condition`);
  }
  if (conditionType === "rank_reached" && tier === null) {
    throw invalidAchievementData(`${context} needs a tier for its condition`);
  }

  return {
    id: requireString(row, "id", context),
    key: requireString(row, "key", context),
    category: oneOf<RankAchievementCategory>(
      row.category,
      RANK_ACHIEVEMENT_CATEGORIES,
      `${context}.category`,
    ),
    title: requireString(row, "title", context),
    titleVi: toNullableString(row.titleVi),
    description: requireString(row, "description", context),
    descriptionVi: toNullableString(row.descriptionVi),
    domain,
    scope,
    conditionType,
    target: toCount(row.target, `${context}.target`) as number,
    xpReward: toCount(row.xpReward, `${context}.xpReward`) as number,
    tier,
    sortOrder: toCount(row.sortOrder, `${context}.sortOrder`) as number,
  };
}

export function mapRankAchievementProgress(
  row: unknown,
  context = "progress",
): RankAchievementProgress {
  if (!isJsonObject(row)) throw invalidAchievementData(`${context} is not an object`);

  const status = oneOf<RankAchievementStatus>(
    row.status,
    ["locked", "unlocked"] as const,
    `${context}.status`,
  );
  const unlockedAt = toOptionalTimestamp(row.unlockedAt, `${context}.unlockedAt`);

  if (status === "unlocked" && unlockedAt === null) {
    throw invalidAchievementData(`${context}.unlockedAt is missing for an unlocked achievement`);
  }
  if (status === "locked" && (unlockedAt !== null || row.progress !== null)) {
    throw invalidAchievementData(`${context} reports state for a locked achievement`);
  }

  return {
    definitionId: requireString(row, "definitionId", context),
    status,
    progress: toCount(row.progress, `${context}.progress`, { allowNull: true }),
    target: toCount(row.target, `${context}.target`) as number,
    unlockedAt,
    xpReward: toCount(row.xpReward, `${context}.xpReward`) as number,
    xpGranted: toCount(row.xpGranted, `${context}.xpGranted`) as number,
  };
}

export function mapRankAchievementEntry(row: unknown, context = "achievement"): RankAchievementEntry {
  if (!isJsonObject(row)) throw invalidAchievementData(`${context} is not an object`);

  const definition = mapRankAchievementDefinition(row.definition, `${context}.definition`);
  const progress = mapRankAchievementProgress(row.progress, `${context}.progress`);

  if (progress.definitionId !== definition.id) {
    throw invalidAchievementData(`${context} mixes two achievements`);
  }

  const unlockRaw = row.unlock;
  if (unlockRaw !== null && unlockRaw !== undefined && !isJsonObject(unlockRaw)) {
    throw invalidAchievementData(`${context}.unlock is not an object`);
  }

  return {
    definition,
    progress,
    unlock:
      unlockRaw === null || unlockRaw === undefined
        ? null
        : mapRankUnlock(unlockRaw, `${context}.unlock`),
  };
}

export function mapRankEquippedCosmetics(row: unknown): RankEquippedCosmetics {
  const record = requireObject(row, "equipped");
  const badge = toNullableString(record.badgeId);
  const title = toNullableString(record.titleId);
  if (badge !== null && title !== null && badge === title) {
    throw invalidAchievementData("equipped slots share one unlock");
  }
  return { badgeId: badge, titleId: title };
}

/**
 * Maps `rpc_get_rank_achievements()` to `RankAchievementOverview`.
 *
 * `userId` always comes from the authenticated session. The server's own counts
 * are cross-checked against the catalog: a mismatch throws instead of rendering
 * an impossible "12 of 16 unlocked" from a partial payload.
 */
export function mapRankAchievementOverview(
  payload: unknown,
  userId: string,
): RankAchievementOverview {
  if (!isJsonObject(payload)) throw invalidAchievementData("overview payload is not an object");

  const achievements = toArray(payload.achievements, "overview.achievements").map((row, index) =>
    mapRankAchievementEntry(row, `achievements[${index}]`),
  );
  const unlocks = toArray(payload.unlocks, "overview.unlocks").map((row, index) =>
    mapRankUnlock(row, `unlocks[${index}]`),
  );
  const recent = toArray(payload.recent, "overview.recent").map((row, index) =>
    mapRankAchievementEntry(row, `recent[${index}]`),
  );

  const totalCount = toCount(payload.totalCount, "overview.totalCount") as number;
  const unlockedCount = toCount(payload.unlockedCount, "overview.unlockedCount") as number;

  if (achievements.length !== totalCount) {
    throw invalidAchievementData(
      `overview lists ${achievements.length} achievements but reports ${totalCount} available`,
    );
  }
  if (unlockedCount > totalCount) {
    throw invalidAchievementData("overview reports more unlocked achievements than available");
  }

  const equipped = mapRankEquippedCosmetics(payload.equipped);

  for (const [slot, id] of [
    ["badge", equipped.badgeId],
    ["title", equipped.titleId],
  ] as const) {
    if (id === null) continue;
    const owned = unlocks.find((unlock) => unlock.id === id);
    if (!owned) throw invalidAchievementData(`equipped ${slot} is not in the inventory`);
    if (owned.type !== slot) throw invalidAchievementData(`equipped ${slot} has the wrong type`);
  }

  return {
    userId,
    seasonId: requireString(payload, "seasonId", "overview"),
    timezone: requireString(payload, "timezone", "overview"),
    unlockedCount,
    totalCount,
    completionPercent: toCount(payload.completionPercent, "overview.completionPercent") as number,
    achievements,
    recent,
    unlocks,
    equipped,
    dailyXp: toCount(payload.dailyXp, "overview.dailyXp") as number,
    dailyCap:
      payload.dailyCap === null || payload.dailyCap === undefined
        ? RANK_ACHIEVEMENT_DAILY_CAP_FALLBACK
        : (toCount(payload.dailyCap, "overview.dailyCap") as number),
    updatedAt:
      payload.updatedAt === null || payload.updatedAt === undefined
        ? new Date().toISOString()
        : toTimestamp(payload.updatedAt, "overview.updatedAt"),
  };
}

/** Result of `rpc_equip_rank_unlock`. */
export interface RankEquipResult {
  slot: RankEquipSlot;
  equipped: RankEquippedCosmetics;
}

export function mapRankEquipResult(payload: unknown): RankEquipResult {
  if (!isJsonObject(payload)) throw invalidAchievementData("equip payload is not an object");
  const slot = oneOf<RankEquipSlot>(payload.slot, ["badge", "title"] as const, "equip.slot");
  return {
    slot,
    equipped: mapRankEquippedCosmetics(payload),
  };
}

/** Compact identity shown in the app shell (title under the user name). */
export function mapRankEquippedIdentity(payload: unknown): RankEquippedIdentity {
  if (!isJsonObject(payload)) throw invalidAchievementData("identity payload is not an object");

  const readSlot = (value: unknown, slot: string): RankEquippedIdentity["badge"] => {
    if (value === null || value === undefined) return null;
    const record = requireObject(value, `identity.${slot}`);
    return {
      title: requireString(record, "title", `identity.${slot}`),
      titleVi: toNullableString(record.titleVi),
      icon: requireString(record, "icon", `identity.${slot}`),
      color: requireString(record, "color", `identity.${slot}`),
    };
  };

  const readFrame = (value: unknown): RankEquippedIdentity["frame"] => {
    if (value === null || value === undefined) return null;
    if (!isJsonObject(value)) return null;
    const tier = typeof value.tier === "string" ? value.tier : null;
    if (!tier || !RANK_TIERS.some((entry) => entry.tier === tier)) return null;
    const seasonNumber =
      typeof value.seasonNumber === "number" && Number.isInteger(value.seasonNumber) && value.seasonNumber >= 1
        ? value.seasonNumber
        : 1;
    return { tier: tier as RankTier, seasonNumber };
  };

  const frame = readFrame(payload.frame);

  return {
    badge: readSlot(payload.badge, "badge"),
    title: readSlot(payload.title, "title"),
    ...(frame !== null ? { frame } : {}),
  };
}

/**
 * Local read of the achievement overview. Runs inside an `authenticated`
 * transaction with `request.jwt.claim.sub` set, so `auth.uid()` and RLS behave
 * exactly as they do behind PostgREST.
 */
export async function loadRankAchievementsLocal(
  db: PGlite,
  userId: string,
): Promise<RankAchievementOverview> {
  const result = await db.query<{ res: unknown }>(
    "select public.rpc_get_rank_achievements() as res",
  );
  const row = result.rows[0];
  if (!row) throw new Error("Rank achievement query returned no row.");
  return mapRankAchievementOverview(row.res, userId);
}

/** Local equip call. Never awards XP; only changes the equipped slot. */
export async function equipRankUnlockLocal(
  db: PGlite,
  unlockId: string | null,
  slot: RankEquipSlot,
): Promise<RankEquipResult> {
  const result = await db.query<{ res: unknown }>(
    "select public.rpc_equip_rank_unlock($1::uuid, $2::text) as res",
    [unlockId, slot],
  );
  const row = result.rows[0];
  if (!row) throw new Error("Equip query returned no row.");
  return mapRankEquipResult(row.res);
}

/**
 * Equipped cosmetics for the app shell, without running the evaluator.
 *
 * Phase 8 routes this through `rpc_get_rank_equipped_identity()` (migration
 * 0028), the same single-statement read the production Supabase branch uses, so
 * local measurements and tests exercise the deployed path rather than a
 * hand-written query that only exists here. `userId` is kept in the signature
 * because the surrounding transaction is already bound to it; the RPC derives
 * identity from `auth.uid()` and ignores it.
 */
export async function loadRankEquippedIdentityLocal(
  db: PGlite,
  _userId: string,
): Promise<RankEquippedIdentity> {
  const result = await db.query<{ res: unknown }>(
    "select public.rpc_get_rank_equipped_identity() as res",
  );
  const row = result.rows[0];
  if (!row) return { badge: null, title: null };
  return mapRankEquippedIdentity(row.res);
}
