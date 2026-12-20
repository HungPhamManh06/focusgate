import type {
  RankAchievementConditionType,
  RankAchievementDefinition,
  RankAchievementEntry,
} from "@focusgate/shared-contracts";
import { rankChallengeTitle } from "./rank-labels";

/**
 * Formatting for the achievement screens.
 *
 * Every value shown here comes from the server payload. A locked achievement has
 * no verified progress, so `achievementPercent` returns null and the UI shows the
 * requirement instead of a made-up bar.
 */

export function achievementTitle(definition: RankAchievementDefinition, isVi: boolean): string {
  return rankChallengeTitle(definition.title, definition.titleVi, isVi);
}

export function achievementDescription(
  definition: RankAchievementDefinition,
  isVi: boolean,
): string {
  return rankChallengeTitle(definition.description, definition.descriptionVi, isVi);
}

export function achievementPercent(progress: number | null, target: number): number | null {
  if (progress === null || target <= 0) return null;
  return Math.min(100, Math.max(0, Math.floor((progress / target) * 100)));
}

const CONDITION_UNITS: Record<RankAchievementConditionType, { en: string; vi: string }> = {
  tasks_completed: { en: "tasks", vi: "nhiệm vụ" },
  focus_sessions: { en: "sessions", vi: "phiên" },
  focus_minutes: { en: "minutes", vi: "phút" },
  lifetime_xp: { en: "XP", vi: "XP" },
  season_xp: { en: "season XP", vi: "XP mùa" },
  domain_xp: { en: "domain XP", vi: "XP lĩnh vực" },
  quests_completed: { en: "quests", vi: "nhiệm vụ mùa" },
  bosses_defeated: { en: "bosses", vi: "trùm" },
  rank_reached: { en: "season XP", vi: "XP mùa" },
  micro_focus_sessions: { en: "1-minute sessions", vi: "phiên 1 phút" },
  momentum_focus_sessions: { en: "momentum sessions", vi: "phiên tiếp đà" },
  short_focus_sessions: { en: "short sessions", vi: "phiên ngắn" },
};

export function achievementConditionUnit(
  conditionType: RankAchievementConditionType,
  isVi: boolean,
): string {
  const entry = CONDITION_UNITS[conditionType];
  return entry ? (isVi ? entry.vi : entry.en) : "";
}

export type AchievementRewardTone = "earned" | "capped" | "pending";

/**
 * What the achievement paid, not what it promised.
 *
 * - locked: the configured reward;
 * - unlocked and fully paid: `+60 XP`;
 * - unlocked with a partial payout: `+10 / 60 XP (daily cap)`;
 * - unlocked while the cap was exhausted: `Daily XP cap reached` — the cosmetic
 *   is still owned.
 */
export function describeAchievementReward(
  entry: RankAchievementEntry,
  isVi: boolean,
): { label: string; tone: AchievementRewardTone } {
  const { progress } = entry;
  const reward = progress.xpReward.toLocaleString(isVi ? "vi-VN" : "en-US");

  if (progress.status === "locked") {
    return { label: `+${reward} XP`, tone: "pending" };
  }
  if (progress.xpGranted <= 0 && progress.xpReward > 0) {
    return {
      label: isVi ? "Đã chạm trần XP ngày" : "Daily XP cap reached",
      tone: "capped",
    };
  }
  if (progress.xpGranted < progress.xpReward) {
    return {
      label: isVi
        ? `+${progress.xpGranted} / ${reward} XP (trần ngày)`
        : `+${progress.xpGranted} / ${reward} XP (daily cap)`,
      tone: "capped",
    };
  }
  return { label: `+${reward} XP`, tone: "earned" };
}

/** `4 Dec 2026` in the season's timezone; invalid input renders nothing. */
export function formatAchievementDate(
  iso: string | null,
  isVi: boolean,
  timezone: string,
): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  try {
    return new Intl.DateTimeFormat(isVi ? "vi-VN" : "en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: timezone,
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat(isVi ? "vi-VN" : "en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(date);
  }
}
