import type { FocusHistorySession } from "./types";
import {
  isCountedFocusRecord,
  isFocusCreditEligible,
} from "../focus-tracking.ts";

export interface FocusRhythm {
  minutesByHour: number[]; // length 24
  minutesByDay: number[]; // length 7, 0=Sun
  bestHour: number | null;
  confidence: "low" | "medium" | "high";
}

export interface SessionEffectiveness {
  completedCount: number;
  trackedCount: number;
  creditEligibleCount: number;
  attemptedCount: number;
  cancelledCount: number;
  completionRate: number | null;
  medianActiveMinutes: number | null;
  avgPlannedMinutes: number | null;
  pauseRate: number | null;
  typeDistribution: Record<string, number>;
}

export interface EnergyRelationship {
  samples: number;
  highSamples: number;
  mediumSamples: number;
  lowSamples: number;
  sampleCounts: { high: number; medium: number; low: number };
  supported: boolean;
  comparisonSupported: boolean;
  isSupported: boolean;
  confidence: "none" | "low" | "medium" | "high";
  adequacy: "none" | "low" | "medium" | "high";
  summary: string;
}

export interface MomentumInsights {
  microFocusCount: number;
  quickFocusCount: number;
  standardCount: number;
  progressionState:
    | "short_sessions_only"
    | "mixed_session_types"
    | "chronological_progression"
    | "insufficient_history";
  progressionNote: string;
}

export interface WeeklyReflection {
  thisWeekMinutes: number;
  lastWeekMinutes: number;
  changePercent: number | null;
  summary: string;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
  }
  return sorted[mid] ?? 0;
}

export function computeFocusRhythm(
  sessions: readonly FocusHistorySession[],
  timezone: string,
): FocusRhythm {
  const minutesByHour = Array.from({ length: 24 }, () => 0);
  const minutesByDay = Array.from({ length: 7 }, () => 0);

  for (const s of sessions) {
    if (!isCountedFocusRecord(s as never)) continue;
    const mins = s.activeSeconds > 0 ? s.activeSeconds / 60 : s.actualMinutes;
    const d = new Date(s.startedAt);
    try {
      const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: timezone,
        hour: "numeric",
        weekday: "short",
        hour12: false,
      }).formatToParts(d);
      const hourStr = parts.find((p) => p.type === "hour")?.value ?? "0";
      const hour = Math.max(0, Math.min(23, parseInt(hourStr, 10) || 0));
      minutesByHour[hour] = (minutesByHour[hour] ?? 0) + mins;
      const weekday = d.toLocaleDateString("en-US", { timeZone: timezone, weekday: "short" });
      const dayIndex = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(weekday);
      if (dayIndex >= 0) minutesByDay[dayIndex] = (minutesByDay[dayIndex] ?? 0) + mins;
    } catch {
      // ignore
    }
  }

  const total = minutesByHour.reduce((a, b) => a + b, 0);
  let bestHour: number | null = null;
  if (total > 0) {
    let max = -1;
    for (let h = 0; h < 24; h++) {
      const val = minutesByHour[h] ?? 0;
      if (val > max) {
        max = val;
        bestHour = h;
      }
    }
  }

  const completedCount = sessions.filter((s) => isCountedFocusRecord(s as never)).length;
  const confidence: "low" | "medium" | "high" =
    completedCount >= 15 ? "high" : completedCount >= 5 ? "medium" : "low";

  return { minutesByHour, minutesByDay, bestHour, confidence };
}

export function computeSessionEffectiveness(
  sessions: readonly FocusHistorySession[],
): SessionEffectiveness {
  const completed = sessions.filter((s) => s.status === "completed");
  const tracked = completed.filter((s) => isCountedFocusRecord(s as never));
  const creditEligible = completed.filter((s) => isFocusCreditEligible(s as never));
  const cancelled = sessions.filter((s) => s.status === "cancelled").length;

  const activeMins = tracked.map((s) =>
    s.activeSeconds > 0 ? s.activeSeconds / 60 : s.actualMinutes,
  );
  const planned = tracked.map((s) => s.plannedMinutes);

  const typeDistribution: Record<string, number> = {};
  for (const s of tracked) {
    typeDistribution[s.sessionType] = (typeDistribution[s.sessionType] ?? 0) + 1;
  }

  const pausedSessions = tracked.filter((s) => (s.pausedSeconds ?? 0) > 0).length;

  return {
    completedCount: tracked.length,
    trackedCount: tracked.length,
    creditEligibleCount: creditEligible.length,
    attemptedCount: sessions.length,
    cancelledCount: cancelled,
    completionRate: completed.length > 0 ? tracked.length / completed.length : null,
    medianActiveMinutes: median(activeMins),
    avgPlannedMinutes:
      planned.length > 0 ? planned.reduce((a, b) => a + b, 0) / planned.length : null,
    pauseRate: tracked.length > 0 ? pausedSessions / tracked.length : null,
    typeDistribution,
  };
}

const MIN_ENERGY_SAMPLES_PER_GROUP = 5;

function isValidTimeZone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

function medianOrNull(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
  }
  return sorted[mid] ?? 0;
}

export function computeEnergyRelationship(
  sessions: readonly FocusHistorySession[],
  energyByDate: Record<string, "high" | "medium" | "low">,
  timezone: string = "UTC",
  locale: "vi" | "en" = "en",
): EnergyRelationship {
  if (!isValidTimeZone(timezone)) {
    const summary =
      locale === "vi"
        ? "Múi giờ không hợp lệ, không thể so sánh năng lượng và thời gian tập trung."
        : "Timezone is invalid; energy and focus time cannot be compared.";
    return {
      samples: 0,
      highSamples: 0,
      mediumSamples: 0,
      lowSamples: 0,
      sampleCounts: { high: 0, medium: 0, low: 0 },
      supported: false,
      comparisonSupported: false,
      isSupported: false,
      confidence: "none",
      adequacy: "none",
      summary,
    };
  }

  const byEnergy: Record<"high" | "medium" | "low", number[]> = {
    high: [],
    medium: [],
    low: [],
  };
  for (const s of sessions) {
    if (!isCountedFocusRecord(s as never)) continue;
    let date = s.startedAt.slice(0, 10);
    date = new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date(s.startedAt));
    const energy = energyByDate[date];
    if (!energy) continue;
    const mins = s.activeSeconds > 0 ? s.activeSeconds / 60 : s.actualMinutes;
    byEnergy[energy].push(mins);
  }
  const highSamples = byEnergy.high.length;
  const mediumSamples = byEnergy.medium.length;
  const lowSamples = byEnergy.low.length;
  const samples = highSamples + mediumSamples + lowSamples;
  const sampleCounts = { high: highSamples, medium: mediumSamples, low: lowSamples };

  const supported = highSamples >= MIN_ENERGY_SAMPLES_PER_GROUP && lowSamples >= MIN_ENERGY_SAMPLES_PER_GROUP;
  const comparedSamples = highSamples + lowSamples;
  const confidence: EnergyRelationship["confidence"] = supported
    ? comparedSamples >= 20
      ? "high"
      : "medium"
    : samples > 0
      ? "low"
      : "none";

  if (!supported) {
    const summary =
      locale === "vi"
        ? "Chưa đủ dữ liệu để so sánh mức năng lượng và thời gian tập trung."
        : "Not enough data to compare energy levels and focus time.";
    return {
      samples,
      highSamples,
      mediumSamples,
      lowSamples,
      sampleCounts,
      supported,
      comparisonSupported: false,
      isSupported: false,
      confidence,
      adequacy: confidence,
      summary,
    };
  }

  const highMedian = medianOrNull(byEnergy.high) ?? 0;
  const lowMedian = medianOrNull(byEnergy.low) ?? 0;
  let summary: string;
  if (highMedian > lowMedian + 5) {
    summary =
      locale === "vi"
        ? "Trong dữ liệu đã ghi nhận, các phiên hoàn thành vào ngày năng lượng cao có thời lượng tập trung trung vị dài hơn."
        : "In recorded data, completed sessions on high-energy days had a longer median focus time.";
  } else if (lowMedian > highMedian + 5) {
    summary =
      locale === "vi"
        ? "Trong dữ liệu đã ghi nhận, các phiên hoàn thành vào ngày năng lượng thấp có thời lượng tập trung trung vị dài hơn."
        : "In recorded data, completed sessions on low-energy days had a longer median focus time.";
  } else {
    summary =
      locale === "vi"
        ? "Thời lượng tập trung trung vị khá tương đồng giữa các mức năng lượng."
        : "Median focus time was similar across energy levels.";
  }

  return {
    samples,
    highSamples,
    mediumSamples,
    lowSamples,
    sampleCounts,
    supported: true,
    comparisonSupported: true,
    isSupported: true,
    confidence,
    adequacy: confidence,
    summary,
  };
}

export function computeMomentumInsights(
  sessions: readonly FocusHistorySession[],
  locale: "vi" | "en" = "en",
): MomentumInsights {
  let micro = 0;
  let quick = 0;
  let standard = 0;
  const valid = sessions.filter((s) => isCountedFocusRecord(s as never));
  for (const s of valid) {
    if (s.sessionType === "micro_focus_1m") micro += 1;
    else if (s.sessionType === "quick_focus_2m") quick += 1;
    else standard += 1;
  }

  let progressionState: MomentumInsights["progressionState"] = "insufficient_history";
  if (valid.length < 3) {
    progressionState = "insufficient_history";
  } else if (micro === 0 && quick === 0) {
    progressionState = "mixed_session_types";
  } else if (standard === 0) {
    progressionState = "short_sessions_only";
  } else {
    const ordered = [...valid].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
    const firstShort = ordered.findIndex((s) => s.sessionType === "micro_focus_1m" || s.sessionType === "quick_focus_2m");
    const firstLong = ordered.findIndex((s) => s.sessionType !== "micro_focus_1m" && s.sessionType !== "quick_focus_2m");
    if (firstShort >= 0 && firstLong >= 0 && firstShort < firstLong) {
      progressionState = "chronological_progression";
    } else {
      progressionState = "mixed_session_types";
    }
  }

  let progressionNote: string;
  if (progressionState === "insufficient_history") {
    progressionNote =
      locale === "vi" ? "Chưa đủ lịch sử để xác định xu hướng." : "Not enough history to determine a trend.";
  } else if (progressionState === "short_sessions_only") {
    progressionNote =
      locale === "vi" ? "Bạn đã sử dụng các phiên ngắn để bắt đầu." : "You used short sessions to get started.";
  } else if (progressionState === "chronological_progression") {
    progressionNote =
      locale === "vi"
        ? "Bạn bắt đầu bằng phiên ngắn, sau đó hoàn thành phiên dài hơn."
        : "You started with a short session and later completed a longer session.";
  } else {
    progressionNote =
      locale === "vi" ? "Bạn đã sử dụng cả phiên ngắn và phiên dài." : "You used both short and longer sessions.";
  }

  return {
    microFocusCount: micro,
    quickFocusCount: quick,
    standardCount: standard,
    progressionState,
    progressionNote,
  };
}

export function computeWeeklyReflection(
  thisWeekMinutes: number,
  lastWeekMinutes: number,
  locale: "vi" | "en" = "en",
): WeeklyReflection {
  let changePercent: number | null = null;
  if (lastWeekMinutes > 0) {
    changePercent = Math.round(((thisWeekMinutes - lastWeekMinutes) / lastWeekMinutes) * 100);
  }
  let summary =
    locale === "vi"
      ? "Thời gian tập trung tuần này tương tự tuần trước."
      : "Focus time was similar to last week.";
  if (changePercent !== null) {
    if (changePercent >= 10)
      summary =
        locale === "vi"
          ? "Tuần này bạn tập trung nhiều hơn tuần trước."
          : "You focused more this week than last week.";
    else if (changePercent <= -10)
      summary =
        locale === "vi"
          ? "Tuần này bạn tập trung ít hơn tuần trước."
          : "You focused less this week than last week.";
  } else if (thisWeekMinutes > 0 && lastWeekMinutes === 0) {
    summary =
      locale === "vi"
        ? "Tuần trước chưa có phiên tập trung hợp lệ."
        : "No valid focus sessions were recorded last week.";
  } else if (thisWeekMinutes === 0 && lastWeekMinutes === 0) {
    summary =
      locale === "vi"
        ? "Chưa có phiên tập trung hợp lệ trong cả hai tuần."
        : "No valid focus sessions were recorded in either week.";
  }
  return { thisWeekMinutes, lastWeekMinutes, changePercent, summary };
}