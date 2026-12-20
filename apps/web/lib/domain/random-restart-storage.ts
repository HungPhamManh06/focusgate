import {
  parseRandomRestartSession,
  RANDOM_RESTART_STORAGE_KEY,
  type RandomRestartSession,
} from "./random-restart-engine.ts";

export type ReadRandomRestartSessionResult =
  | { status: "ok"; session: RandomRestartSession }
  | { status: "empty" }
  | { status: "corrupt" }
  | { status: "unavailable" };

function browserStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readRandomRestartSession(
  dateKey: string,
): ReadRandomRestartSessionResult {
  const storage = browserStorage();
  if (!storage) return { status: "unavailable" };
  let raw: string | null;
  try {
    raw = storage.getItem(RANDOM_RESTART_STORAGE_KEY);
  } catch {
    return { status: "unavailable" };
  }
  if (!raw) return { status: "empty" };
  const session = parseRandomRestartSession(raw, dateKey);
  if (!session) return { status: "corrupt" };
  return { status: "ok", session };
}

export function writeRandomRestartSession(
  session: RandomRestartSession,
): boolean {
  const storage = browserStorage();
  if (!storage) return false;
  try {
    storage.setItem(RANDOM_RESTART_STORAGE_KEY, JSON.stringify(session));
    return true;
  } catch {
    return false;
  }
}

export function clearRandomRestartSession(): void {
  const storage = browserStorage();
  if (!storage) return;
  try {
    storage.removeItem(RANDOM_RESTART_STORAGE_KEY);
  } catch {
    // Ignore storage errors; the in-memory session still works.
  }
}
