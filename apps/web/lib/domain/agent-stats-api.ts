import type { DayPoint, Statistics } from "../data/types.ts";

/**
 * Pure shaping/validation for `/api/agent/statistics` and `/api/agent/health`.
 *
 * Mirrors the derived numbers the web `/statistics` page renders so the native
 * client gets the same discipline score, 7-day comparison and heatmap without
 * recomputing them from raw rows.
 */

export type StatisticsRange = 7 | 30 | 90;
export const STATISTICS_ALLOWED_RANGES = [7, 30, 90] as const;
export const STATISTICS_DEFAULT_RANGE: StatisticsRange = 30;

export type StatisticsRangeResult =
  | { ok: true; range: StatisticsRange }
  | { ok: false; error: string };

/** `?range=7|30|90`, default 30; anything else is a 400. */
export function parseStatisticsRange(
  raw: string | null | undefined,
): StatisticsRangeResult {
  if (raw === null || raw === undefined || raw.trim() === "") {
    return { ok: true, range: STATISTICS_DEFAULT_RANGE };
  }
  const trimmed = raw.trim();
  if (trimmed === "7" || trimmed === "30" || trimmed === "90") {
    return { ok: true, range: Number(trimmed) as StatisticsRange };
  }
  return { ok: false, error: "range must be one of 7, 30, or 90." };
}

export const HEALTH_DAYS_DEFAULT = 30;
export const HEALTH_DAYS_MIN = 1;
export const HEALTH_DAYS_MAX = 365;

/** `?days=` for `/api/agent/health`: 1..365, default 30, non-numeric falls back. */
export function parseHealthDays(raw: string | null | undefined): number {
  if (raw === null || raw === undefined || raw.trim() === "") {
    return HEALTH_DAYS_DEFAULT;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return HEALTH_DAYS_DEFAULT;
  return Math.min(HEALTH_DAYS_MAX, Math.max(HEALTH_DAYS_MIN, Math.trunc(parsed)));
}

export type DisciplineGrade = "S" | "A" | "B" | "C";

export interface DisciplineScore {
  score: number;
  grade: DisciplineGrade;
  consistencyScore: number;
  focusScore: number;
  completionScore: number;
  activeDays: number;
  periodDays: number;
  focusMinutes: number;
  completionRate: number;
}

/** Same 0–100 composite as `DisciplineScoreRing` on the web statistics page. */
export function buildDisciplineScore(
  input: Pick<Statistics, "days" | "periodDays" | "focusMinutes" | "completionRate">,
): DisciplineScore {
  const periodDays = Math.max(1, input.periodDays);
  const activeDays = input.days.filter((day) => day.focusMinutes > 0).length;
  const consistencyScore = Math.min(
    40,
    Math.round((activeDays / periodDays) * 40),
  );
  const targetFocus = Math.max(60, periodDays * 45);
  const focusScore = Math.min(
    35,
    Math.round((Math.max(0, input.focusMinutes) / targetFocus) * 35),
  );
  const completionScore = Math.min(
    25,
    Math.round((Math.min(100, Math.max(0, input.completionRate)) / 100) * 25),
  );
  const score = Math.min(100, consistencyScore + focusScore + completionScore);
  const grade: DisciplineGrade =
    score >= 85 ? "S" : score >= 70 ? "A" : score >= 50 ? "B" : "C";

  return {
    score,
    grade,
    consistencyScore,
    focusScore,
    completionScore,
    activeDays,
    periodDays: input.periodDays,
    focusMinutes: input.focusMinutes,
    completionRate: input.completionRate,
  };
}

export interface WeeklyComparisonDay {
  date: string;
  label: string;
  currentMinutes: number;
  previousMinutes: number;
}

export interface WeeklyComparison {
  currentTotalMinutes: number;
  previousTotalMinutes: number;
  deltaMinutes: number;
  baselineUsed: boolean;
  days: WeeklyComparisonDay[];
}

/**
 * Latest 7 days vs the prior 7 days (or the current-week average baseline when
 * fewer than 14 days exist), mirroring `WeeklyComparisonChart`.
 */
export function buildWeeklyComparison(
  days: ReadonlyArray<Pick<DayPoint, "date" | "focusMinutes">>,
): WeeklyComparison {
  const current7 = days.slice(-7);
  const previous7 = days.length >= 14 ? days.slice(-14, -7) : [];
  const baselineUsed = previous7.length === 0;
  const fallback =
    current7.length > 0
      ? Math.round(
          current7.reduce((sum, day) => sum + day.focusMinutes, 0) / current7.length,
        )
      : 0;

  const pairs: WeeklyComparisonDay[] = current7.map((day, idx) => ({
    date: day.date,
    label: day.date.slice(5),
    currentMinutes: day.focusMinutes,
    previousMinutes: previous7[idx]?.focusMinutes ?? fallback,
  }));

  const currentTotalMinutes = pairs.reduce((sum, p) => sum + p.currentMinutes, 0);
  const previousTotalMinutes = pairs.reduce((sum, p) => sum + p.previousMinutes, 0);

  return {
    currentTotalMinutes,
    previousTotalMinutes,
    deltaMinutes: currentTotalMinutes - previousTotalMinutes,
    baselineUsed,
    days: pairs,
  };
}

export type HeatmapLevel = 0 | 1 | 2 | 3 | 4;

export interface HeatmapDay {
  date: string;
  focusMinutes: number;
  tasksCompleted: number;
  level: HeatmapLevel;
}

export interface DisciplineHeatmap {
  days: HeatmapDay[];
  activeDays: number;
  totalFocusMinutes: number;
  maxFocusMinutes: number;
}

export function heatmapLevelForMinutes(minutes: number): HeatmapLevel {
  if (!(minutes > 0)) return 0;
  if (minutes < 25) return 1;
  if (minutes < 60) return 2;
  if (minutes < 120) return 3;
  return 4;
}

/** Bounded 28-day heatmap derived from the daily series. */
export function buildHeatmap(
  days: ReadonlyArray<Pick<DayPoint, "date" | "focusMinutes" | "tasksCompleted">>,
): DisciplineHeatmap {
  const recent = days.slice(-28);
  const points: HeatmapDay[] = recent.map((day) => ({
    date: day.date,
    focusMinutes: day.focusMinutes,
    tasksCompleted: day.tasksCompleted,
    level: heatmapLevelForMinutes(day.focusMinutes),
  }));
  return {
    days: points,
    activeDays: points.filter((p) => p.focusMinutes > 0).length,
    totalFocusMinutes: points.reduce((sum, p) => sum + p.focusMinutes, 0),
    maxFocusMinutes: points.reduce((max, p) => Math.max(max, p.focusMinutes), 0),
  };
}

export interface MobileStatistics extends Statistics {
  range: StatisticsRange;
  activeDays: number;
  averageFocusMinutes: number;
  disciplineScore: DisciplineScore;
  weeklyComparison: WeeklyComparison;
  heatmap: DisciplineHeatmap;
}

/** `getStatistics()` output plus the derived mobile view (all fields preserved). */
export function shapeStatisticsForMobile(stats: Statistics): MobileStatistics {
  const periodDays = Math.max(1, stats.periodDays);
  const activeDays = stats.days.filter((day) => day.focusMinutes > 0).length;
  return {
    ...stats,
    range: stats.periodDays as StatisticsRange,
    activeDays,
    averageFocusMinutes: Math.round(stats.focusMinutes / periodDays),
    disciplineScore: buildDisciplineScore(stats),
    weeklyComparison: buildWeeklyComparison(stats.days),
    heatmap: buildHeatmap(stats.days),
  };
}

export const AGENT_STATS_NO_STORE_HEADERS: Record<string, string> = {
  "Cache-Control": "no-store, max-age=0",
};
