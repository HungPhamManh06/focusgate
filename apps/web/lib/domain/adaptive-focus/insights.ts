import type { FocusHistorySession } from "./types";

export interface FocusRhythm {
  minutesByHour: number[]; // length 24
  minutesByDay: number[]; // length 7, 0=Sun
  bestHour: number | null;
  confidence: "low" | "medium" | "high";
}

export interface SessionEffectiveness {
  completedCount: number;
  cancelledCount: number;
  completionRate: number | null;
  medianActiveMinutes: number | null;
  avgPlannedMinutes: number | null;
  pauseRate: number | null;
  typeDistribution: Record<string, number>;
}

export interface EnergyRelationship {
  samples: number;
  summary: string;
}

export interface MomentumInsights {
  microFocusCount: number;
  quickFocusCount: number;
  standardCount: number;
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
    if (s.status !== "completed" || !s.isValid) continue;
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

  const completedCount = sessions.filter((s) => s.status === "completed" && s.isValid).length;
  const confidence: "low" | "medium" | "high" =
    completedCount >= 15 ? "high" : completedCount >= 5 ? "medium" : "low";

  return { minutesByHour, minutesByDay, bestHour, confidence };
}

export function computeSessionEffectiveness(
  sessions: readonly FocusHistorySession[],
): SessionEffectiveness {
  const completed = sessions.filter((s) => s.status === "completed");
  const valid = completed.filter((s) => s.isValid);
  const cancelled = sessions.filter((s) => s.status === "cancelled").length;

  const activeMins = valid.map((s) =>
    s.activeSeconds > 0 ? s.activeSeconds / 60 : s.actualMinutes,
  );
  const planned = valid.map((s) => s.plannedMinutes);

  const typeDistribution: Record<string, number> = {};
  for (const s of valid) {
    typeDistribution[s.sessionType] = (typeDistribution[s.sessionType] ?? 0) + 1;
  }

  const pausedSessions = valid.filter((s) => (s.pausedSeconds ?? 0) > 0).length;

  return {
    completedCount: valid.length,
    cancelledCount: cancelled,
    completionRate: completed.length > 0 ? valid.length / completed.length : null,
    medianActiveMinutes: median(activeMins),
    avgPlannedMinutes:
      planned.length > 0 ? planned.reduce((a, b) => a + b, 0) / planned.length : null,
    pauseRate: valid.length > 0 ? pausedSessions / valid.length : null,
    typeDistribution,
  };
}

export function computeEnergyRelationship(
  sessions: readonly FocusHistorySession[],
  energyByDate: Record<string, "high" | "medium" | "low">,
  timezone: string = "UTC",
): EnergyRelationship {
  const byEnergy: Record<string, number[]> = { high: [], medium: [], low: [] };
  const getArr = (k: string) => byEnergy[k] ?? [];
  for (const s of sessions) {
    if (s.status !== "completed" || !s.isValid) continue;
    let date = s.startedAt.slice(0, 10);
    try {
      date = new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date(s.startedAt));
    } catch {
      // keep UTC slice
    }
    const energy = energyByDate[date];
    if (!energy) continue;
    const mins = s.activeSeconds > 0 ? s.activeSeconds / 60 : s.actualMinutes;
    (byEnergy[energy] ?? (byEnergy[energy] = [])).push(mins);
  }
  const samples = (byEnergy.high?.length ?? 0) + (byEnergy.medium?.length ?? 0) + (byEnergy.low?.length ?? 0);
  if (samples < 5) {
    return { samples, summary: "Not enough data to compare energy and focus." };
  }
  const avg = (arr: number[] | undefined) =>
    arr && arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
  const highAvg = avg(byEnergy.high);
  const lowAvg = avg(byEnergy.low);
  let summary = "Focus duration was similar across energy levels.";
  if (highAvg > lowAvg + 5) {
    summary = "You tended to focus longer on high-energy days.";
  } else if (lowAvg > highAvg + 5) {
    summary = "You tended to focus longer on low-energy days.";
  }
  return { samples, summary };
}

export function computeMomentumInsights(
  sessions: readonly FocusHistorySession[],
): MomentumInsights {
  let micro = 0;
  let quick = 0;
  let standard = 0;
  for (const s of sessions) {
    if (s.status !== "completed" || !s.isValid) continue;
    if (s.sessionType === "micro_focus_1m") micro += 1;
    else if (s.sessionType === "quick_focus_2m") quick += 1;
    else standard += 1;
  }
  const progressionNote =
    micro > 0 && (quick > 0 || standard > 0)
      ? "You progressed from short sessions to longer focus."
      : micro > 0
        ? "You used Micro Focus to get started."
        : "No Micro Focus sessions recorded yet.";
  return { microFocusCount: micro, quickFocusCount: quick, standardCount: standard, progressionNote };
}

export function computeWeeklyReflection(
  thisWeekMinutes: number,
  lastWeekMinutes: number,
): WeeklyReflection {
  let changePercent: number | null = null;
  if (lastWeekMinutes > 0) {
    changePercent = Math.round(((thisWeekMinutes - lastWeekMinutes) / lastWeekMinutes) * 100);
  }
  let summary = "Focus time was similar to last week.";
  if (changePercent !== null) {
    if (changePercent >= 10) summary = "You focused more this week than last week.";
    else if (changePercent <= -10) summary = "You focused less this week than last week.";
  } else if (thisWeekMinutes > 0 && lastWeekMinutes === 0) {
    summary = "You started tracking focus this week.";
  }
  return { thisWeekMinutes, lastWeekMinutes, changePercent, summary };
}