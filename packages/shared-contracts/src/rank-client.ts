/**
 * FocusGate LIFE RANK native client contract (Phase 8).
 *
 * One compact, read-only payload for the Android and Windows surfaces. The web
 * `/rank` dashboard stays the complete experience; native clients get only what
 * a summary card can render, and they never calculate XP, progress, rewards or
 * ownership themselves.
 *
 * Rules baked into this file:
 *   * no thresholds, tier spans or XP rules — every number is copied from the
 *     server's own `RankOverview`/challenge/achievement reads;
 *   * no email, no idempotency keys, no raw ledger metadata, no task notes and
 *     no other user's data;
 *   * one explicit `contractVersion`, so a client can refuse a payload it does
 *     not understand instead of guessing;
 *   * strict runtime validation (`parseRankClientSummary`) that returns an
 *     error string rather than fabricated Rank data.
 */

import type {
  RankDomain,
  RankEquippedIdentity,
  RankIdentityItem,
  RankQuestPeriod,
  RankQuestStatus,
  RankTier,
} from "./rank.ts";

/** Version of the `GET /api/agent/rank` response body. Bump on breaking change. */
export const RANK_CLIENT_CONTRACT_VERSION = 1 as const;

/** How many active quests and recent unlocks a native summary may carry. */
export const RANK_CLIENT_MAX_ACTIVE_QUESTS = 6;
export const RANK_CLIENT_MAX_RECENT_ACHIEVEMENTS = 5;

/** Tier ids, kept `satisfies` the contract union so drift is a type error. */
export const RANK_CLIENT_TIER_IDS = [
  "iron",
  "bronze",
  "silver",
  "gold",
  "platinum",
  "emerald",
  "diamond",
  "master",
  "grandmaster",
  "challenger",
] as const satisfies readonly RankTier[];

/** The five canonical domains, in the order the web dashboard renders them. */
export const RANK_CLIENT_DOMAIN_IDS = [
  "knowledge",
  "english",
  "career",
  "health",
  "personal",
] as const satisfies readonly RankDomain[];

export const RANK_CLIENT_QUEST_PERIODS = [
  "daily",
  "weekly",
] as const satisfies readonly RankQuestPeriod[];

export const RANK_CLIENT_QUEST_STATUSES = [
  "active",
  "completed",
  "expired",
] as const satisfies readonly RankQuestStatus[];

export const RANK_CLIENT_BOSS_STATUSES = [
  "active",
  "defeated",
  "expired",
] as const;

/** Ladder position for the current season XP. */
export interface RankClientTier {
  tier: RankTier;
  tierIndex: number;
  nextTier: RankTier | null;
  xpToNextTier: number | null;
  percentToNextTier: number;
  isMaxTier: boolean;
}

/** The competitive window the tier belongs to. `null` only if no season row exists. */
export interface RankClientSeason {
  id: string;
  label: string;
  startsAt: string;
  endsAt: string;
  totalDays: number;
  remainingDays: number;
  timezone: string;
  isActive: boolean;
}

/** One domain's season XP and its own ladder position. */
export interface RankClientDomain {
  domain: RankDomain;
  xp: number;
  tier: RankTier;
  nextTier: RankTier | null;
  xpToNextTier: number | null;
  percentToNextTier: number;
}

/** One active quest, with verified progress and what the server actually paid. */
export interface RankClientQuest {
  id: string;
  title: string;
  titleVi: string | null;
  period: RankQuestPeriod;
  domain: RankDomain;
  status: RankQuestStatus;
  progress: number;
  target: number;
  xpReward: number;
  xpGranted: number;
  expiresAt: string;
}

export interface RankClientChallengeCount {
  total: number;
  completed: number;
}

export interface RankClientChallenges {
  daily: RankClientChallengeCount;
  weekly: RankClientChallengeCount;
  dailyXp: number;
  dailyCap: number;
  active: RankClientQuest[];
}

/** The user's personal season boss. `null` when no cruise has been materialised. */
export interface RankClientBoss {
  title: string;
  titleVi: string | null;
  domain: RankDomain;
  progress: number;
  target: number;
  percent: number;
  status: "active" | "defeated" | "expired";
  xpReward: number;
  xpGranted: number;
}

/** One recent achievement unlock, already trimmed to display data. */
export interface RankClientAchievementActivity {
  achievementTitle: string;
  achievementTitleVi: string | null;
  cosmeticTitle: string | null;
  cosmeticTitleVi: string | null;
  cosmeticIcon: string | null;
  cosmeticColor: string | null;
  unlockedAt: string;
  xpGranted: number;
}

export interface RankClientSummary {
  contractVersion: number;
  seasonXp: number;
  lifetimeXp: number;
  tier: RankClientTier;
  season: RankClientSeason | null;
  domains: RankClientDomain[];
  challenges: RankClientChallenges;
  boss: RankClientBoss | null;
  identity: RankEquippedIdentity;
  recentAchievements: RankClientAchievementActivity[];
  /** Server time the summary was assembled. */
  updatedAt: string;
}

export type RankClientSummaryParseResult =
  | { ok: true; value: RankClientSummary }
  | { ok: false; error: string };

// ---------------------------------------------------------------------------
// Strict runtime validation
// ---------------------------------------------------------------------------

class RankContractError extends Error {}

function fail(context: string, detail: string): never {
  throw new RankContractError(`${context}: ${detail}`);
}

function asObject(value: unknown, context: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    fail(context, "expected an object");
  }
  return value as Record<string, unknown>;
}

function asString(record: Record<string, unknown>, key: string, context: string): string {
  const value = record[key];
  if (typeof value !== "string" || value.trim().length === 0) fail(`${context}.${key}`, "missing");
  return value;
}

function asNullableString(
  record: Record<string, unknown>,
  key: string,
  context: string,
): string | null {
  const value = record[key];
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") fail(`${context}.${key}`, "expected a string or null");
  return value.length > 0 ? value : null;
}

function asNumber(record: Record<string, unknown>, key: string, context: string): number {
  const value = record[key];
  if (typeof value !== "number" || !Number.isFinite(value)) fail(`${context}.${key}`, "missing");
  return value;
}

function asNullableNumber(
  record: Record<string, unknown>,
  key: string,
  context: string,
): number | null {
  const value = record[key];
  if (value === null || value === undefined) return null;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    fail(`${context}.${key}`, "expected a number or null");
  }
  return value;
}

function asCount(record: Record<string, unknown>, key: string, context: string): number {
  const value = asNumber(record, key, context);
  if (!Number.isInteger(value) || value < 0) fail(`${context}.${key}`, "expected a non-negative integer");
  return value;
}

function asNullableCount(
  record: Record<string, unknown>,
  key: string,
  context: string,
): number | null {
  const value = asNullableNumber(record, key, context);
  if (value === null) return null;
  if (!Number.isInteger(value) || value < 0) {
    fail(`${context}.${key}`, "expected a non-negative integer or null");
  }
  return value;
}

function asPercent(record: Record<string, unknown>, key: string, context: string): number {
  const value = asNumber(record, key, context);
  if (!Number.isInteger(value) || value < 0 || value > 100) {
    fail(`${context}.${key}`, "expected an integer percentage between 0 and 100");
  }
  return value;
}

function asBoolean(record: Record<string, unknown>, key: string, context: string): boolean {
  const value = record[key];
  if (typeof value !== "boolean") fail(`${context}.${key}`, "missing");
  return value;
}

const STRICT_ISO_TIMESTAMP_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,7}))?(Z|([+-])(\d{2}):(\d{2}))$/;

function daysInGregorianMonth(year: number, month: number): number {
  switch (month) {
    case 2:
      return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    default:
      return 31;
  }
}

export function isValidRankIsoTimestamp(value: string): boolean {
  const match = STRICT_ISO_TIMESTAMP_RE.exec(value);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const tzSign = match[9];
  const tzHour = match[10] ? Number(match[10]) : 0;
  const tzMinute = match[11] ? Number(match[11]) : 0;

  if (month < 1 || month > 12) return false;
  if (day < 1 || day > daysInGregorianMonth(year, month)) return false;
  if (hour < 0 || hour > 23) return false;
  if (minute < 0 || minute > 59) return false;
  if (second < 0 || second > 59) return false;

  if (tzSign) {
    if (tzMinute < 0 || tzMinute > 59) return false;
    const totalOffsetMinutes = tzHour * 60 + tzMinute;
    if (totalOffsetMinutes > 14 * 60) return false;
  }

  return !Number.isNaN(Date.parse(value));
}

function asTimestamp(record: Record<string, unknown>, key: string, context: string): string {
  const value = asString(record, key, context);
  if (!isValidRankIsoTimestamp(value)) fail(`${context}.${key}`, "not a valid ISO-8601 timestamp");
  return value;
}

function asOneOf<T extends string>(
  record: Record<string, unknown>,
  key: string,
  context: string,
  allowed: readonly T[],
): T {
  const value = record[key];
  if (typeof value !== "string" || !(allowed as readonly string[]).includes(value)) {
    fail(`${context}.${key}`, "not a recognised value");
  }
  return value as T;
}

function asArray(value: unknown, context: string, max: number): unknown[] {
  if (!Array.isArray(value)) fail(context, "expected an array");
  if (value.length > max) fail(context, `expected at most ${max} entries`);
  return value;
}

function asTier(value: unknown, context: string): RankTier {
  if (typeof value !== "string" || !(RANK_CLIENT_TIER_IDS as readonly string[]).includes(value)) {
    fail(context, "unknown rank tier");
  }
  return value as RankTier;
}

function parseIdentityItem(value: unknown, context: string): RankIdentityItem | null {
  if (value === null || value === undefined) return null;
  const record = asObject(value, context);
  return {
    title: asString(record, "title", context),
    titleVi: asNullableString(record, "titleVi", context),
    icon: asString(record, "icon", context),
    color: asString(record, "color", context),
  };
}

export function parseRankEquippedIdentity(value: unknown, context = "identity"): RankEquippedIdentity {
  const record = asObject(value, context);
  return {
    badge: parseIdentityItem(record.badge, `${context}.badge`),
    title: parseIdentityItem(record.title, `${context}.title`),
  };
}

function parseTier(record: Record<string, unknown>, context: string): RankClientTier {
  const tier = asTier(record.tier, `${context}.tier`);
  const tierIndex = asCount(record, "tierIndex", context);
  const expectedIndex = RANK_CLIENT_TIER_IDS.indexOf(tier);
  if (tierIndex !== expectedIndex) {
    fail(`${context}.tierIndex`, `must match tier ${tier} (${expectedIndex})`);
  }
  const isMaxTier = asBoolean(record, "isMaxTier", context);
  const expectedMax = expectedIndex === RANK_CLIENT_TIER_IDS.length - 1;
  if (isMaxTier !== expectedMax) {
    fail(`${context}.isMaxTier`, "does not match tier");
  }
  const nextTierRaw = record.nextTier;
  const nextTier =
    nextTierRaw === null || nextTierRaw === undefined ? null : asTier(nextTierRaw, `${context}.nextTier`);
  const xpToNextTier = asNullableCount(record, "xpToNextTier", context);

  if (isMaxTier && (nextTier !== null || xpToNextTier !== null)) {
    fail(context, "the top tier cannot have a next tier");
  }
  if (!isMaxTier) {
    const expectedNext = RANK_CLIENT_TIER_IDS[expectedIndex + 1] ?? null;
    if (nextTier !== expectedNext || xpToNextTier === null) {
      fail(context, "a non-final tier needs its sequential next tier and remaining XP");
    }
  }

  return {
    tier,
    tierIndex,
    nextTier,
    xpToNextTier,
    percentToNextTier: asPercent(record, "percentToNextTier", context),
    isMaxTier,
  };
}

function parseSeason(value: unknown, context: string): RankClientSeason | null {
  if (value === null || value === undefined) return null;
  const record = asObject(value, context);
  const startsAt = asTimestamp(record, "startsAt", context);
  const endsAt = asTimestamp(record, "endsAt", context);
  if (Date.parse(endsAt) <= Date.parse(startsAt)) fail(context, "endsAt must be after startsAt");
  return {
    id: asString(record, "id", context),
    label: asString(record, "label", context),
    startsAt,
    endsAt,
    totalDays: asCount(record, "totalDays", context),
    remainingDays: asCount(record, "remainingDays", context),
    timezone: asString(record, "timezone", context),
    isActive: asBoolean(record, "isActive", context),
  };
}

function parseDomain(value: unknown, context: string): RankClientDomain {
  const record = asObject(value, context);
  const tier = asTier(record.tier, `${context}.tier`);
  const tierIdx = RANK_CLIENT_TIER_IDS.indexOf(tier);
  const nextTierRaw = record.nextTier;
  const nextTier =
    nextTierRaw === null || nextTierRaw === undefined
      ? null
      : asTier(nextTierRaw, `${context}.nextTier`);
  const xpToNextTier = asNullableCount(record, "xpToNextTier", context);
  if (tierIdx === RANK_CLIENT_TIER_IDS.length - 1) {
    if (nextTier !== null || xpToNextTier !== null) {
      fail(context, "max domain tier cannot have a next tier");
    }
  } else if (nextTier !== RANK_CLIENT_TIER_IDS[tierIdx + 1] || xpToNextTier === null) {
    fail(context, "non-max domain tier needs sequential nextTier and xpToNextTier");
  }
  return {
    domain: asOneOf(record, "domain", context, RANK_CLIENT_DOMAIN_IDS),
    xp: asCount(record, "xp", context),
    tier,
    nextTier,
    xpToNextTier,
    percentToNextTier: asPercent(record, "percentToNextTier", context),
  };
}

function parseQuest(value: unknown, context: string): RankClientQuest {
  const record = asObject(value, context);
  const progress = asCount(record, "progress", context);
  const target = asCount(record, "target", context);
  if (target <= 0) fail(`${context}.target`, "must be positive");
  if (progress > target) fail(context, "progress cannot exceed the target");
  return {
    id: asString(record, "id", context),
    title: asString(record, "title", context),
    titleVi: asNullableString(record, "titleVi", context),
    period: asOneOf(record, "period", context, RANK_CLIENT_QUEST_PERIODS),
    domain: asOneOf(record, "domain", context, RANK_CLIENT_DOMAIN_IDS),
    status: asOneOf(record, "status", context, RANK_CLIENT_QUEST_STATUSES),
    progress,
    target,
    xpReward: asCount(record, "xpReward", context),
    xpGranted: asCount(record, "xpGranted", context),
    expiresAt: asTimestamp(record, "expiresAt", context),
  };
}

function parseChallengeCount(value: unknown, context: string): RankClientChallengeCount {
  const record = asObject(value, context);
  const total = asCount(record, "total", context);
  const completed = asCount(record, "completed", context);
  if (completed > total) fail(context, "completed cannot exceed the total");
  return { total, completed };
}

function parseBoss(value: unknown, context: string): RankClientBoss | null {
  if (value === null || value === undefined) return null;
  const record = asObject(value, context);
  const progress = asCount(record, "progress", context);
  const target = asCount(record, "target", context);
  if (target <= 0) fail(`${context}.target`, "must be positive");
  if (progress > target) fail(context, "progress cannot exceed the target");
  return {
    title: asString(record, "title", context),
    titleVi: asNullableString(record, "titleVi", context),
    domain: asOneOf(record, "domain", context, RANK_CLIENT_DOMAIN_IDS),
    progress,
    target,
    percent: asPercent(record, "percent", context),
    status: asOneOf(record, "status", context, RANK_CLIENT_BOSS_STATUSES),
    xpReward: asCount(record, "xpReward", context),
    xpGranted: asCount(record, "xpGranted", context),
  };
}

function parseAchievementActivity(
  value: unknown,
  context: string,
): RankClientAchievementActivity {
  const record = asObject(value, context);
  return {
    achievementTitle: asString(record, "achievementTitle", context),
    achievementTitleVi: asNullableString(record, "achievementTitleVi", context),
    cosmeticTitle: asNullableString(record, "cosmeticTitle", context),
    cosmeticTitleVi: asNullableString(record, "cosmeticTitleVi", context),
    cosmeticIcon: asNullableString(record, "cosmeticIcon", context),
    cosmeticColor: asNullableString(record, "cosmeticColor", context),
    unlockedAt: asTimestamp(record, "unlockedAt", context),
    xpGranted: asCount(record, "xpGranted", context),
  };
}

/**
 * Validates a `GET /api/agent/rank` body.
 *
 * Returns `{ ok: false, error }` for anything that is not a complete, coherent
 * summary — including an unknown `contractVersion`, an unknown tier/domain and
 * progress beyond a target. Clients must show an error state in that case, never
 * placeholder XP.
 */
export function parseRankClientSummary(value: unknown): RankClientSummaryParseResult {
  try {
    const record = asObject(value, "summary");
    const contractVersion = asCount(record, "contractVersion", "summary");
    if (contractVersion !== RANK_CLIENT_CONTRACT_VERSION) {
      fail("summary.contractVersion", `unsupported version ${contractVersion}`);
    }

    const seasonXp = asCount(record, "seasonXp", "summary");
    const lifetimeXp = asCount(record, "lifetimeXp", "summary");
    if (lifetimeXp < seasonXp) {
      fail("summary", "lifetime XP cannot be lower than season XP");
    }

    const tier = parseTier(asObject(record.tier, "summary.tier"), "tier");
    const challengesRecord = asObject(record.challenges, "summary.challenges");
    const active = asArray(
      challengesRecord.active,
      "summary.challenges.active",
      RANK_CLIENT_MAX_ACTIVE_QUESTS,
    ).map((entry, index) => parseQuest(entry, `challenges.active[${index}]`));

    const domains = asArray(record.domains, "summary.domains", RANK_CLIENT_DOMAIN_IDS.length).map(
      (entry, index) => parseDomain(entry, `domains[${index}]`),
    );
    if (domains.length !== RANK_CLIENT_DOMAIN_IDS.length) {
      fail("summary.domains", `expected ${RANK_CLIENT_DOMAIN_IDS.length} domains`);
    }
    if (new Set(domains.map((entry) => entry.domain)).size !== domains.length) {
      fail("summary.domains", "duplicate domain");
    }

    const recent = asArray(
      record.recentAchievements,
      "summary.recentAchievements",
      RANK_CLIENT_MAX_RECENT_ACHIEVEMENTS,
    ).map((entry, index) => parseAchievementActivity(entry, `recentAchievements[${index}]`));

    return {
      ok: true,
      value: {
        contractVersion,
        seasonXp,
        lifetimeXp,
        tier,
        season: parseSeason(record.season, "summary.season"),
        domains,
        challenges: {
          daily: parseChallengeCount(challengesRecord.daily, "challenges.daily"),
          weekly: parseChallengeCount(challengesRecord.weekly, "challenges.weekly"),
          dailyXp: asCount(challengesRecord, "dailyXp", "summary.challenges"),
          dailyCap: asCount(challengesRecord, "dailyCap", "summary.challenges"),
          active,
        },
        boss: parseBoss(record.boss, "summary.boss"),
        identity: parseRankEquippedIdentity(record.identity, "summary.identity"),
        recentAchievements: recent,
        updatedAt: asTimestamp(record, "updatedAt", "summary"),
      },
    };
  } catch (error) {
    if (error instanceof RankContractError) return { ok: false, error: error.message };
    return {
      ok: false,
      error: `summary: ${error instanceof Error ? error.message : "invalid payload"}`,
    };
  }
}
