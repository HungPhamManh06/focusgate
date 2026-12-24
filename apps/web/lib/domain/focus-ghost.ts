/**
 * Focus Ghost ("đua với chính mình") — pure domain logic.
 *
 * The Ghost is a daily focus target built from the user's own history:
 * - Ghost       = max(15, round-to-nearest-5(average of the last 7 complete
 *                 local days, missing days counted as 0)).
 * - Gold Ghost  = max(Ghost + 10, round-to-nearest-5(best single day in the
 *                 last 30 complete local days)).
 * - Personal best = best single day across all history before today.
 *
 * Clarified fallback rule:
 * - No prior focus history at all (no positive focus minutes before today):
 *   Ghost = 25, Gold Ghost = 35, personal best = 0, `isDefault = true`.
 * - History exists but the last 7 complete days average below 15 (including
 *   when those 7 days are all 0): the floor applies, Ghost = 15.
 *
 * This module is dependency-free and timezone-independent: callers pass
 * `YYYY-MM-DD` local date keys and day-grouped minutes that were already
 * resolved in the workspace timezone. Date-key math uses UTC noon-free integer
 * day arithmetic so DST and host timezone never leak in.
 */

export const FOCUS_GHOST_DEFAULT_MINUTES = 25;
export const FOCUS_GHOST_FLOOR_MINUTES = 15;
export const FOCUS_GHOST_GOLD_MINIMUM_OFFSET_MINUTES = 10;
export const FOCUS_GHOST_ROUNDING_STEP_MINUTES = 5;
export const FOCUS_GHOST_AVERAGE_WINDOW_DAYS = 7;
export const FOCUS_GHOST_BEST_WINDOW_DAYS = 30;

export interface GhostDayPoint {
  /** Local calendar day key in `YYYY-MM-DD` form (workspace timezone). */
  date: string;
  /** Focus minutes recorded on that local day. May be fractional. */
  focusMinutes: number;
}

export interface FocusGhostTargets {
  /** Today's Ghost target in minutes (always a multiple of 5, >= 15, or 25 by default). */
  ghostMinutes: number;
  /** Today's Gold Ghost target in minutes (>= ghostMinutes + 10, multiple of 5). */
  goldGhostMinutes: number;
  /** Best single day across all history before today (0 when there is none). */
  personalBestMinutes: number;
  /** Best single day in the last 30 complete local days before today (0 when none). */
  best30Minutes: number;
  /** Mean focus minutes over the last 7 complete local days including zero days. */
  last7AverageMinutes: number;
  /** Completed focus minutes already banked today (server value). */
  todayCompletedMinutes: number;
  /** True when there is no prior focus history and default 25/35 targets were used. */
  isDefault: boolean;
  /** Number of prior local days with positive focus minutes. */
  historyDaysCount: number;
}

export interface FocusGhostProgress {
  /** Completed today + live elapsed minutes, clamped >= 0. */
  currentMinutes: number;
  /** Current fraction of the Ghost target, clamped to 0..1. */
  ghostProgress: number;
  /** Current fraction of the Gold Ghost target, clamped to 0..1. */
  goldProgress: number;
  /** True once currentMinutes reaches or exceeds ghostMinutes. */
  beatenGhost: boolean;
  /** True once currentMinutes reaches or exceeds goldGhostMinutes. */
  beatenGold: boolean;
  /** True when currentMinutes is strictly greater than personalBestMinutes. */
  isNewPersonalBest: boolean;
  /** Minutes still needed to reach the Ghost target (>= 0). */
  remainingToGhost: number;
  /** Minutes still needed to reach the Gold Ghost target (>= 0). */
  remainingToGold: number;
}

const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

/** Whether `value` is a real calendar date in strict `YYYY-MM-DD` form. */
export function isValidDateKey(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = DATE_KEY_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

function dateKeyToUtcMs(dateKey: string): number | null {
  if (!isValidDateKey(dateKey)) return null;
  const year = Number(dateKey.slice(0, 4));
  const month = Number(dateKey.slice(5, 7));
  const day = Number(dateKey.slice(8, 10));
  return Date.UTC(year, month - 1, day);
}

/**
 * Adds (or subtracts) whole calendar days on a `YYYY-MM-DD` key.
 * Returns the input unchanged when it is not a valid date key.
 */
export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const baseMs = dateKeyToUtcMs(dateKey);
  if (baseMs === null) return dateKey;
  const safeDelta = Number.isFinite(deltaDays) ? Math.trunc(deltaDays) : 0;
  return new Date(baseMs + safeDelta * MS_PER_DAY).toISOString().slice(0, 10);
}

/** Whole-day difference `laterKey - earlierKey`, or `null` for invalid keys. */
export function diffDateKeys(laterKey: string, earlierKey: string): number | null {
  const laterMs = dateKeyToUtcMs(laterKey);
  const earlierMs = dateKeyToUtcMs(earlierKey);
  if (laterMs === null || earlierMs === null) return null;
  return Math.round((laterMs - earlierMs) / MS_PER_DAY);
}

/** Rounds a non-negative minute value to the nearest multiple of 5 (half rounds up). */
export function roundToNearestFive(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value / FOCUS_GHOST_ROUNDING_STEP_MINUTES) * FOCUS_GHOST_ROUNDING_STEP_MINUTES;
}

function sanitizeMinutes(value: number): number {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

/**
 * Computes today's Ghost targets from local-day focus history.
 *
 * `days` may contain any range of local days (including today or future days);
 * only entries strictly before `todayKey` feed the history calculations.
 * Today's completed total is taken from `todayCompletedMinutes`.
 */
export function computeGhostTargets(
  days: readonly GhostDayPoint[],
  todayKey: string,
  todayCompletedMinutes: number,
): FocusGhostTargets {
  const safeTodayCompleted = sanitizeMinutes(todayCompletedMinutes);

  const historyByDate = new Map<string, number>();
  if (isValidDateKey(todayKey)) {
    for (const point of days) {
      if (!point || !isValidDateKey(point.date)) continue;
      if (point.date >= todayKey) continue;
      const minutes = sanitizeMinutes(point.focusMinutes);
      if (minutes <= 0) continue;
      historyByDate.set(point.date, (historyByDate.get(point.date) ?? 0) + minutes);
    }
  }

  const historyDaysCount = historyByDate.size;

  if (historyDaysCount === 0) {
    return {
      ghostMinutes: FOCUS_GHOST_DEFAULT_MINUTES,
      goldGhostMinutes:
        FOCUS_GHOST_DEFAULT_MINUTES + FOCUS_GHOST_GOLD_MINIMUM_OFFSET_MINUTES,
      personalBestMinutes: 0,
      best30Minutes: 0,
      last7AverageMinutes: 0,
      todayCompletedMinutes: safeTodayCompleted,
      isDefault: true,
      historyDaysCount: 0,
    };
  }

  let personalBestMinutes = 0;
  for (const minutes of historyByDate.values()) {
    if (minutes > personalBestMinutes) personalBestMinutes = minutes;
  }

  let last7Total = 0;
  for (let offset = 1; offset <= FOCUS_GHOST_AVERAGE_WINDOW_DAYS; offset += 1) {
    last7Total += historyByDate.get(addDaysToDateKey(todayKey, -offset)) ?? 0;
  }
  const last7AverageMinutes = last7Total / FOCUS_GHOST_AVERAGE_WINDOW_DAYS;

  let best30Minutes = 0;
  for (let offset = 1; offset <= FOCUS_GHOST_BEST_WINDOW_DAYS; offset += 1) {
    const minutes = historyByDate.get(addDaysToDateKey(todayKey, -offset)) ?? 0;
    if (minutes > best30Minutes) best30Minutes = minutes;
  }

  const ghostMinutes = Math.max(
    FOCUS_GHOST_FLOOR_MINUTES,
    roundToNearestFive(last7AverageMinutes),
  );
  const goldGhostMinutes = Math.max(
    ghostMinutes + FOCUS_GHOST_GOLD_MINIMUM_OFFSET_MINUTES,
    roundToNearestFive(best30Minutes),
  );

  return {
    ghostMinutes,
    goldGhostMinutes,
    personalBestMinutes,
    best30Minutes,
    last7AverageMinutes,
    todayCompletedMinutes: safeTodayCompleted,
    isDefault: false,
    historyDaysCount,
  };
}

/** Completed minutes today plus live elapsed seconds for the active session, as minutes. */
export function computeLiveFocusMinutes(
  todayCompletedMinutes: number,
  liveElapsedSeconds: number,
): number {
  return sanitizeMinutes(todayCompletedMinutes) + sanitizeMinutes(liveElapsedSeconds) / 60;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function hasBeatenTarget(currentMinutes: number, targetMinutes: number): boolean {
  if (targetMinutes <= 0) return currentMinutes > 0;
  return currentMinutes >= targetMinutes;
}

function ratioProgress(currentMinutes: number, targetMinutes: number): number {
  if (targetMinutes <= 0) return currentMinutes > 0 ? 1 : 0;
  return clamp01(currentMinutes / targetMinutes);
}

/**
 * Computes live progress against the targets.
 *
 * `currentMinutes` defaults to `targets.todayCompletedMinutes`; pass
 * `computeLiveFocusMinutes(targets.todayCompletedMinutes, elapsedSeconds)` (or
 * the sum directly) while a session is running. Overflow never exceeds 1 on the
 * progress bars, and remaining values never go below 0.
 */
export function computeGhostProgress(
  targets: Pick<
    FocusGhostTargets,
    "ghostMinutes" | "goldGhostMinutes" | "personalBestMinutes"
  > & { todayCompletedMinutes?: number },
  currentMinutes?: number,
): FocusGhostProgress {
  const ghostMinutes = sanitizeMinutes(targets.ghostMinutes);
  const goldGhostMinutes = sanitizeMinutes(targets.goldGhostMinutes);
  const personalBestMinutes = sanitizeMinutes(targets.personalBestMinutes);
  const current = sanitizeMinutes(currentMinutes ?? targets.todayCompletedMinutes ?? 0);

  return {
    currentMinutes: current,
    ghostProgress: ratioProgress(current, ghostMinutes),
    goldProgress: ratioProgress(current, goldGhostMinutes),
    beatenGhost: hasBeatenTarget(current, ghostMinutes),
    beatenGold: hasBeatenTarget(current, goldGhostMinutes),
    isNewPersonalBest: current > personalBestMinutes,
    remainingToGhost: Math.max(0, ghostMinutes - current),
    remainingToGold: Math.max(0, goldGhostMinutes - current),
  };
}

/**
 * Percent position (0..100) of a minute target along a ring/goal of
 * `totalGoalMinutes`, for placing an inline ghost marker on `ProgressRing`.
 */
export function getGhostRingMarkerPercent(
  targetMinutes: number,
  totalGoalMinutes: number,
): number {
  if (
    !Number.isFinite(targetMinutes) ||
    !Number.isFinite(totalGoalMinutes) ||
    totalGoalMinutes <= 0
  ) {
    return 0;
  }
  return clamp01(targetMinutes / totalGoalMinutes) * 100;
}

/** Ghost and Gold Ghost marker positions (0..100) on a session ring of `totalGoalMinutes`. */
export function getGhostRingMarkerPercents(
  targets: Pick<FocusGhostTargets, "ghostMinutes" | "goldGhostMinutes">,
  totalGoalMinutes: number,
): { ghostPercent: number; goldPercent: number } {
  return {
    ghostPercent: getGhostRingMarkerPercent(targets.ghostMinutes, totalGoalMinutes),
    goldPercent: getGhostRingMarkerPercent(targets.goldGhostMinutes, totalGoalMinutes),
  };
}
