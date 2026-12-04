import type { RankDomain, RankXpSource } from "@focusgate/shared-contracts";
import { RANK_DOMAIN_LABELS, getRankTierConfig } from "@/lib/domain/rank-config";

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
  adjustment: { en: "Rank adjustment", vi: "Điều chỉnh rank" },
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

export function rankTierLabel(tier: Parameters<typeof getRankTierConfig>[0]): string {
  return getRankTierConfig(tier).label;
}

/** `+15 XP`, `-20 XP`, `0 XP` — the sign is part of the message. */
export function formatRankXp(xp: number, isVi: boolean): string {
  const amount = Math.abs(xp).toLocaleString(isVi ? "vi-VN" : "en-US");
  const sign = xp > 0 ? "+" : xp < 0 ? "-" : "";
  return `${sign}${amount} XP`;
}
