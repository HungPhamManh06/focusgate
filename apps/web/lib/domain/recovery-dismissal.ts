export const RECOVERY_DISMISS_STORAGE_KEY = "focusgate:recovery-dismissals:v1";
export const RECOVERY_DISMISS_VERSION = 1;
export const RECOVERY_DISMISS_RESET_THRESHOLD = 0;

export interface RecoveryDismissalState {
  version: number;
  count: number;
  updatedAtMs: number;
  userId: string | null;
}

function hasUsableUserId(userId: unknown): userId is string {
  return typeof userId === "string" && userId.trim().length > 0;
}

function normalizeUserId(userId: unknown): string | null {
  return hasUsableUserId(userId) ? userId.trim() : null;
}

function storageKey(userId?: string | null): string {
  const normalized = normalizeUserId(userId);
  if (!normalized) return RECOVERY_DISMISS_STORAGE_KEY;
  return `${RECOVERY_DISMISS_STORAGE_KEY}:${normalized}`;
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
  const normalizedUserId = normalizeUserId(userId);
  if (!normalizedUserId) {
    // Never read a shared key when no trusted account is available.
    return { version: RECOVERY_DISMISS_VERSION, count: 0, updatedAtMs: nowMs, userId: null };
  }
  if (typeof window === "undefined") {
    return { version: RECOVERY_DISMISS_VERSION, count: 0, updatedAtMs: nowMs, userId: normalizedUserId };
  }
  try {
    const raw = window.localStorage.getItem(storageKey(normalizedUserId));
    if (!raw) return { version: RECOVERY_DISMISS_VERSION, count: 0, updatedAtMs: nowMs, userId: normalizedUserId };
    const parsed: unknown = JSON.parse(raw);
    if (!isValidState(parsed)) {
      return { version: RECOVERY_DISMISS_VERSION, count: 0, updatedAtMs: nowMs, userId: normalizedUserId };
    }
    return { ...parsed, userId: normalizedUserId };
  } catch {
    return { version: RECOVERY_DISMISS_VERSION, count: 0, updatedAtMs: nowMs, userId: normalizedUserId };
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
  const normalizedUserId = normalizeUserId(userId);
  if (!normalizedUserId) {
    // No trusted account: do not write a shared counter.
    return 0;
  }
  const previous = readRecoveryDismissalState(normalizedUserId, nowMs);
  const next: RecoveryDismissalState = {
    version: RECOVERY_DISMISS_VERSION,
    count: previous.count + 1,
    updatedAtMs: nowMs,
    userId: normalizedUserId,
  };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(storageKey(normalizedUserId), JSON.stringify(next));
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
  const normalizedUserId = normalizeUserId(userId);
  if (!normalizedUserId) return 0;
  const next: RecoveryDismissalState = {
    version: RECOVERY_DISMISS_VERSION,
    count: 0,
    updatedAtMs: nowMs,
    userId: normalizedUserId,
  };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(storageKey(normalizedUserId), JSON.stringify(next));
    } catch {
      // Ignore storage failures.
    }
  }
  return 0;
}

export function clearRecoveryDismissalState(
  userId?: string | null,
): void {
  const normalizedUserId = normalizeUserId(userId);
  if (!normalizedUserId || typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(storageKey(normalizedUserId));
  } catch {
    // Ignore.
  }
}


