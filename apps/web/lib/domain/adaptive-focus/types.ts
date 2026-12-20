export type EnergyLevel = "high" | "medium" | "low" | "unknown";

export type ConfidenceLevel = "low" | "medium" | "high";

export type ActiveSessionState = "none" | "running" | "paused" | "unknown";

export interface FocusHistorySession {
  sessionId?: string;
  status: "completed" | "running" | "paused" | "cancelled";
  sessionType: string;
  startedAt: string;
  plannedMinutes: number;
  actualMinutes: number;
  activeSeconds: number;
  pausedSeconds: number | null;
  interruptionCount: number;
  isValid: boolean;
}

export interface FocusBaseline {
  sampleSize: number;
  sufficient: boolean;
  medianActiveMinutes: number | null;
  /** valid completed sessions / completed sessions (a valid-session ratio). */
  validSessionRate: number | null;
  /** completed sessions / all non-running sessions (includes cancelled). */
  sessionCompletionRate: number | null;
  /** cancelled sessions / all non-running sessions. */
  cancellationRate: number | null;
  /** @deprecated alias of validSessionRate, kept for backwards compatibility. */
  completionRate: number | null;
  pauseRate: number | null;
  interruptionRate: number | null;
  avgInterruptionsPerSession: number | null;
}

export interface AdaptiveFocusRecommendation {
  taskId: string | null;
  durationMinutes: number;
  reasonCodes: string[];
  confidence: ConfidenceLevel;
  usesPersonalHistory: boolean;
}