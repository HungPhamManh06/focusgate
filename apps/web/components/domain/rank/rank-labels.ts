import type {
  RankAchievementCategory,
  RankDomain,
  RankQuestDifficulty,
  RankQuestMetric,
  RankQuestPeriod,
  RankQuestStatus,
  RankTier,
  RankUnlockRarity,
  RankUnlockType,
  RankXpSource,
} from "@focusgate/shared-contracts";
import { RANK_DOMAIN_LABELS, getRankTierConfig } from "@/lib/domain/rank-config";
import type { RankDivision } from "@/lib/domain/rank-engine";

/** Display strings for the rank screens, in the app's current language. */

const DOMAIN_LABELS_VI: Record<RankDomain, string> = {
  knowledge: "Kiến thức",
  english: "Tiếng Anh",
  career: "Sự nghiệp",
  health: "Sức khỏe",
  personal: "Cá nhân",
};

const SOURCE_LABELS: Record<RankXpSource, { en: string; vi: string }> = {
  quest: { en: "Quest", vi: "Nhiệm vụ" },
  focus_session: { en: "Focus session", vi: "Phiên tập trung" },
  task_completion: { en: "Task completed", vi: "Hoàn thành nhiệm vụ" },
  streak: { en: "Streak", vi: "Chuỗi ngày" },
  achievement: { en: "Achievement", vi: "Thành tựu" },
  season: { en: "Season bonus", vi: "Thưởng mùa" },
  boss: { en: "Boss defeated", vi: "Hạ gục trùm" },
  adjustment: { en: "Rank adjustment", vi: "Điều chỉnh rank" },
  mood_recovery: { en: "Mood recovery", vi: "Hồi phục tâm trạng" },
};

const TIER_LABELS_VI: Record<RankTier, string> = {
  iron: "Sắt",
  bronze: "Đồng",
  silver: "Bạc",
  gold: "Vàng",
  platinum: "Bạch kim",
  emerald: "Lục bảo",
  diamond: "Kim cương",
  master: "Cao thủ",
  grandmaster: "Đại cao thủ",
  challenger: "Thách đấu",
};

const DIFFICULTY_LABELS: Record<RankQuestDifficulty, { en: string; vi: string }> = {
  easy: { en: "Easy", vi: "Dễ" },
  medium: { en: "Medium", vi: "Vừa" },
  hard: { en: "Hard", vi: "Khó" },
  epic: { en: "Epic", vi: "Hiểm" },
};

const METRIC_UNITS: Record<RankQuestMetric, { en: string; vi: string }> = {
  focus_minutes: { en: "min", vi: "phút" },
  tasks_completed: { en: "tasks", vi: "nhiệm vụ" },
  sessions: { en: "sessions", vi: "phiên" },
  days: { en: "days", vi: "ngày" },
};

const PERIOD_LABELS: Record<RankQuestPeriod, { en: string; vi: string }> = {
  daily: { en: "Daily", vi: "Hằng ngày" },
  weekly: { en: "Weekly", vi: "Hằng tuần" },
};

const STATUS_LABELS: Record<RankQuestStatus, { en: string; vi: string }> = {
  active: { en: "Active", vi: "Đang làm" },
  completed: { en: "Completed", vi: "Hoàn thành" },
  expired: { en: "Expired", vi: "Hết hạn" },
};

export function rankDomainLabel(domain: RankDomain, isVi: boolean): string {
  if (isVi) return DOMAIN_LABELS_VI[domain] ?? RANK_DOMAIN_LABELS[domain] ?? domain;
  return RANK_DOMAIN_LABELS[domain] ?? domain;
}

export function rankXpSourceLabel(source: RankXpSource, isVi: boolean): string {
  const entry = SOURCE_LABELS[source];
  if (!entry) return source;
  return isVi ? entry.vi : entry.en;
}

/**
 * One shared tier label helper. The English name and thresholds stay in
 * `rank-config.ts`; the Vietnamese name lives here so every component shows the
 * same word for the same tier.
 */
export function rankTierLabel(tier: RankTier, isVi: boolean): string {
  if (isVi) return TIER_LABELS_VI[tier] ?? getRankTierConfig(tier).label;
  return getRankTierConfig(tier).label;
}

/** Formats tier + optional LoL division, e.g. `Đồng I`, `Bạc IV`, `Cao thủ`. */
export function rankTierWithDivisionLabel(
  tier: RankTier,
  division: RankDivision | null | undefined,
  isVi: boolean,
): string {
  const base = rankTierLabel(tier, isVi);
  return division ? `${base} ${division}` : base;
}

export function rankDifficultyLabel(difficulty: RankQuestDifficulty, isVi: boolean): string {
  const entry = DIFFICULTY_LABELS[difficulty];
  return entry ? (isVi ? entry.vi : entry.en) : difficulty;
}

/** The unit a quest target is measured in: `3 tasks`, `50 min`, `5 days`. */
export function rankMetricUnit(metric: RankQuestMetric, isVi: boolean): string {
  const entry = METRIC_UNITS[metric];
  return entry ? (isVi ? entry.vi : entry.en) : metric;
}

export function rankQuestPeriodLabel(period: RankQuestPeriod, isVi: boolean): string {
  const entry = PERIOD_LABELS[period];
  return entry ? (isVi ? entry.vi : entry.en) : period;
}

export function rankQuestStatusLabel(status: RankQuestStatus, isVi: boolean): string {
  const entry = STATUS_LABELS[status];
  return entry ? (isVi ? entry.vi : entry.en) : status;
}

/** A quest/boss title in the app's language, falling back to English. */
export function rankChallengeTitle(
  english: string,
  vietnamese: string | null | undefined,
  isVi: boolean,
): string {
  return isVi && vietnamese ? vietnamese : english;
}

/** `+15 XP`, `-20 XP`, `0 XP` — the sign is part of the message. */
export function formatRankXp(xp: number, isVi: boolean): string {
  const amount = Math.abs(xp).toLocaleString(isVi ? "vi-VN" : "en-US");
  const sign = xp > 0 ? "+" : xp < 0 ? "-" : "";
  return `${sign}${amount} XP`;
}

const ACHIEVEMENT_CATEGORY_LABELS: Record<RankAchievementCategory, { en: string; vi: string }> = {
  productivity: { en: "Productivity", vi: "Năng suất" },
  focus: { en: "Focus", vi: "Tập trung" },
  knowledge: { en: "Knowledge", vi: "Kiến thức" },
  english: { en: "English", vi: "Tiếng Anh" },
  career: { en: "Career", vi: "Sự nghiệp" },
  health: { en: "Health", vi: "Sức khỏe" },
  personal: { en: "Personal", vi: "Cá nhân" },
  quest: { en: "Quests", vi: "Nhiệm vụ" },
  boss: { en: "Bosses", vi: "Trùm" },
  rank: { en: "Rank", vi: "Thứ hạng" },
};

const UNLOCK_RARITY_LABELS: Record<RankUnlockRarity, { en: string; vi: string }> = {
  common: { en: "Common", vi: "Phổ thông" },
  rare: { en: "Rare", vi: "Hiếm" },
  epic: { en: "Epic", vi: "Sử thi" },
  legendary: { en: "Legendary", vi: "Huyền thoại" },
};

const UNLOCK_TYPE_LABELS: Record<RankUnlockType, { en: string; vi: string }> = {
  badge: { en: "Badge", vi: "Huy hiệu" },
  title: { en: "Title", vi: "Danh hiệu" },
};

export function rankAchievementCategoryLabel(
  category: RankAchievementCategory,
  isVi: boolean,
): string {
  const entry = ACHIEVEMENT_CATEGORY_LABELS[category];
  return entry ? (isVi ? entry.vi : entry.en) : category;
}

export function rankUnlockRarityLabel(rarity: RankUnlockRarity, isVi: boolean): string {
  const entry = UNLOCK_RARITY_LABELS[rarity];
  return entry ? (isVi ? entry.vi : entry.en) : rarity;
}

export function rankUnlockTypeLabel(type: RankUnlockType, isVi: boolean): string {
  const entry = UNLOCK_TYPE_LABELS[type];
  return entry ? (isVi ? entry.vi : entry.en) : type;
}
