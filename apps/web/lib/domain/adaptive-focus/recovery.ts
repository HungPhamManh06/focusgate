import type { EnergyLevel, ActiveSessionState } from "./types";

export type RecoveryMechanism =
  | "micro_focus"
  | "quick_focus"
  | "momentum"
  | "random_restart"
  | "none";

export interface RecoveryInput {
  energy: EnergyLevel;
  activeSession: ActiveSessionState;
  /** Number of recently stopped-early sessions (invalid/cancelled) in the last 7 days. */
  recentEarlyStops: number;
  /** Number of sessions with pauses in the last 7 days. */
  recentPausedSessions: number;
  /** Hours since the last valid completed session. null if none. */
  hoursSinceLastValidSession: number | null;
  /** Whether a very small first action is available (e.g. a short task). */
  hasSmallTask: boolean;
  /** Whether a recent Micro Focus session completed successfully. */
  recentMicroFocusSuccess: boolean;
  /** Number of consecutively dismissed recommendations. */
  dismissedRecommendations: number;
}

export interface RecoveryOutput {
  mechanism: RecoveryMechanism;
  reasonCodes: string[];
  confidence: "low" | "medium" | "high";
  summary: string;
}

const RECOVERY_REASON_TRANSLATIONS: Record<string, { vi: string; en: string }> = {
  RECOVERY_LOW_ENERGY: { vi: "Năng lượng thấp: bắt đầu nhỏ.", en: "Low energy: start small." },
  RECOVERY_RECENT_EARLY_STOPS: { vi: "Gần đây có phiên dừng sớm.", en: "Recent sessions ended early." },
  RECOVERY_LONG_GAP: { vi: "Đã lâu chưa có phiên hợp lệ.", en: "Long gap since last valid session." },
  RECOVERY_PAUSED_OFTEN: { vi: "Gần đây hay bị tạm dừng.", en: "Sessions were paused often recently." },
  RECOVERY_MICRO_SUCCESS: { vi: "Micro Focus vừa thành công, có thể tăng dần.", en: "Micro Focus succeeded; you can build up." },
  RECOVERY_RESET_NEEDED: { vi: "Có thể cần một cú reset nhẹ.", en: "A gentle reset may help." },
};

export function translateRecoveryReason(code: string, locale: "vi" | "en"): string {
  const entry = RECOVERY_REASON_TRANSLATIONS[code];
  if (!entry) return code;
  return locale === "vi" ? entry.vi : entry.en;
}

/**
 * Deterministic, conservative recovery strategy selector.
 * Never recommends starting a session when one is active or status unknown.
 * Requires at least two weak signals before suggesting intervention.
 */
export * from "../recovery-dismissal";

export function recommendRecoveryStrategy(input: RecoveryInput): RecoveryOutput {
  const reasonCodes: string[] = [];

  if (input.activeSession === "running" || input.activeSession === "paused" || input.activeSession === "unknown") {
    return {
      mechanism: "none",
      reasonCodes: ["ACTIVE_SESSION_PRESENT"],
      confidence: "low",
      summary: "Finish or resume the current session first.",
    };
  }

  let weakSignals = 0;

  if (input.energy === "low") {
    weakSignals += 1;
    reasonCodes.push("RECOVERY_LOW_ENERGY");
  }
  if (input.recentEarlyStops >= 2) {
    weakSignals += 1;
    reasonCodes.push("RECOVERY_RECENT_EARLY_STOPS");
  }
  if (input.hoursSinceLastValidSession !== null && input.hoursSinceLastValidSession >= 48) {
    weakSignals += 1;
    reasonCodes.push("RECOVERY_LONG_GAP");
  }
  if (input.recentPausedSessions >= 2) {
    weakSignals += 1;
    reasonCodes.push("RECOVERY_PAUSED_OFTEN");
  }
  if (input.dismissedRecommendations >= 3) {
    weakSignals += 1;
    reasonCodes.push("RECOVERY_RESET_NEEDED");
  }

  // No intervention when signals are weak.
  if (weakSignals < 2) {
    return {
      mechanism: "none",
      reasonCodes: [],
      confidence: "low",
      summary: "No recovery action needed right now.",
    };
  }

  // Choose mechanism.
  let mechanism: RecoveryMechanism = "micro_focus";
  if (input.recentMicroFocusSuccess) {
    mechanism = "momentum";
    reasonCodes.push("RECOVERY_MICRO_SUCCESS");
  } else if (input.energy === "low" || input.recentEarlyStops >= 2) {
    mechanism = "micro_focus";
  } else if (input.dismissedRecommendations >= 3) {
    mechanism = "random_restart";
  } else if (input.hasSmallTask) {
    mechanism = "quick_focus";
  }

  const confidence: "low" | "medium" | "high" =
    weakSignals >= 4 ? "high" : weakSignals >= 3 ? "medium" : "low";

  const summary =
    mechanism === "micro_focus"
      ? "Try a one-minute Micro Focus to restart with less pressure."
      : mechanism === "quick_focus"
        ? "Try a short Quick Focus to activate."
        : mechanism === "momentum"
          ? "Build up gradually with the Momentum Ladder."
          : "A gentle reset may help.";

  return {
    mechanism,
    reasonCodes: Array.from(new Set(reasonCodes)),
    confidence,
    summary,
  };
}