export const MOOD_RECOVERY_NUDGE_STORAGE_KEY =
  "focusgate:mood-recovery-nudge:v1";

export interface MoodRecoveryNudgeConfig {
  cooldownMs: number;
  maxPerSession: number;
  maxTrackedSessions: number;
}

export const MOOD_RECOVERY_NUDGE_CONFIG: Readonly<MoodRecoveryNudgeConfig> = {
  cooldownMs: 10 * 60 * 1000,
  maxPerSession: 1,
  maxTrackedSessions: 30,
};

export interface MoodRecoveryNudgeState {
  version: 1;
  disabled: boolean;
  lastShownAtMs: number | null;
  shownBySession: Record<string, number>;
  dismissedBySession: Record<string, true>;
}

export function createDefaultMoodRecoveryNudgeState(): MoodRecoveryNudgeState {
  return {
    version: 1,
    disabled: false,
    lastShownAtMs: null,
    shownBySession: {},
    dismissedBySession: {},
  };
}

function pruneRecord<T>(record: Record<string, T>): Record<string, T> {
  const entries = Object.entries(record);
  if (entries.length <= MOOD_RECOVERY_NUDGE_CONFIG.maxTrackedSessions) return record;
  const recent = entries.slice(-MOOD_RECOVERY_NUDGE_CONFIG.maxTrackedSessions);
  return Object.fromEntries(recent);
}

export function parseMoodRecoveryNudgeState(
  raw: string | null,
): MoodRecoveryNudgeState {
  if (!raw) return createDefaultMoodRecoveryNudgeState();
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return createDefaultMoodRecoveryNudgeState();
    }
    const record = value as Record<string, unknown>;
    const shallow = createDefaultMoodRecoveryNudgeState();
    if (record.version !== 1) return shallow;
    const shown: Record<string, number> = {};
    if (record.shownBySession && typeof record.shownBySession === "object") {
      for (const [key, count] of Object.entries(
        record.shownBySession as Record<string, unknown>,
      )) {
        if (typeof count === "number" && Number.isFinite(count) && count > 0) {
          shown[key] = Math.trunc(count);
        }
      }
    }
    const dismissed: Record<string, true> = {};
    if (record.dismissedBySession && typeof record.dismissedBySession === "object") {
      for (const [key, flag] of Object.entries(
        record.dismissedBySession as Record<string, unknown>,
      )) {
        if (flag === true) dismissed[key] = true;
      }
    }
    return {
      version: 1,
      disabled: record.disabled === true,
      lastShownAtMs:
        typeof record.lastShownAtMs === "number" &&
        Number.isFinite(record.lastShownAtMs) &&
        record.lastShownAtMs > 0
          ? record.lastShownAtMs
          : null,
      shownBySession: pruneRecord(shown),
      dismissedBySession: pruneRecord(dismissed),
    };
  } catch {
    return createDefaultMoodRecoveryNudgeState();
  }
}

export function loadMoodRecoveryNudgeState(): MoodRecoveryNudgeState {
  if (typeof window === "undefined") return createDefaultMoodRecoveryNudgeState();
  try {
    return parseMoodRecoveryNudgeState(
      window.localStorage.getItem(MOOD_RECOVERY_NUDGE_STORAGE_KEY),
    );
  } catch {
    return createDefaultMoodRecoveryNudgeState();
  }
}

export function saveMoodRecoveryNudgeState(
  state: MoodRecoveryNudgeState,
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      MOOD_RECOVERY_NUDGE_STORAGE_KEY,
      JSON.stringify(state),
    );
  } catch {
    // Proactive nudges are optional; storage failures must not break focus.
  }
}

/**
 * Only show an inline suggestion while the session is paused, at most
 * `maxPerSession` times per focus session, once per cooldown window, and never
 * after the user dismisses it or turns suggestions off.
 */
export function shouldShowMoodRecoveryNudge(
  state: MoodRecoveryNudgeState,
  input: {
    sessionId: string;
    paused: boolean;
    nowMs: number;
    config?: Readonly<MoodRecoveryNudgeConfig>;
  },
): boolean {
  const config = input.config ?? MOOD_RECOVERY_NUDGE_CONFIG;
  if (!input.paused || !input.sessionId) return false;
  if (state.disabled) return false;
  if (state.dismissedBySession[input.sessionId]) return false;
  if ((state.shownBySession[input.sessionId] ?? 0) >= config.maxPerSession) {
    return false;
  }
  if (
    state.lastShownAtMs !== null &&
    input.nowMs - state.lastShownAtMs < config.cooldownMs
  ) {
    return false;
  }
  return true;
}

export function recordMoodRecoveryNudgeShown(
  state: MoodRecoveryNudgeState,
  sessionId: string,
  nowMs: number,
): MoodRecoveryNudgeState {
  if (!sessionId) return state;
  return {
    ...state,
    lastShownAtMs: nowMs,
    shownBySession: pruneRecord({
      ...state.shownBySession,
      [sessionId]: (state.shownBySession[sessionId] ?? 0) + 1,
    }),
  };
}

export function dismissMoodRecoveryNudge(
  state: MoodRecoveryNudgeState,
  sessionId: string,
): MoodRecoveryNudgeState {
  if (!sessionId) return state;
  return {
    ...state,
    dismissedBySession: pruneRecord({
      ...state.dismissedBySession,
      [sessionId]: true,
    }),
  };
}

export function setMoodRecoveryNudgesDisabled(
  state: MoodRecoveryNudgeState,
  disabled: boolean,
): MoodRecoveryNudgeState {
  return { ...state, disabled };
}
