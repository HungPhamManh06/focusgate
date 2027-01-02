import {
  isFocusSessionType,
  type FocusSessionType,
} from "./focus-tracking.ts";

/**
 * Momentum System (Phase 2) pure rules.
 *
 * The database keeps four session types. Every Momentum rung (5/10/15/25 min)
 * reuses `momentum_focus_5m` with its planned duration, so short recovery
 * sessions stay out of legacy Focus credit/XP while still counting toward the
 * unified daily focus total through `active_seconds`.
 */

export const MOMENTUM_LADDER_MINUTES = [1, 5, 10, 15, 25] as const;
export type MomentumLadderMinutes = (typeof MOMENTUM_LADDER_MINUTES)[number];

export const SHORT_FOCUS_PLANNED_MINUTES = [1, 2, 5, 10, 15, 25] as const;

export type ShortFocusSessionType =
  | "quick_focus_2m"
  | "micro_focus_1m"
  | "momentum_focus_5m";

export const SHORT_FOCUS_SESSION_TYPE_VALUES: readonly ShortFocusSessionType[] = [
  "quick_focus_2m",
  "micro_focus_1m",
  "momentum_focus_5m",
];

export const MICRO_FOCUS_MINUTES = 1;
export const QUICK_FOCUS_MINUTES = 2;

export function isMomentumLadderMinutes(value: unknown): value is MomentumLadderMinutes {
  return (
    typeof value === "number" &&
    (MOMENTUM_LADDER_MINUTES as readonly number[]).includes(value)
  );
}

export function isShortFocusSessionTypeValue(
  value: unknown,
): value is ShortFocusSessionType {
  return (
    typeof value === "string" &&
    (SHORT_FOCUS_SESSION_TYPE_VALUES as readonly string[]).includes(value)
  );
}

export function defaultPlannedMinutesForSessionType(
  sessionType: FocusSessionType,
): number {
  switch (sessionType) {
    case "micro_focus_1m":
      return 1;
    case "quick_focus_2m":
      return 2;
    case "momentum_focus_5m":
      return 5;
    default:
      return 25;
  }
}

/** Maps a short planned duration to the canonical session type. */
export function sessionTypeForShortMinutes(
  minutes: number,
): ShortFocusSessionType | null {
  if (minutes === 1) return "micro_focus_1m";
  if (minutes === 2) return "quick_focus_2m";
  if (minutes === 5 || minutes === 10 || minutes === 15 || minutes === 25) {
    return "momentum_focus_5m";
  }
  return null;
}

/** Server-action / database-friendly validation for short sessions. */
export function validateShortFocusPlannedMinutes(
  sessionType: ShortFocusSessionType,
  plannedMinutes: number,
): string | null {
  if (!Number.isFinite(plannedMinutes) || !Number.isInteger(plannedMinutes)) {
    return "Planned duration must be a whole number of minutes.";
  }
  if (sessionType === "micro_focus_1m") {
    return plannedMinutes === 1
      ? null
      : "Micro Focus sessions must be planned for 1 minute.";
  }
  if (sessionType === "quick_focus_2m") {
    return plannedMinutes === 2
      ? null
      : "The 2-minute timer must be planned for 2 minutes.";
  }
  return plannedMinutes === 5 ||
    plannedMinutes === 10 ||
    plannedMinutes === 15 ||
    plannedMinutes === 25
    ? null
    : "Momentum sessions must use a 5, 10, 15 or 25-minute block.";
}

export function validateAnyShortFocusPlannedMinutes(
  sessionType: FocusSessionType,
  plannedMinutes: number,
): string | null {
  if (!isShortFocusSessionTypeValue(sessionType)) return null;
  return validateShortFocusPlannedMinutes(sessionType, plannedMinutes);
}

export interface NormalizedAgentFocusStart {
  sessionType: FocusSessionType;
  plannedMinutes: number;
}

export type NormalizeAgentFocusStartResult =
  | { ok: true; value: NormalizedAgentFocusStart }
  | { ok: false; error: string };

/**
 * Single validation used by the agent focus-session API (and its tests).
 * - standard_focus keeps the existing 5..180 minute rule;
 * - micro_focus_1m requires 1 minute;
 * - quick_focus_2m requires 2 minutes;
 * - momentum_focus_5m requires a 5, 10, 15 or 25-minute block.
 * Missing plannedMinutes defaults per session type (25 for standard).
 */
export function normalizeAgentFocusStart(input: {
  taskId?: string | null;
  sessionType?: unknown;
  plannedMinutes?: unknown;
}): NormalizeAgentFocusStartResult {
  const sessionType =
    input.sessionType === undefined || input.sessionType === null
      ? "standard_focus"
      : input.sessionType;

  if (!isFocusSessionType(sessionType)) {
    return { ok: false, error: "Unknown focus session type." };
  }

  const rawPlanned = input.plannedMinutes;
  if (rawPlanned !== undefined && rawPlanned !== null) {
    if (
      typeof rawPlanned !== "number" ||
      !Number.isInteger(rawPlanned)
    ) {
      return { ok: false, error: "Planned duration must be a whole number of minutes." };
    }
  }

  const plannedMinutes =
    rawPlanned === undefined || rawPlanned === null
      ? defaultPlannedMinutesForSessionType(sessionType)
      : (rawPlanned as number);

  if (sessionType === "standard_focus") {
    if (plannedMinutes < (input.taskId ? 1 : 5) || plannedMinutes > 180) {
      return {
        ok: false,
        error: `Standard focus sessions need between ${input.taskId ? 1 : 5} and 180 minutes.`,
      };
    }
    return { ok: true, value: { sessionType, plannedMinutes } };
  }

  const shortError = validateShortFocusPlannedMinutes(sessionType, plannedMinutes);
  if (shortError) return { ok: false, error: shortError };
  return { ok: true, value: { sessionType, plannedMinutes } };
}

/** Next optional rung after `currentMinutes`, or null at the top of the ladder. */
export function nextMomentumStageMinutes(currentMinutes: number): MomentumLadderMinutes | null {
  for (const stage of MOMENTUM_LADDER_MINUTES) {
    if (stage > currentMinutes) return stage;
  }
  return null;
}

/** A regular Pomodoro or a two-minute reset is not part of the recovery ladder. */
export function nextRecoveryStage(session: { sessionType?: string; plannedMinutes: number }) {
  if (session.sessionType !== "micro_focus_1m" && session.sessionType !== "momentum_focus_5m") return null;
  return nextMomentumStageMinutes(session.plannedMinutes);
}

export function momentumLadderIndex(minutes: number): number {
  return (MOMENTUM_LADDER_MINUTES as readonly number[]).indexOf(minutes);
}

/** Countdown display `mm:ss`; minutes only go up to 25 here. */
export function formatCountdownClock(remainingSeconds: number): string {
  const safe = Math.max(0, Math.ceil(Number.isFinite(remainingSeconds) ? remainingSeconds : 0));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export interface ActiveFocusSessionSnapshot {
  id: string;
  sessionType?: string | null;
  plannedMinutes?: number | null;
  status?: string | null;
  startedAt?: string | null;
  pausedAt?: string | null;
  pausedSeconds?: number | null;
  taskId?: string | null;
  taskTitle?: string | null;
}

export interface RestoredShortFocusSession {
  sessionId: string;
  sessionType: ShortFocusSessionType;
  plannedMinutes: number;
  startedAt: string;
  status: "running" | "paused";
  pausedAt: string | null;
  pausedSeconds: number;
  taskId: string | null;
  taskTitle: string | null;
}

/**
 * Restores an active short session from the agent focus-session payload
 * (navigation / refresh). Standard Focus Mode sessions return null so the
 * Micro Focus timer never adopts them.
 */
export function restoreShortFocusFromActiveSession(
  session: ActiveFocusSessionSnapshot | null | undefined,
): RestoredShortFocusSession | null {
  if (!session) return null;
  if (!isShortFocusSessionTypeValue(session.sessionType)) return null;
  if (session.status !== "running" && session.status !== "paused") return null;
  if (!session.id || !session.startedAt) return null;
  const startedMs = new Date(session.startedAt).getTime();
  if (!Number.isFinite(startedMs)) return null;

  const rawPlanned = Number(session.plannedMinutes);
  const plannedMinutes =
    Number.isFinite(rawPlanned) && rawPlanned >= 1
      ? Math.round(rawPlanned)
      : defaultPlannedMinutesForSessionType(session.sessionType);

  return {
    sessionId: session.id,
    sessionType: session.sessionType,
    plannedMinutes,
    startedAt: session.startedAt,
    status: session.status,
    pausedAt:
      session.status === "paused" && typeof session.pausedAt === "string"
        ? session.pausedAt
        : null,
    pausedSeconds: Math.max(0, Math.floor(Number(session.pausedSeconds) || 0)),
    taskId: typeof session.taskId === "string" ? session.taskId : null,
    taskTitle:
      typeof session.taskTitle === "string" && session.taskTitle.trim().length > 0
        ? session.taskTitle
        : null,
  };
}
