import type { GameLoopState } from "./game-loop-engine";

/**
 * Xúc Xắc May Rủi (Tài Xỉu) — pure rules for the GateBuddy room mini-game.
 *
 * Three six-sided dice are rolled. A sum of 3–10 is Xỉu, 11–18 is Tài. A player
 * bets coins from the room wallet on one side: a correct guess returns the
 * stake plus the same amount again (x2 total), a wrong guess loses the stake.
 */

export type TaiXiuSide = "tai" | "xiu";
export type DieValue = 1 | 2 | 3 | 4 | 5 | 6;
export type TaiXiuDice = readonly [DieValue, DieValue, DieValue];

export const TAI_XIU_MIN_BET = 1;
export const TAI_XIU_XIU_MAX_SUM = 10;
export const TAI_XIU_TAI_MIN_SUM = 11;

export function rollTaiXiuDice(rng: () => number = Math.random): TaiXiuDice {
  const roll = (): DieValue => {
    const clamped = Math.min(0.999999, Math.max(0, rng()));
    return (Math.floor(clamped * 6) + 1) as DieValue;
  };
  return [roll(), roll(), roll()];
}

export function sumTaiXiuDice(dice: readonly DieValue[]): number {
  return dice.reduce((total, die) => total + die, 0);
}

export function classifyTaiXiu(sum: number): TaiXiuSide {
  return sum >= TAI_XIU_TAI_MIN_SUM ? "tai" : "xiu";
}

export interface TaiXiuResolved {
  stake: number;
  dice: TaiXiuDice;
  sum: number;
  result: TaiXiuSide;
  side: TaiXiuSide;
  won: boolean;
  /** Coins handed back to the wallet for this round (stake x2 on a win, 0 on a loss). */
  payout: number;
  /** Net change of the wallet for this round (+stake on a win, -stake on a loss). */
  net: number;
}

export type TaiXiuBetOutcome =
  | { ok: true; state: GameLoopState; round: TaiXiuResolved }
  | { ok: false; reason: "invalid" | "insufficient"; state: GameLoopState };

/**
 * Settles a bet against dice that were already rolled (the bowl hides them
 * until the guess is made). Validates the stake and never touches the dice.
 */
export function settleTaiXiuBet(
  state: GameLoopState,
  side: TaiXiuSide,
  bet: number,
  dice: TaiXiuDice,
): TaiXiuBetOutcome {
  if (!Number.isFinite(bet) || !Number.isInteger(bet) || bet < TAI_XIU_MIN_BET) {
    return { ok: false, reason: "invalid", state };
  }
  if (bet > state.coins) {
    return { ok: false, reason: "insufficient", state };
  }
  const sum = sumTaiXiuDice(dice);
  const result = classifyTaiXiu(sum);
  const won = result === side;
  const payout = won ? bet * 2 : 0;
  return {
    ok: true,
    state: { ...state, coins: state.coins - bet + payout },
    round: { stake: bet, dice, sum, result, side, won, payout, net: payout - bet },
  };
}

export function resolveTaiXiuBet(
  state: GameLoopState,
  side: TaiXiuSide,
  bet: number,
  rng: () => number = Math.random,
): TaiXiuBetOutcome {
  if (!Number.isFinite(bet) || !Number.isInteger(bet) || bet < TAI_XIU_MIN_BET) {
    return { ok: false, reason: "invalid", state };
  }
  if (bet > state.coins) {
    return { ok: false, reason: "insufficient", state };
  }
  return settleTaiXiuBet(state, side, bet, rollTaiXiuDice(rng));
}

export const TAI_XIU_HISTORY_KEY = "focusgate:tai-xiu-history:v1";
export const TAI_XIU_HISTORY_LIMIT = 24;

export interface TaiXiuHistoryEntry {
  id: string;
  sum: number;
  result: TaiXiuSide;
  atMs: number;
}

function isHistoryEntry(value: unknown): value is TaiXiuHistoryEntry {
  if (!value || typeof value !== "object") return false;
  const entry = value as Partial<TaiXiuHistoryEntry>;
  return (
    typeof entry.id === "string" &&
    typeof entry.sum === "number" &&
    entry.sum >= 3 &&
    entry.sum <= 18 &&
    (entry.result === "tai" || entry.result === "xiu") &&
    typeof entry.atMs === "number"
  );
}

export function loadTaiXiuHistory(): TaiXiuHistoryEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(TAI_XIU_HISTORY_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isHistoryEntry).slice(0, TAI_XIU_HISTORY_LIMIT);
  } catch {
    return [];
  }
}

/** Prepends one finished round to the stored history and returns the new list. */
export function appendTaiXiuHistory(entry: TaiXiuHistoryEntry): TaiXiuHistoryEntry[] {
  const next = [entry, ...loadTaiXiuHistory()].slice(0, TAI_XIU_HISTORY_LIMIT);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(TAI_XIU_HISTORY_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }
  return next;
}
