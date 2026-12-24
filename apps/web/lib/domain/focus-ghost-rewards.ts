/**
 * Focus Ghost daily rewards — pure/localStorage logic (no React, no server imports).
 *
 * Once per local date key:
 * - First time progress reaches the Ghost target: +15 coins.
 * - First time progress reaches the Gold Ghost target the same day: +15 more coins
 *   (so +30 coins max per day).
 * - First time a new personal best is reached that day: records the stamp for the
 *   date (no coins).
 *
 * State persisted under `focusgate:focus-ghost:v1`:
 * - `lastRewardDate`: local date key the daily win counters below belong to.
 * - `ghostWins` / `goldWins`: per-day claim counters for `lastRewardDate`
 *   (0 or 1). They reset when a new date key is evaluated — never award twice
 *   for the same date key.
 * - `personalBestCelebratedDate`: last date key on which a new-PB stamp was
 *   recorded (once per date, no coins).
 *
 * Storage is read fresh on every call (no stale in-memory cache), which keeps
 * multiple tabs reasonably in sync. All localStorage access is guarded so SSR
 * and private-mode / blocked-storage browsers still get computed flags without
 * throwing; when persistence is unavailable, flags are recomputed from a fresh
 * default state on each call.
 */

import { isValidDateKey, type FocusGhostProgress } from "./focus-ghost.ts";

export const GHOST_REWARD_STORAGE_KEY = "focusgate:focus-ghost:v1";
export const GHOST_BEAT_REWARD_COINS = 15;
export const GOLD_GHOST_BEAT_REWARD_COINS = 15;
export const GHOST_DAILY_MAX_COINS =
  GHOST_BEAT_REWARD_COINS + GOLD_GHOST_BEAT_REWARD_COINS;

export interface GhostRewardState {
  /** Local date key (`YYYY-MM-DD`) that `ghostWins`/`goldWins` belong to. */
  lastRewardDate: string | null;
  /** Whether the Ghost reward has been claimed for `lastRewardDate` (0 or 1). */
  ghostWins: number;
  /** Whether the Gold Ghost reward has been claimed for `lastRewardDate` (0 or 1). */
  goldWins: number;
  /** Last local date key on which a new personal best was celebrated. */
  personalBestCelebratedDate: string | null;
}

/** Minimal synchronous storage contract; `window.localStorage` satisfies it. */
export interface GhostRewardStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export type GhostRewardProgress = Pick<
  FocusGhostProgress,
  "beatenGhost" | "beatenGold" | "isNewPersonalBest"
>;

export interface EvaluateGhostRewardsInput {
  /** Local date key (`YYYY-MM-DD`) for the current workspace day. */
  dateKey: string;
  progress: GhostRewardProgress;
  /**
   * Optional storage override (tests or custom persistence). Omit to use
   * `window.localStorage` when running in a browser; pass `null` to disable
   * persistence explicitly.
   */
  storage?: GhostRewardStorage | null;
}

export interface GhostRewardEvaluation {
  /** Post-evaluation state (also persisted when storage is available). */
  state: GhostRewardState;
  /** Coins the caller should grant to the game-loop wallet (0, 15, or 30). */
  coinsAwarded: number;
  /** True only on the call that claimed today's Ghost reward. */
  justBeatenGhost: boolean;
  /** True only on the call that claimed today's Gold Ghost reward. */
  justBeatenGold: boolean;
  /** True only on the call that recorded today's new-PB stamp (no coins). */
  justSetPersonalBest: boolean;
}

export function createDefaultGhostRewardState(): GhostRewardState {
  return {
    lastRewardDate: null,
    ghostWins: 0,
    goldWins: 0,
    personalBestCelebratedDate: null,
  };
}

function normalizeDailyWin(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return value >= 1 ? 1 : 0;
}

function normalizeRewardState(raw: unknown): GhostRewardState {
  const record =
    raw !== null && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    lastRewardDate: isValidDateKey(record.lastRewardDate)
      ? record.lastRewardDate
      : null,
    ghostWins: normalizeDailyWin(record.ghostWins),
    goldWins: normalizeDailyWin(record.goldWins),
    personalBestCelebratedDate: isValidDateKey(record.personalBestCelebratedDate)
      ? record.personalBestCelebratedDate
      : null,
  };
}

function resolveStorage(
  storage: GhostRewardStorage | null | undefined,
): GhostRewardStorage | null {
  if (storage !== undefined) return storage;
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

function readStoredState(storage: GhostRewardStorage | null): {
  state: GhostRewardState;
  readable: boolean;
} {
  const fallback = createDefaultGhostRewardState();
  if (!storage) return { state: fallback, readable: false };

  let raw: string | null = null;
  try {
    raw = storage.getItem(GHOST_REWARD_STORAGE_KEY);
  } catch {
    return { state: fallback, readable: false };
  }

  if (!raw) return { state: fallback, readable: true };

  try {
    return { state: normalizeRewardState(JSON.parse(raw)), readable: true };
  } catch {
    // Corrupt JSON: start clean and overwrite on the next change.
    return { state: fallback, readable: true };
  }
}

/**
 * Loads the persisted reward state, normalizing missing/corrupt fields.
 * Returns the default state on SSR or when storage is unavailable/throws.
 */
export function loadGhostRewardState(
  storage?: GhostRewardStorage | null,
): GhostRewardState {
  return readStoredState(resolveStorage(storage)).state;
}

/**
 * Evaluates (and idempotently persists) today's Focus Ghost rewards.
 *
 * Safe to call repeatedly — on every timer tick or render — as long as the
 * caller grants `coinsAwarded` to the game-loop wallet (e.g.
 * `const gl = loadGameLoopState(dateKey); saveGameLoopState({ ...gl, coins: gl.coins + coinsAwarded })`).
 */
export function evaluateGhostRewards(
  input: EvaluateGhostRewardsInput,
): GhostRewardEvaluation {
  const { dateKey, progress } = input;
  const storage = resolveStorage(input.storage);
  const { state: loaded, readable } = readStoredState(storage);

  if (!isValidDateKey(dateKey)) {
    return {
      state: loaded,
      coinsAwarded: 0,
      justBeatenGhost: false,
      justBeatenGold: false,
      justSetPersonalBest: false,
    };
  }

  const working: GhostRewardState = { ...loaded };
  let dirty = false;

  // A new local date resets only the daily win counters.
  if (working.lastRewardDate !== dateKey) {
    working.lastRewardDate = dateKey;
    working.ghostWins = 0;
    working.goldWins = 0;
    dirty = true;
  }

  const beatenGhost = Boolean(progress?.beatenGhost);
  const beatenGold = Boolean(progress?.beatenGold);
  const isNewPersonalBest = Boolean(progress?.isNewPersonalBest);

  let coinsAwarded = 0;
  let justBeatenGhost = false;
  let justBeatenGold = false;
  let justSetPersonalBest = false;

  if (beatenGhost && working.ghostWins < 1) {
    working.ghostWins = 1;
    coinsAwarded += GHOST_BEAT_REWARD_COINS;
    justBeatenGhost = true;
    dirty = true;
  }

  if (beatenGold && working.goldWins < 1) {
    working.goldWins = 1;
    coinsAwarded += GOLD_GHOST_BEAT_REWARD_COINS;
    justBeatenGold = true;
    dirty = true;
  }

  if (isNewPersonalBest && working.personalBestCelebratedDate !== dateKey) {
    working.personalBestCelebratedDate = dateKey;
    justSetPersonalBest = true;
    dirty = true;
  }

  if (dirty && readable && storage) {
    try {
      storage.setItem(GHOST_REWARD_STORAGE_KEY, JSON.stringify(working));
    } catch {
      // Storage can fail (private mode, quota, disabled cookies). Still return
      // the computed flags/state so the caller can show feedback and grant coins.
    }
  }

  return {
    state: working,
    coinsAwarded,
    justBeatenGhost,
    justBeatenGold,
    justSetPersonalBest,
  };
}
