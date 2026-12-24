/**
 * FocusGate LIFE RANK contracts (Phase 1 – Rank Core Engine).
 *
 * These types describe the competitive ranking domain: five life domains, the
 * Iron → Grandmaster ladder, seasons, XP events and read-only progression
 * snapshots. They contain no thresholds and no XP rules – those live in the
 * centralized rank configuration (`apps/web/lib/domain/rank-config.ts`).
 *
 * Everything here is platform-neutral. A client renders progression; it never
 * decides how much XP an action is worth.
 */

export type RankDomain = "knowledge" | "english" | "career" | "health" | "personal";

export type RankTier =
  | "iron"
  | "bronze"
  | "silver"
  | "gold"
  | "platinum"
  | "emerald"
  | "diamond"
  | "master"
  | "grandmaster"
  | "challenger";

export type RankQuestDifficulty = "easy" | "medium" | "hard" | "epic";

export type RankQuestMetric = "focus_minutes" | "tasks_completed" | "sessions" | "days";

/** A quest instance is either a daily or a weekly challenge. */
export type RankQuestPeriod = "daily" | "weekly";

/** Lifecycle of one assigned quest. Expired quests never accept progress. */
export type RankQuestStatus = "active" | "completed" | "expired";

/** Lifecycle of a season boss. */
export type RankBossStatus = "active" | "defeated" | "expired";

/**
 * Where an XP event came from. Phase 1 only defines the vocabulary; awarding
 * XP is a Phase 2+ server responsibility.
 */
export type RankXpSource =
  | "quest"
  | "focus_session"
  | "task_completion"
  | "streak"
  | "achievement"
  | "season"
  | "boss"
  | "adjustment"
  | "mood_recovery";

/** A 30-day competitive window. `endsAt` is exclusive. */
export interface RankSeason {
  id: string;
  label: string;
  startsAt: string;
  endsAt: string;
  lengthDays: number;
  /**
   * IANA zone the window was created in. Season days are local dates of this
   * zone, so progress must be counted here - not in the viewer's zone and not
   * in fixed 24-hour blocks.
   */
  timezone?: string;
}

/** Progression of a single XP balance inside the rank ladder. */
export interface RankProgress {
  /** Sanitized total XP (never negative, never fractional). */
  xp: number;
  tier: RankTier;
  /** 0-based position in the ladder (iron = 0, grandmaster = 7). */
  tierIndex: number;
  /** Absolute XP at which the current tier starts. */
  tierMinXp: number;
  /** XP earned inside the current tier. */
  tierXp: number;
  /** Width of the current tier, or null for the open-ended top tier. */
  tierSpanXp: number | null;
  nextTier: RankTier | null;
  /** Absolute XP required for the next tier, or null at Grandmaster. */
  nextTierXp: number | null;
  /** XP still missing before promotion, or null at Grandmaster. */
  xpToNextTier: number | null;
  /** 0–100, floored so only a real promotion reaches 100 (Grandmaster = 100). */
  percentToNextTier: number;
  isMaxTier: boolean;
}

/** Progress through a season window. */
export interface RankSeasonProgress {
  seasonId: string;
  /** 1-based season index. Optional: a bare window may not know its number. */
  seasonNumber?: number;
  label: string;
  startsAt: string;
  endsAt: string;
  totalDays: number;
  elapsedDays: number;
  remainingDays: number;
  /** 0–100 of the window already elapsed. */
  percentElapsed: number;
  isActive: boolean;
  isComplete: boolean;
  /** IANA zone the window was created in. Absent on a bare calculated window. */
  timezone?: string;
  status?: RankSeasonStatus;
}

/** Lifecycle of a season row. `endsAt` is exclusive, so `completed` means over. */
export type RankSeasonStatus = "active" | "completed";

/**
 * Immutable record of XP awarded or corrected for one domain. The server owns
 * writes; clients only read aggregates derived from these events.
 */
export interface RankXpEvent {
  id: string;
  userId: string;
  domain: RankDomain;
  xp: number;
  source: RankXpSource;
  sourceId: string | null;
  occurredAt: string;
  note: string | null;
}

/** Aggregated XP for one domain, plus that domain's own rank progression. */
export interface RankDomainStat {
  domain: RankDomain;
  xp: number;
  eventCount: number;
  /** This domain's rounded share of the user's total positive XP (0–100). */
  sharePercent: number;
  tier: RankTier;
  nextTier: RankTier | null;
  xpToNextTier: number | null;
  percentToNextTier: number;
}

/**
 * Everything a rank screen needs for one user.
 *
 * Season XP and lifetime XP are deliberately separate: the competitive ladder
 * resets every season, while lifetime XP is the permanent record of everything
 * ever earned and is never reset. `rank` is always derived from `seasonXp`;
 * there is intentionally no ambiguous `totalXp` field.
 */
export interface RankOverview {
  userId: string;
  /** XP earned inside the current season (the competitive ladder input). */
  seasonXp: number;
  /** XP earned across every season; never resets. */
  lifetimeXp: number;
  /** Progression derived from `seasonXp`. */
  rank: RankProgress;
  /** Per-domain XP for the current season. */
  domains: RankDomainStat[];
  /** The ten newest XP events (any season), newest first. */
  recentEvents: RankXpEvent[];
  season: RankSeasonProgress | null;
  updatedAt: string;
}

/**
 * One assigned quest instance (Phase 5).
 *
 * `progress` and `xpGranted` are written by the database progress engine, never
 * by a client. `xpReward` is the configured reward; `xpGranted` is what the
 * server actually paid after the shared daily XP cap, so the two can differ
 * (including `xpGranted = 0` when the cap was already used up).
 */
export interface RankQuest {
  id: string;
  title: string;
  /** Vietnamese title; absent payloads fall back to `title`. */
  titleVi?: string | null;
  description: string | null;
  descriptionVi?: string | null;
  domain: RankDomain;
  difficulty: RankQuestDifficulty;
  metric: RankQuestMetric;
  /** How much of `metric` the quest requires. */
  target: number;
  /** Verified progress towards `target`, capped at `target`. */
  progress: number;
  xpReward: number;
  period: RankQuestPeriod;
  /** Stable period identity, e.g. `2026-12-04` (daily) or the Monday date (weekly). */
  periodKey: string;
  seasonId: string | null;
  startsAt: string;
  /** Exclusive: at this instant the quest is over. */
  expiresAt: string;
  status: RankQuestStatus;
  completedAt: string | null;
  /** XP the database actually awarded (0 until completed, or when fully capped). */
  xpGranted: number;
}

/**
 * The user's personal season boss. One per user per season, always focus-time
 * driven: only verified `credited_minutes` in the boss domain deal damage.
 */
export interface RankBoss {
  id: string;
  title: string;
  titleVi?: string | null;
  description: string | null;
  descriptionVi?: string | null;
  domain: RankDomain;
  metric: RankQuestMetric;
  target: number;
  progress: number;
  xpReward: number;
  status: RankBossStatus;
  startsAt: string;
  endsAt: string;
  defeatedAt: string | null;
  xpGranted: number;
}

/**
 * One read for the challenge sections of the rank dashboard: the current daily
 * and weekly assignments, the season boss, recently finished quests and the
 * day's XP allowance. `dailyXp`/`dailyCap` explain a partial quest payout.
 */
export interface RankChallengeOverview {
  userId: string;
  seasonId: string;
  timezone: string;
  daily: RankQuest[];
  weekly: RankQuest[];
  boss: RankBoss | null;
  /** Past-period quests, newest completion first. Bounded by the read RPC. */
  history: RankQuest[];
  dailyXp: number;
  dailyCap: number;
  updatedAt: string;
}

export interface RankAchievement {
  id: string;
  title: string;
  description: string | null;
  /** null means the achievement is not tied to a single domain. */
  domain: RankDomain | null;
  tier: RankTier;
  xpReward: number;
  unlockedAt: string | null;
}

// ---------------------------------------------------------------------------
// Phase 6 – achievements, cosmetics and equipped identity
// ---------------------------------------------------------------------------

export type RankAchievementCategory =
  | "productivity"
  | "focus"
  | "knowledge"
  | "english"
  | "career"
  | "health"
  | "personal"
  | "quest"
  | "boss"
  | "rank";

/** Lifetime achievements never reset; season achievements may unlock once per season. */
export type RankAchievementScope = "lifetime" | "season";

/** The closed set of server-derived conditions the evaluator supports. */
export type RankAchievementConditionType =
  | "tasks_completed"
  | "focus_sessions"
  | "focus_minutes"
  | "lifetime_xp"
  | "season_xp"
  | "domain_xp"
  | "quests_completed"
  | "bosses_defeated"
  | "rank_reached"
  | "micro_focus_sessions"
  | "momentum_focus_sessions"
  | "short_focus_sessions";

export type RankAchievementStatus = "locked" | "unlocked";

export type RankUnlockType = "badge" | "title";

export type RankUnlockRarity = "common" | "rare" | "epic" | "legendary";

/**
 * One system-defined cosmetic. `icon` is a small visual key (an emoji or a
 * short glyph) and `color` a hex accent, so a client never invents its own
 * visual identity for a system reward.
 */
export interface RankUnlock {
  /** The user's owned unlock id (the inventory row), not the definition id. */
  id: string;
  definitionId: string;
  key: string;
  type: RankUnlockType;
  title: string;
  titleVi: string | null;
  description: string | null;
  descriptionVi: string | null;
  rarity: RankUnlockRarity;
  icon: string;
  color: string;
  unlockedAt: string;
}

/** Static achievement metadata. Progress is never part of a definition. */
export interface RankAchievementDefinition {
  id: string;
  key: string;
  category: RankAchievementCategory;
  title: string;
  titleVi: string | null;
  description: string;
  descriptionVi: string | null;
  /** Only set for domain-scoped conditions. */
  domain: RankDomain | null;
  scope: RankAchievementScope;
  conditionType: RankAchievementConditionType;
  /** How much of the condition the achievement requires. */
  target: number;
  /** Configured reward; `progress.xpGranted` is what the server actually paid. */
  xpReward: number;
  /** Set only for `rank_reached`, the tier the condition tests. */
  tier: RankTier | null;
  sortOrder: number;
}

/**
 * One user's state for a definition.
 *
 * Only unlocked achievements are stored server-side, so a definition without an
 * instance is locked: `progress` is then null rather than an invented number.
 * `xpGranted` may be lower than `xpReward` (including 0) when the shared daily
 * cap was already used up — the achievement still unlocks.
 */
export interface RankAchievementProgress {
  definitionId: string;
  status: RankAchievementStatus;
  /** Verified progress at unlock time, or null while locked. */
  progress: number | null;
  target: number;
  unlockedAt: string | null;
  xpReward: number;
  xpGranted: number;
}

/** A definition paired with the caller's state, which is what a grid renders. */
export interface RankAchievementEntry {
  definition: RankAchievementDefinition;
  progress: RankAchievementProgress;
  /** The cosmetic this achievement grants, if the caller owns it. */
  unlock: RankUnlock | null;
}

/** Which cosmetic the user has equipped in each slot. */
export interface RankEquippedCosmetics {
  badgeId: string | null;
  titleId: string | null;
}

/** The two cosmetic slots a user can equip. */
export type RankEquipSlot = RankUnlockType;

/** One equipped cosmetic as the app shell needs it: display text and visuals. */
export interface RankIdentityItem {
  title: string;
  titleVi: string | null;
  icon: string;
  color: string;
}

/** Equipped identity for the sidebar, kept small on purpose. */
export interface RankEquippedFrame {
  tier: RankTier;
  seasonNumber: number;
}

export interface RankEquippedIdentity {
  badge: RankIdentityItem | null;
  title: RankIdentityItem | null;
  frame?: RankEquippedFrame | null;
}

/** One read for the achievements screen: catalog, state, inventory, identity. */
export interface RankAchievementOverview {
  userId: string;
  seasonId: string;
  timezone: string;
  unlockedCount: number;
  totalCount: number;
  /** 0–100, floored. */
  completionPercent: number;
  achievements: RankAchievementEntry[];
  /** The newest unlocks, newest first. Bounded by the read RPC. */
  recent: RankAchievementEntry[];
  /** Every cosmetic the user owns. */
  unlocks: RankUnlock[];
  equipped: RankEquippedCosmetics;
  dailyXp: number;
  dailyCap: number;
  updatedAt: string;
}

/**
 * Input for `calculateQuestXp`. `baseXp` overrides the configured difficulty
 * reward; `multiplier` applies a season/bonus factor (defaults to 1).
 */
export interface RankQuestXpInput {
  difficulty: RankQuestDifficulty;
  baseXp?: number;
  multiplier?: number;
}
