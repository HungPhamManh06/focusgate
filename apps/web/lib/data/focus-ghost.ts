import "server-only";

import { getStatistics } from "./stats";
import { getTodayFocusSummary } from "./focus";
import { computeGhostTargets, type GhostDayPoint } from "@/lib/domain/focus-ghost";

export interface FocusGhostSnapshot {
  ghostMinutes: number;
  goldGhostMinutes: number;
  personalBestMinutes: number;
  best30Minutes: number;
  last7AverageMinutes: number;
  todayCompletedMinutes: number;
  isDefault: boolean;
  historyDaysCount: number;
  todayKey: string;
}

export async function getFocusGhostSnapshot(
  locale: "en" | "vi" = "en",
  request?: Request,
): Promise<FocusGhostSnapshot> {
  let stats = null;
  let todaySummary = null;
  try {
    stats = await getStatistics(30, locale, request);
  } catch {
    stats = null;
  }
  try {
    todaySummary = await getTodayFocusSummary(request);
  } catch {
    todaySummary = null;
  }

  const days: GhostDayPoint[] = (stats?.days ?? []).map((day) => ({
    date: day.date,
    focusMinutes: day.focusMinutes,
  }));

  // Determine today's key from stats' last day (stats ends today) or compute.
  const todayKey = stats?.days?.length
    ? stats.days[stats.days.length - 1]!.date
    : new Date().toISOString().slice(0, 10);

  const todayCompletedMinutes = todaySummary?.minutes ?? 0;

  const targets = computeGhostTargets(days, todayKey, todayCompletedMinutes);

  return {
    ghostMinutes: targets.ghostMinutes,
    goldGhostMinutes: targets.goldGhostMinutes,
    personalBestMinutes: targets.personalBestMinutes,
    best30Minutes: targets.best30Minutes,
    last7AverageMinutes: targets.last7AverageMinutes,
    todayCompletedMinutes: targets.todayCompletedMinutes,
    isDefault: targets.isDefault,
    historyDaysCount: targets.historyDaysCount,
    todayKey,
  };
}
