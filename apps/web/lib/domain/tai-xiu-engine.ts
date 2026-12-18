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

/** Every face must be a real die face (1..6) and there must be exactly three of them. */
export function isValidTaiXiuDice(dice: unknown): dice is TaiXiuDice {
  return (
    Array.isArray(dice) &&
    dice.length === 3 &&
    dice.every((die) => typeof die === "number" && Number.isInteger(die) && die >= 1 && die <= 6)
  );
}

/**
 * Validates a dice payload (shared server, storage, URL) before it is drawn or summed.
 * Anything else is rejected so impossible faces (0, 7) or a short array can never
 * produce a total that disagrees with the dice on screen.
 */
export function sanitizeTaiXiuDice(raw: unknown): TaiXiuDice | null {
  return isValidTaiXiuDice(raw) ? [raw[0], raw[1], raw[2]] : null;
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

/**
 * Escrow step: the stake leaves the wallet the moment the bet is placed, exactly like
 * laying chips on the table. Returns null when the stake is invalid or unaffordable.
 */
export function placeTaiXiuBet(state: GameLoopState, bet: number): GameLoopState | null {
  if (!Number.isFinite(bet) || !Number.isInteger(bet) || bet < TAI_XIU_MIN_BET) return null;
  if (bet > state.coins) return null;
  return { ...state, coins: state.coins - bet };
}

/** A settled round whose stake was taken from the wallet when the bet was placed. */
export interface TaiXiuEscrowSettlement {
  round: TaiXiuResolved;
  /** Wallet right after the round: escrow balance + payout (2x the stake) on a win. */
  coins: number;
}

/**
 * Settles a round whose stake is already in escrow. A winning guess credits the payout
 * (2x the stake) back on top of the escrow balance; a losing guess credits nothing.
 */
export function settleTaiXiuEscrow(
  escrow: number,
  side: TaiXiuSide,
  bet: number,
  dice: unknown,
): TaiXiuEscrowSettlement | null {
  const faces = sanitizeTaiXiuDice(dice);
  if (!faces) return null;
  if (!Number.isFinite(bet) || !Number.isInteger(bet) || bet < TAI_XIU_MIN_BET) return null;
  const sum = sumTaiXiuDice(faces);
  const result = classifyTaiXiu(sum);
  const won = result === side;
  const payout = won ? bet * 2 : 0;
  return {
    coins: Math.max(0, Math.trunc(Number.isFinite(escrow) ? escrow : 0)) + payout,
    round: { stake: bet, dice: faces, sum, result, side, won, payout, net: payout - bet },
  };
}

/** A bet the shared server already settled: the rebuilt round plus the server balance. */
export interface TaiXiuServerSettlement {
  round: TaiXiuResolved;
  coins: number;
}

/**
 * Rebuilds the round record of a bet the shared server has already settled, from the three
 * faces it returned, against the balance it reports. The faces are the only source of truth:
 * the sum, the side and the win are recomputed from them, so the dice revealed under the bowl
 * can never disagree with the headline result or with the coin change.
 * Returns null when the payload does not hold exactly three real faces.
 */
export function settleTaiXiuServerRound(
  balance: number,
  side: TaiXiuSide,
  bet: number,
  dice: unknown,
): TaiXiuServerSettlement | null {
  const faces = sanitizeTaiXiuDice(dice);
  if (!faces) return null;
  if (!Number.isFinite(bet) || !Number.isInteger(bet) || bet < TAI_XIU_MIN_BET) return null;
  const sum = sumTaiXiuDice(faces);
  const result = classifyTaiXiu(sum);
  const won = result === side;
  const payout = won ? bet * 2 : 0;
  return {
    coins: Math.max(0, Math.trunc(Number.isFinite(balance) ? balance : 0)),
    round: { stake: bet, dice: faces, sum, result, side, won, payout, net: payout - bet },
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

export const TAI_XIU_ROUND_SEQ_KEY = "focusgate:tai-xiu-round-seq:v1";

/** Sequence of the round currently on screen (1 for the very first round). */
export function peekTaiXiuRoundSequence(): number {
  if (typeof window === "undefined") return 1;
  try {
    const raw = Number(window.localStorage.getItem(TAI_XIU_ROUND_SEQ_KEY));
    return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 1;
  } catch {
    return 1;
  }
}

/** Claims the next round number; one call per round, so ids never skip or repeat. */
export function nextTaiXiuRoundSequence(): number {
  const next = peekTaiXiuRoundSequence() + 1;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(TAI_XIU_ROUND_SEQ_KEY, String(next));
    } catch {
      // ignore storage errors
    }
  }
  return next;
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
    // The bead road paints its colour from the stored side, so a row whose side disagrees
    // with its own sum (legacy or hand-edited storage) is dropped instead of drawing a
    // "xỉu 11" bead.
    entry.result === classifyTaiXiu(entry.sum) &&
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
