import type { FocusHistorySession, FocusBaseline } from "./types";

const MIN_HISTORY_SAMPLES = 5;

export function computeFocusBaseline(
  sessions: readonly FocusHistorySession[],
): FocusBaseline {
  const completed = sessions.filter((session) => session.status === "completed");
  const valid = completed.filter((session) => session.isValid);
  const sampleSize = valid.length;

  if (sampleSize === 0) {
    return {
      sampleSize: 0,
      sufficient: false,
      medianActiveMinutes: null,
      completionRate: null,
      pauseRate: null,
      interruptionRate: null,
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

  const completionRate =
    completed.length > 0 ? valid.length / completed.length : null;
  const pausedSessions = valid.filter((session) => (session.pausedSeconds ?? 0) > 0).length;
  const pauseRate = sampleSize > 0 ? pausedSessions / sampleSize : null;
  const totalInterruptions = valid.reduce(
    (sum, session) => sum + Math.max(0, session.interruptionCount),
    0,
  );
  const interruptionRate =
    sampleSize > 0 ? totalInterruptions / sampleSize : null;

  return {
    sampleSize,
    sufficient: sampleSize >= MIN_HISTORY_SAMPLES,
    medianActiveMinutes,
    completionRate,
    pauseRate,
    interruptionRate,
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