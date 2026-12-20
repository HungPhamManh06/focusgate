import type { FocusHistorySession, FocusBaseline } from "./types";

/**
 * Minimum number of *valid completed* sessions before the baseline is
 * considered sufficient for personalization. Kept at 5 per Phase 3.1.
 */
const MIN_HISTORY_SAMPLES = 5;

/**
 * Compute a deterministic focus baseline from authenticated history.
 *
 * Eligibility for the completed-duration baseline:
 *   - status === "completed"
 *   - isValid === true
 * Running, paused, cancelled and invalid sessions are excluded from the
 * duration baseline. They remain available to callers that need them but are
 * not counted here.
 *
 * Duration preference:
 *   - Prefer server-validated `activeSeconds` (active focus only, paused time
 *     excluded). Converted to minutes.
 *   - Legacy fallback: when `activeSeconds` is 0/missing, fall back to
 *     `actualMinutes`. This only happens for legacy rows; it is documented and
 *     covered by tests. Paused time is never treated as active time.
 */
export function computeFocusBaseline(
  sessions: readonly FocusHistorySession[],
): FocusBaseline {
  const completed = sessions.filter((session) => session.status === "completed");
  const cancelled = sessions.filter((session) => session.status === "cancelled");
  const valid = completed.filter((session) => session.isValid);
  const sampleSize = valid.length;
  const decided = completed.length + cancelled.length;

  if (sampleSize === 0) {
    return {
      sampleSize: 0,
      sufficient: false,
      medianActiveMinutes: null,
      validSessionRate: completed.length > 0 ? 0 : null,
      sessionCompletionRate: decided > 0 ? completed.length / decided : null,
      cancellationRate: decided > 0 ? cancelled.length / decided : null,
      completionRate: completed.length > 0 ? 0 : null,
      pauseRate: null,
      interruptionRate: null,
      avgInterruptionsPerSession: null,
    };
  }

  const activeMinutes = valid
    .map((session) =>
      session.activeSeconds > 0
        ? session.activeSeconds / 60
        : session.actualMinutes,
    )
    .sort((a, b) => a - b);
  const medianActiveMinutes = median(activeMinutes);

  // validSessionRate: valid completed / completed (a valid-session ratio).
  const validSessionRate =
    completed.length > 0 ? valid.length / completed.length : null;

  const sessionCompletionRate =
    decided > 0 ? completed.length / decided : null;
  const cancellationRate =
    decided > 0 ? cancelled.length / decided : null;

  const pausedSessions = valid.filter(
    (session) => (session.pausedSeconds ?? 0) > 0,
  ).length;
  const pauseRate = sampleSize > 0 ? pausedSessions / sampleSize : null;

  const sessionsWithInterruptions = valid.filter(
    (session) => Math.max(0, session.interruptionCount) > 0,
  ).length;
  const interruptionRate =
    sampleSize > 0 ? sessionsWithInterruptions / sampleSize : null;

  const totalInterruptions = valid.reduce(
    (sum, session) => sum + Math.max(0, session.interruptionCount),
    0,
  );
  const avgInterruptionsPerSession =
    sampleSize > 0 ? totalInterruptions / sampleSize : null;

  return {
    sampleSize,
    sufficient: sampleSize >= MIN_HISTORY_SAMPLES,
    medianActiveMinutes,
    validSessionRate,
    sessionCompletionRate,
    cancellationRate,
    completionRate: validSessionRate,
    pauseRate,
    interruptionRate,
    avgInterruptionsPerSession,
  };
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
  }
  return sorted[middle] ?? 0;
}

export const MIN_ADAPTIVE_HISTORY_SAMPLES = MIN_HISTORY_SAMPLES;