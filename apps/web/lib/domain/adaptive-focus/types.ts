export type EnergyLevel = "high" | "medium" | "low" | "unknown";

export type ConfidenceLevel = "low" | "medium" | "high";

export type ActiveSessionState = "none" | "running" | "paused" | "unknown";

export interface FocusHistorySession {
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
  completionRate: number | null;
  pauseRate: number | null;
  interruptionRate: number | null;
}

export interface AdaptiveFocusRecommendation {
  taskId: string | null;
  durationMinutes: number;
  reasonCodes: string[];
  confidence: ConfidenceLevel;
  usesPersonalHistory: boolean;
}