/**
 * Presentation helpers for the challenge sections. No thresholds, rewards or
 * progress math live here: every number comes from the server payload.
 */

/** `6h 12m`, `45m`, `2d 3h` — a coarse, honest remaining-time label. */
export function formatChallengeRemaining(
  target: string,
  isVi: boolean,
  now: number = Date.now(),
): string {
  const end = Date.parse(target);
  if (Number.isNaN(end)) return "";

  const totalMinutes = Math.floor((end - now) / 60000);
  if (totalMinutes <= 0) return isVi ? "Đã kết thúc" : "Ended";

  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) {
    return isVi
      ? `${days} ngày ${hours} giờ`
      : `${days}d ${hours}h`;
  }
  if (hours > 0) {
    return isVi ? `${hours} giờ ${minutes} phút` : `${hours}h ${minutes}m`;
  }
  return isVi ? `${minutes} phút` : `${minutes}m`;
}

/** 0–100, floored so a bar only fills when the target is truly reached. */
export function challengePercent(progress: number, target: number): number {
  if (!Number.isFinite(progress) || !Number.isFinite(target) || target <= 0) return 0;
  return Math.min(100, Math.max(0, Math.floor((progress / target) * 100)));
}

/**
 * What the server actually paid. A configured reward is never shown as earned:
 * the daily XP cap can pay a quest partially or not at all.
 */
export function describeQuestReward(
  quest: { status: string; xpReward: number; xpGranted: number },
  isVi: boolean,
): { label: string; tone: "reward" | "capped" | "pending" } {
  if (quest.status === "completed") {
    if (quest.xpGranted <= 0) {
      return {
        label: isVi ? "Đã đạt giới hạn XP hôm nay" : "Daily XP cap reached",
        tone: "capped",
      };
    }
    if (quest.xpGranted < quest.xpReward) {
      return {
        label: isVi
          ? `+${quest.xpGranted} / ${quest.xpReward} XP (giới hạn ngày)`
          : `+${quest.xpGranted} / ${quest.xpReward} XP (daily cap)`,
        tone: "capped",
      };
    }
    return { label: `+${quest.xpGranted} XP`, tone: "reward" };
  }

  if (quest.status === "expired") {
    return { label: isVi ? "Hết hạn — không có XP" : "Expired — no XP", tone: "capped" };
  }

  return { label: `+${quest.xpReward} XP`, tone: "pending" };
}

/**
 * Formats a quest's calendar window (`startsAt`..`expiresAt`, where `expiresAt`
 * is exclusive midnight of the next period) so expired history rows clearly show
 * which past day or week they belonged to.
 */
export function formatQuestPeriodWindow(
  quest: { period: "daily" | "weekly"; startsAt: string; expiresAt: string },
  timezone: string,
  isVi: boolean,
): string {
  const startMs = Date.parse(quest.startsAt);
  const endMs = Date.parse(quest.expiresAt);
  if (Number.isNaN(startMs)) return "";

  const locale = isVi ? "vi-VN" : "en-US";
  const fmt = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    timeZone: timezone || "UTC",
  });

  if (quest.period === "daily" || Number.isNaN(endMs) || endMs <= startMs) {
    return fmt.format(new Date(startMs));
  }

  // `expiresAt` is exclusive (Monday 00:00 of next week); subtract 1ms to land on Sunday.
  const inclusiveEnd = new Date(endMs - 1);
  return `${fmt.format(new Date(startMs))} – ${fmt.format(inclusiveEnd)}`;
}
