import type { RestartContinuationTask } from "./random-restart-engine.ts";

export const MOOD_RECOVERY_OPEN_EVENT = "focusgate:mood-recovery-open";

export type MoodRecoverySource =
  | "dashboard"
  | "dashboard_card"
  | "task_detail"
  | "focus_mode"
  | "focus_pause_nudge";

export interface MoodRecoveryTaskCandidate {
  id: string;
  title: string;
  kind?: string;
  status?: RestartContinuationTask["status"];
  inTodayPlan?: boolean;
}

export interface MoodRecoveryOpenDetail {
  todayIso?: string;
  tasks?: MoodRecoveryTaskCandidate[];
  contextTaskId?: string | null;
  source?: MoodRecoverySource;
  /** Dashboard card CTA starts the spin immediately. */
  autoSpin?: boolean;
}

export function openMoodRecovery(detail: MoodRecoveryOpenDetail = {}): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(
      new CustomEvent<MoodRecoveryOpenDetail>(MOOD_RECOVERY_OPEN_EVENT, {
        detail,
      }),
    );
  } catch {
    // Ignore custom event failures in restricted environments.
  }
}

export function browserLocalDateKey(now = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
