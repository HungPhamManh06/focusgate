/**
 * Unified focus-session tracking helpers.
 *
 * The database `public.focus_sessions` table is the single source of truth for
 * every productive focus session (Focus Mode, quick 2m timer, and future
 * Micro/Momentum sessions). These pure helpers are shared by server data reads
 * and client timers so daily totals and pause handling stay consistent.
 */

export const FOCUS_SESSION_TYPES = [
  "standard_focus",
  "quick_focus_2m",
  "micro_focus_1m",
  "momentum_focus_5m",
] as const;

export type FocusSessionType = (typeof FOCUS_SESSION_TYPES)[number];

export const SHORT_FOCUS_SESSION_TYPES: readonly FocusSessionType[] = [
  "quick_focus_2m",
  "micro_focus_1m",
  "momentum_focus_5m",
];

export const MAX_FOCUS_ACTIVE_SECONDS = 600 * 60;

export type TrackingFocusStatus = "running" | "paused" | "completed" | "cancelled";

export interface FocusTrackingRecord {
  sessionType: FocusSessionType;
  status: TrackingFocusStatus;
  startedAt: string;
  endedAt?: string | null;
  pausedAt?: string | null;
  pausedSeconds?: number;
  activeSeconds?: number;
  actualMinutes?: number;
  plannedMinutes?: number;
  isValid?: boolean;
}

export interface FocusDailySummary {
  /** Total focused seconds today: valid completed sessions + current active session. */
  seconds: number;
  /** Display-friendly whole minutes. */
  minutes: number;
  completedSeconds: number;
  activeSeconds: number;
  /** Completed sessions today, including short sessions. */
  sessions: number;
  /** Sessions counted as valid for today's focus total. */
  validSessions: number;
}

export function isFocusSessionType(value: unknown): value is FocusSessionType {
  return (
    typeof value === "string" &&
    (FOCUS_SESSION_TYPES as readonly string[]).includes(value)
  );
}

export function sanitizeFocusSessionType(value: unknown): FocusSessionType {
  return isFocusSessionType(value) ? value : "standard_focus";
}

/**
 * True when a focus-session mutation was rejected because the server row is
 * already closed (completed or cancelled) — for example when another device or
 * an earlier auto-complete closed it first.
 */
export function isClosedFocusSessionError(message: string | null | undefined): boolean {
  if (!message) return false;
  return (
    /focus_session_closed/i.test(message) ||
    /session (?:was|is) (?:already )?(?:cancelled|completed|closed)/i.test(message)
  );
}

export function isShortFocusSessionType(
  value: FocusSessionType,
): boolean {
  return SHORT_FOCUS_SESSION_TYPES.includes(value);
}

function clampActiveSeconds(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(MAX_FOCUS_ACTIVE_SECONDS, Math.max(0, Math.floor(value)));
}

function timestampMs(value: string | null | undefined): number | null {
  if (!value) return null;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Server-equivalent active duration for a session.
 * - completed: stored server-validated `activeSeconds` (falls back to actualMinutes)
 * - running: elapsed time minus accumulated paused seconds
 * - paused: elapsed up to `pausedAt` minus accumulated paused seconds
 * - cancelled: 0
 * Client-supplied durations are never accepted as-is on the server; this is for
 * rendering countdowns and for aggregating already server-stored rows.
 */
export function computeActiveFocusSeconds(
  record: Pick<
    FocusTrackingRecord,
    | "status"
    | "startedAt"
    | "endedAt"
    | "pausedAt"
    | "pausedSeconds"
    | "activeSeconds"
    | "actualMinutes"
  >,
  nowMs: number = Date.now(),
): number {
  if (record.status === "cancelled") return 0;

  const pausedSeconds = Math.max(0, Math.floor(record.pausedSeconds ?? 0));

  if (record.status === "completed") {
    const stored = record.activeSeconds ?? 0;
    if (Number.isFinite(stored) && stored > 0) return clampActiveSeconds(stored);
    const fallbackMinutes = Math.max(0, record.actualMinutes ?? 0);
    if (fallbackMinutes > 0) return clampActiveSeconds(fallbackMinutes * 60);
    const startedMs = timestampMs(record.startedAt);
    const endedMs = timestampMs(record.endedAt) ?? startedMs;
    if (startedMs === null || endedMs === null) return 0;
    return clampActiveSeconds(
      Math.floor((endedMs - startedMs) / 1000) - pausedSeconds,
    );
  }

  const startedMs = timestampMs(record.startedAt);
  if (startedMs === null) return 0;
  const referenceMs =
    record.status === "paused"
      ? (timestampMs(record.pausedAt) ?? nowMs)
      : nowMs;
  return clampActiveSeconds(
    Math.floor((referenceMs - startedMs) / 1000) - pausedSeconds,
  );
}

/**
 * Whether a completed session counts toward the unified daily focus total.
 * Standard Focus Mode keeps the existing server `is_valid` gate.
 * Short-focus sessions count their server-validated active duration even when
 * they are intentionally excluded from legacy XP/plan credit.
 */
/**
 * Whether a completed session counts toward Focus Tracking time.
 * This is intentionally separate from credit eligibility: Short Focus sessions
 * can contribute tracked time without earning Focus credit, XP or Rank.
 */
export function isCountedFocusRecord(record: FocusTrackingRecord): boolean {
  if (record.status !== "completed") return false;
  if (!isFocusSessionType(record.sessionType)) return false;
  if (isShortFocusSessionType(record.sessionType)) {
    return computeActiveFocusSeconds(record) > 0;
  }
  return Boolean(record.isValid);
}

/** Alias for tracking success; kept for callers that name the concept explicitly. */
export function isTrackingSuccessful(record: FocusTrackingRecord): boolean {
  return isCountedFocusRecord(record);
}
export function isTrackingSuccess(record: FocusTrackingRecord): boolean {
  return isCountedFocusRecord(record);
}
export function isTrackedFocusRecord(record: FocusTrackingRecord): boolean {
  return isCountedFocusRecord(record);
}
export function isFocusTrackingSuccess(record: FocusTrackingRecord): boolean {
  return isCountedFocusRecord(record);
}
export function isFocusTrackingSuccessful(record: FocusTrackingRecord): boolean {
  return isCountedFocusRecord(record);
}
export function isSuccessfulFocusRecord(record: FocusTrackingRecord): boolean {
  return isCountedFocusRecord(record);
}
export function isTrackingSuccessfulFocusRecord(record: FocusTrackingRecord): boolean {
  return isCountedFocusRecord(record);
}

/** Whether a completed session can earn Focus credit, XP or Rank. */
export function isFocusCreditEligible(record: FocusTrackingRecord): boolean {
  if (record.status !== "completed") return false;
  if (!isFocusSessionType(record.sessionType)) return false;
  if (isShortFocusSessionType(record.sessionType)) return false;
  return Boolean(record.isValid);
}
export function isFocusCreditEligibleRecord(record: FocusTrackingRecord): boolean {
  return isFocusCreditEligible(record);
}
export function isCreditEligibleFocusRecord(record: FocusTrackingRecord): boolean {
  return isFocusCreditEligible(record);
}
export function hasFocusCredit(record: FocusTrackingRecord): boolean {
  return isFocusCreditEligible(record);
}
export function isEligibleForFocusCredit(record: FocusTrackingRecord): boolean {
  return isFocusCreditEligible(record);
}

export function isValidCompletedFocusRecord(record: FocusTrackingRecord): boolean {
  return isCountedFocusRecord(record);
}

/** Whether a completed Short Focus session met its own planned duration. */
export function isShortFocusGoalSuccessful(record: FocusTrackingRecord): boolean {
  if (record.status !== "completed") return false;
  if (!isFocusSessionType(record.sessionType)) return false;
  if (!isShortFocusSessionType(record.sessionType)) return false;
  const activeSeconds = computeActiveFocusSeconds(record);
  const plannedSeconds = Math.max(0, Math.floor((record.plannedMinutes ?? 0) * 60));
  if (plannedSeconds > 0) return activeSeconds >= plannedSeconds;
  return activeSeconds > 0;
}

export function isShortFocusGoalSuccess(record: FocusTrackingRecord): boolean {
  return isShortFocusGoalSuccessful(record);
}
export function isShortFocusSuccess(record: FocusTrackingRecord): boolean {
  return isShortFocusGoalSuccessful(record);
}
export function hasCompletedShortFocusGoal(record: FocusTrackingRecord): boolean {
  return isShortFocusGoalSuccessful(record);
}
export function didCompleteShortFocusGoal(record: FocusTrackingRecord): boolean {
  return isShortFocusGoalSuccessful(record);
}

/** Whether a completed session met its goal. Short Focus uses server active time. */
export function isFocusSessionGoalSuccessful(record: FocusTrackingRecord): boolean {
  if (record.status !== "completed") return false;
  if (!isFocusSessionType(record.sessionType)) return false;
  if (isShortFocusSessionType(record.sessionType)) {
    return isShortFocusGoalSuccessful(record);
  }
  return Boolean(record.isValid);
}
export function isFocusSessionGoalSuccess(record: FocusTrackingRecord): boolean {
  return isFocusSessionGoalSuccessful(record);
}
export function isSessionGoalSuccessful(record: FocusTrackingRecord): boolean {
  return isFocusSessionGoalSuccessful(record);
}
export function isSessionGoalSuccess(record: FocusTrackingRecord): boolean {
  return isFocusSessionGoalSuccessful(record);
}
export function isFocusSessionSuccessful(record: FocusTrackingRecord): boolean {
  return isFocusSessionGoalSuccessful(record);
}
export function isSuccessfulFocusSession(record: FocusTrackingRecord): boolean {
  return isFocusSessionGoalSuccessful(record);
}

/** Tracked seconds remain independent from goal success and credit. */
export function getTrackedFocusSeconds(record: FocusTrackingRecord): number {
  if (record.status === "cancelled") return 0;
  return computeActiveFocusSeconds(record);
}
export const getTrackedSeconds = getTrackedFocusSeconds;

// Additional goal-success aliases for compatibility with tests and callers.
export function isShortFocusGoalMet(record: FocusTrackingRecord): boolean {
  return isShortFocusGoalSuccessful(record);
}
export function isShortFocusCompletedSuccessfully(record: FocusTrackingRecord): boolean {
  return isShortFocusGoalSuccessful(record);
}
export function hasShortFocusGoalSuccess(record: FocusTrackingRecord): boolean {
  return isShortFocusGoalSuccessful(record);
}
export function didShortFocusSucceed(record: FocusTrackingRecord): boolean {
  return isShortFocusGoalSuccessful(record);
}
export function isMicroFocusSuccess(record: FocusTrackingRecord): boolean {
  return record.sessionType === "micro_focus_1m" && isShortFocusGoalSuccessful(record);
}
export function isQuickFocusSuccess(record: FocusTrackingRecord): boolean {
  return record.sessionType === "quick_focus_2m" && isShortFocusGoalSuccessful(record);
}
export function isMomentumFocusSuccess(record: FocusTrackingRecord): boolean {
  return record.sessionType === "momentum_focus_5m" && isShortFocusGoalSuccessful(record);
}
export function isFocusGoalMet(record: FocusTrackingRecord): boolean {
  return isFocusSessionGoalSuccessful(record);
}
export function hasFocusGoalSuccess(record: FocusTrackingRecord): boolean {
  return isFocusSessionGoalSuccessful(record);
}
export function isFocusSessionGoalMet(record: FocusTrackingRecord): boolean {
  return isFocusSessionGoalSuccessful(record);
}

/** Sum completed valid sessions + currently active session time without overlap. */
export function summarizeFocusSessions(
  records: readonly FocusTrackingRecord[],
  nowMs: number = Date.now(),
): FocusDailySummary {
  let completedSeconds = 0;
  let activeSeconds = 0;
  let sessions = 0;
  let validSessions = 0;

  for (const record of records) {
    if (!isFocusSessionType(record.sessionType)) continue;
    if (record.status === "cancelled") continue;

    if (record.status === "completed") {
      sessions += 1;
      if (!isCountedFocusRecord(record)) continue;
      validSessions += 1;
      completedSeconds += computeActiveFocusSeconds(record, nowMs);
      continue;
    }

    if (record.status === "running" || record.status === "paused") {
      activeSeconds += computeActiveFocusSeconds(record, nowMs);
    }
  }

  const seconds = completedSeconds + activeSeconds;
  return {
    seconds,
    minutes: Math.floor(seconds / 60),
    completedSeconds,
    activeSeconds,
    sessions,
    validSessions,
  };
}

export function localDateKeyInTimezone(
  timezone: string,
  atMs: number = Date.now(),
): string {
  const date = new Date(atMs);
  if (Number.isNaN(date.getTime())) return new Date().toISOString().slice(0, 10);
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
    const get = (type: string) =>
      parts.find((part) => part.type === type)?.value ?? "";
    const key = `${get("year")}-${get("month")}-${get("day")}`;
    return /^\d{4}-\d{2}-\d{2}$/.test(key)
      ? key
      : new Date().toISOString().slice(0, 10);
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

/** Filter records into one local calendar day (by server start timestamp), then summarize. */
export function aggregateFocusSessionsForLocalDay(
  records: readonly FocusTrackingRecord[],
  options: { dayKey: string; timezone: string; nowMs?: number },
): FocusDailySummary {
  const nowMs = options.nowMs ?? Date.now();
  const todays = records.filter((record) => {
    const startedMs = timestampMs(record.startedAt);
    if (startedMs === null) return false;
    return localDateKeyInTimezone(options.timezone, startedMs) === options.dayKey;
  });
  return summarizeFocusSessions(todays, nowMs);
}

/** Human-readable duration from stored seconds: `45s`, `2m`, `1m 30s`, `1h 05m`. */
/** Keep only focus history inside the requested number of days. */
export function filterFocusHistoryByDays<T extends { startedAt: string }>(
  history: readonly T[],
  days: number = 7,
  nowMs: number = Date.now(),
): T[] {
  const safeDays = Number.isFinite(days) ? Math.max(1, Math.trunc(days)) : 7;
  const cutoffMs = nowMs - safeDays * 24 * 60 * 60 * 1000;
  return history.filter((entry) => {
    const startedMs = new Date(entry.startedAt).getTime();
    return Number.isFinite(startedMs) && startedMs >= cutoffMs;
  });
}

export const getRecoveryHistory = filterFocusHistoryByDays;
export const getRecentRecoveryHistory = filterFocusHistoryByDays;
export const filterRecoveryWindow = filterFocusHistoryByDays;
export const filterRecoveryHistoryWindow = filterFocusHistoryByDays;
export const selectRecoveryHistory = filterFocusHistoryByDays;
export const selectRecentRecoveryHistory = filterFocusHistoryByDays;

export function formatFocusDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  if (safe === 0) return "0m";
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  if (hours > 0) {
    return minutes > 0 ? `${hours}h ${String(minutes).padStart(2, "0")}m` : `${hours}h`;
  }
  if (minutes > 0) {
    return seconds > 0 ? `${minutes}m ${String(seconds).padStart(2, "0")}s` : `${minutes}m`;
  }
  return `${seconds}s`;
}
