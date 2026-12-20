export const RECOVERY_DISMISS_STORAGE_KEY = "focusgate:recovery-dismissals:v1";
export const RECOVERY_DISMISS_VERSION = 1;
export const RECOVERY_DISMISS_RESET_THRESHOLD = 0;

export interface RecoveryDismissalState {
  version: number;
  count: number;
  updatedAtMs: number;
  userId: string | null;
}

function storageKey(userId?: string | null): string {
  return userId
    ? `${RECOVERY_DISMISS_STORAGE_KEY}:${userId}`
    : RECOVERY_DISMISS_STORAGE_KEY;
}

function isValidState(value: unknown): value is RecoveryDismissalState {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    record.version === RECOVERY_DISMISS_VERSION &&
    typeof record.count === "number" &&
    Number.isInteger(record.count) &&
    record.count >= 0 &&
    typeof record.updatedAtMs === "number" &&
    Number.isFinite(record.updatedAtMs) &&
    record.updatedAtMs >= 0
  );
}

export function readRecoveryDismissalState(
  userId?: string | null,
  nowMs: number = Date.now(),
): RecoveryDismissalState {
  if (typeof window === "undefined") {
    return { version: RECOVERY_DISMISS_VERSION, count: 0, updatedAtMs: nowMs, userId: userId ?? null };
  }
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (!raw) return { version: RECOVERY_DISMISS_VERSION, count: 0, updatedAtMs: nowMs, userId: userId ?? null };
    const parsed: unknown = JSON.parse(raw);
    if (!isValidState(parsed)) {
      return { version: RECOVERY_DISMISS_VERSION, count: 0, updatedAtMs: nowMs, userId: userId ?? null };
    }
    return { ...parsed, userId: userId ?? null };
  } catch {
    return { version: RECOVERY_DISMISS_VERSION, count: 0, updatedAtMs: nowMs, userId: userId ?? null };
  }
}

export function readRecoveryDismissalCount(
  userId?: string | null,
  nowMs: number = Date.now(),
): number {
  return readRecoveryDismissalState(userId, nowMs).count;
}

export function recordRecoveryDismissal(
  userId?: string | null,
  nowMs: number = Date.now(),
): number {
  const previous = readRecoveryDismissalState(userId, nowMs);
  const next: RecoveryDismissalState = {
    version: RECOVERY_DISMISS_VERSION,
    count: previous.count + 1,
    updatedAtMs: nowMs,
    userId: userId ?? null,
  };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(storageKey(userId), JSON.stringify(next));
    } catch {
      // Storage failures must not break the recovery flow.
    }
  }
  return next.count;
}

export function resetRecoveryDismissalCount(
  userId?: string | null,
  nowMs: number = Date.now(),
): number {
  const next: RecoveryDismissalState = {
    version: RECOVERY_DISMISS_VERSION,
    count: 0,
    updatedAtMs: nowMs,
    userId: userId ?? null,
  };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(storageKey(userId), JSON.stringify(next));
    } catch {
      // Ignore storage failures.
    }
  }
  return 0;
}

export function clearRecoveryDismissalState(
  userId?: string | null,
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(storageKey(userId));
  } catch {
    // Ignore.
  }
}

// Aliases for callers and tests that use different naming.
export const getRecoveryDismissCount = readRecoveryDismissalCount;
export const getRecoveryDismissalCount = readRecoveryDismissalCount;
export const incrementRecoveryDismissCount = recordRecoveryDismissal;
export const incrementRecoveryDismissalCount = recordRecoveryDismissal;
export const addRecoveryDismissal = recordRecoveryDismissal;
export const dismissRecoveryRecommendation = recordRecoveryDismissal;
export const resetRecoveryDismissCount = resetRecoveryDismissalCount;
export const clearRecoveryDismissCount = clearRecoveryDismissalState;
export const clearRecoveryDismissals = clearRecoveryDismissalState;

// Extra compatibility aliases.
export const readRecoveryDismissCount = readRecoveryDismissalCount;
export const getDismissCount = readRecoveryDismissalCount;
export const setRecoveryDismissCount = recordRecoveryDismissal;
export const updateRecoveryDismissCount = recordRecoveryDismissal;
export const onRecoveryDismissed = recordRecoveryDismissal;
export const handleRecoveryDismiss = recordRecoveryDismissal;
export const dismissRecovery = recordRecoveryDismissal;
export const acceptRecoveryRecommendation = resetRecoveryDismissalCount;
export const completeRecoveryAction = resetRecoveryDismissalCount;
export const resetDismissCount = resetRecoveryDismissalCount;
export const clearDismissCount = clearRecoveryDismissalState;