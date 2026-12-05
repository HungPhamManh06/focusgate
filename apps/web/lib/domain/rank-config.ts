import type {
  RankDomain,
  RankQuestDifficulty,
  RankQuestMetric,
  RankQuestPeriod,
  RankQuestStatus,
  RankTier,
  RankXpSource,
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
  { tier: "iron", label: "Iron", minXp: 0, maxXp: 299 },
  { tier: "bronze", label: "Bronze", minXp: 300, maxXp: 699 },
  { tier: "silver", label: "Silver", minXp: 700, maxXp: 1199 },
  { tier: "gold", label: "Gold", minXp: 1200, maxXp: 1799 },
  { tier: "platinum", label: "Platinum", minXp: 1800, maxXp: 2499 },
  { tier: "diamond", label: "Diamond", minXp: 2500, maxXp: 3299 },
  { tier: "master", label: "Master", minXp: 3300, maxXp: 4299 },
  { tier: "grandmaster", label: "Grandmaster", minXp: 4300, maxXp: null },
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
 * Shared daily positive-XP cap, mirroring `c_daily_cap` in `fn_rank_award_xp`.
 * Quest and boss rewards consume this same allowance, so a configured reward can
 * be paid partially (or not at all) on a busy day. Display only: the database
 * remains authoritative.
 */
export const RANK_DAILY_XP_CAP = 120;
