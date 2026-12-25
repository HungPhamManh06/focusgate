import type {
  RankAchievementCategory,
  RankAchievementConditionType,
  RankAchievementScope,
  RankDomain,
  RankQuestDifficulty,
  RankQuestMetric,
  RankQuestPeriod,
  RankQuestStatus,
  RankTier,
  RankXpSource,
  RankUnlockRarity,
  RankUnlockType,
} from "@focusgate/shared-contracts";

/**
 * Central LIFE RANK configuration.
 *
 * The engine reads every threshold from this file. To retune the ladder, edit
 * `RANK_TIERS` only — no XP number should be repeated in components, tests or
 * the engine. Tiers must stay ordered by ascending `minXp`; the last entry is
 * open-ended (`maxXp: null`).
 */
export interface RankTierConfig {
  tier: RankTier;
  label: string;
  minXp: number;
  maxXp: number | null;
}

export const RANK_TIERS: readonly RankTierConfig[] = [
  { tier: "iron", label: "Iron", minXp: 0, maxXp: 666 },
  { tier: "bronze", label: "Bronze", minXp: 667, maxXp: 1332 },
  { tier: "silver", label: "Silver", minXp: 1333, maxXp: 1999 },
  { tier: "gold", label: "Gold", minXp: 2000, maxXp: 2666 },
  { tier: "platinum", label: "Platinum", minXp: 2667, maxXp: 3332 },
  { tier: "emerald", label: "Emerald", minXp: 3333, maxXp: 3999 },
  { tier: "diamond", label: "Diamond", minXp: 4000, maxXp: 4666 },
  { tier: "master", label: "Master", minXp: 4667, maxXp: 5332 },
  { tier: "grandmaster", label: "Grandmaster", minXp: 5333, maxXp: 5999 },
  { tier: "challenger", label: "Challenger", minXp: 6000, maxXp: null },
];

/** The configured entry for a tier (also the single source of tier labels). */
export function getRankTierConfig(tier: RankTier): RankTierConfig {
  return RANK_TIERS.find((entry) => entry.tier === tier) ?? (RANK_TIERS[0] as RankTierConfig);
}

/** Canonical domain order used by every aggregate so output is stable. */
export const RANK_DOMAINS: readonly RankDomain[] = [
  "knowledge",
  "english",
  "career",
  "health",
  "personal",
];

export const RANK_DOMAIN_LABELS: Record<RankDomain, string> = {
  knowledge: "Knowledge",
  english: "English",
  career: "Career",
  health: "Health",
  personal: "Personal",
};

/** Every XP source the ledger accepts, in the same order as the SQL check. */
export const RANK_XP_SOURCES: readonly RankXpSource[] = [
  "quest",
  "focus_session",
  "task_completion",
  "streak",
  "achievement",
  "season",
  "boss",
  "adjustment",
  "mood_recovery",
];

/** Default competitive season length. */
export const DEFAULT_RANK_SEASON_DAYS = 30;

/** Closed vocabularies a challenge payload is validated against. */
export const RANK_QUEST_DIFFICULTIES: readonly RankQuestDifficulty[] = [
  "easy",
  "medium",
  "hard",
  "epic",
];

/** Metrics a verified database event can move. */
export const RANK_QUEST_METRICS: readonly RankQuestMetric[] = [
  "focus_minutes",
  "tasks_completed",
  "sessions",
  "days",
];

export const RANK_QUEST_PERIODS: readonly RankQuestPeriod[] = ["daily", "weekly"];

export const RANK_QUEST_STATUSES: readonly RankQuestStatus[] = [
  "active",
  "completed",
  "expired",
];

/** Base XP per quest difficulty, before any seasonal multiplier. */
export const RANK_QUEST_BASE_XP: Record<RankQuestDifficulty, number> = {
  easy: 20,
  medium: 40,
  hard: 70,
  epic: 120,
};

/**
 * Daily positive-XP limit. `0` means unlimited, mirroring `fn_rank_award_xp`.
 * Every source (task, focus, quest, boss, achievement, mood recovery) pays its
 * full configured reward; the database remains authoritative.
 */
export const RANK_DAILY_XP_CAP = 0;

/**
 * Achievement vocabulary (Phase 6). The catalog itself lives in migration 0026;
 * these lists only validate a server payload, exactly like the quest lists.
 */
export const RANK_ACHIEVEMENT_CATEGORIES: readonly RankAchievementCategory[] = [
  "productivity",
  "focus",
  "knowledge",
  "english",
  "career",
  "health",
  "personal",
  "quest",
  "boss",
  "rank",
];

export const RANK_ACHIEVEMENT_SCOPES: readonly RankAchievementScope[] = [
  "lifetime",
  "season",
];

/** The closed set of conditions `fn_rank_evaluate_achievements` understands. */
export const RANK_ACHIEVEMENT_CONDITION_TYPES: readonly RankAchievementConditionType[] = [
  "tasks_completed",
  "focus_sessions",
  "focus_minutes",
  "lifetime_xp",
  "season_xp",
  "domain_xp",
  "quests_completed",
  "bosses_defeated",
  "rank_reached",
  "micro_focus_sessions",
  "momentum_focus_sessions",
  "short_focus_sessions",
];

export const RANK_UNLOCK_TYPES: readonly RankUnlockType[] = ["badge", "title"];

export const RANK_UNLOCK_RARITIES: readonly RankUnlockRarity[] = [
  "common",
  "rare",
  "epic",
  "legendary",
];
