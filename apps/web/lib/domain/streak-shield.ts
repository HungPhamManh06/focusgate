/**
 * Streak Shield (\"Khiên Giữ Chuỗi\") — pure domain logic.
 *
 * A single canonical source of truth lives in the DB (user_settings). This
 * module only plans reconciliation and grant eligibility; it never touches
 * storage. Cap is 2 shields.
 */

export const STREAK_SHIELD_CAP = 2;
export const STREAK_SHIELD_BUY_COST_MINUTES = 30;
export const STREAK_SHIELD_DAILY_CHEST_OVERFLOW_COINS = 20;

export interface ShieldReconciliationInput {
  /** Today's local date key (YYYY-MM-DD). */
  todayKey: string;
  /** Nearest prior local date key that had activity OR was already shielded. */
  lastActiveOrFrozenKey: string | null;
  /** Current shield count (0..cap). */
  shieldCount: number;
}

export interface ShieldReconciliationPlan {
  /** Number of consecutive empty days immediately before today. */
  gapDays: number;
  /** Date keys the plan would protect (empty when not protecting). */
  usedDates: string[];
  /** How many shields the plan consumes. */
  shieldsUsed: number;
  /** Shield count after applying the plan. */
  shieldCountAfter: number;
  /** Whether the streak continues (true when protected or no gap). */
  streakContinues: boolean;
}

function isValidDateKey(value: string | null): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function addDays(dateKey: string, delta: number): string {
  const base = new Date(`${dateKey}T12:00:00Z`).getTime();
  if (Number.isNaN(base)) return dateKey;
  return new Date(base + delta * 86_400_000).toISOString().slice(0, 10);
}

function diffDays(later: string, earlier: string): number {
  const a = new Date(`${later}T12:00:00Z`).getTime();
  const b = new Date(`${earlier}T12:00:00Z`).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.round((a - b) / 86_400_000);
}

export function planShieldReconciliation(
  input: ShieldReconciliationInput,
): ShieldReconciliationPlan {
  const safeCount = Math.max(0, Math.min(STREAK_SHIELD_CAP, Math.trunc(input.shieldCount ?? 0)));
  const todayKey = input.todayKey;

  if (!isValidDateKey(todayKey) || !isValidDateKey(input.lastActiveOrFrozenKey)) {
    // No anchor: treat as a fresh streak, no shields used.
    return {
      gapDays: 0,
      usedDates: [],
      shieldsUsed: 0,
      shieldCountAfter: safeCount,
      streakContinues: true,
    };
  }

  const gapDays = Math.max(0, diffDays(todayKey, input.lastActiveOrFrozenKey) - 1);

  // No gap: nothing to do.
  if (gapDays === 0) {
    return {
      gapDays: 0,
      usedDates: [],
      shieldsUsed: 0,
      shieldCountAfter: safeCount,
      streakContinues: true,
    };
  }

  // Protect only 1 or 2 consecutive empty days, and only if enough shields.
  const canProtect = gapDays <= STREAK_SHIELD_CAP && gapDays <= safeCount && gapDays <= 2;
  if (!canProtect) {
    // Do not spend shields on an unrecoverable gap.
    return {
      gapDays,
      usedDates: [],
      shieldsUsed: 0,
      shieldCountAfter: safeCount,
      streakContinues: false,
    };
  }

  const usedDates: string[] = [];
  for (let i = gapDays; i >= 1; i -= 1) {
    usedDates.push(addDays(todayKey, -i));
  }
  // chronological order
  usedDates.sort();

  return {
    gapDays,
    usedDates,
    shieldsUsed: gapDays,
    shieldCountAfter: safeCount - gapDays,
    streakContinues: true,
  };
}

export interface PerfectWeekInput {
  /** 7 consecutive local date keys (Mon..Sun) for the week. */
  weekDayKeys: readonly string[];
  /** Set of local date keys that had activity (focus or completed task). */
  activeDayKeys: ReadonlySet<string>;
}

export function isPerfectWeek(input: PerfectWeekInput): boolean {
  if (input.weekDayKeys.length !== 7) return false;
  return input.weekDayKeys.every((day) => input.activeDayKeys.has(day));
}

export interface DailyChestShieldInput {
  hasActivityToday: boolean;
  currentShieldCount: number;
}

export interface DailyChestShieldResult {
  grantShield: boolean;
  overflowCoins: number;
}

export function dailyChestShieldReward(
  input: DailyChestShieldInput,
): DailyChestShieldResult {
  if (!input.hasActivityToday) {
    return { grantShield: false, overflowCoins: 0 };
  }
  if (input.currentShieldCount >= STREAK_SHIELD_CAP) {
    return { grantShield: false, overflowCoins: STREAK_SHIELD_DAILY_CHEST_OVERFLOW_COINS };
  }
  return { grantShield: true, overflowCoins: 0 };
}

export interface BuyShieldInput {
  currentShieldCount: number;
}

export interface BuyShieldResult {
  ok: boolean;
  newShieldCount: number;
  reason: "ok" | "cap_reached";
}

export function buyShield(input: BuyShieldInput): BuyShieldResult {
  if (input.currentShieldCount >= STREAK_SHIELD_CAP) {
    return { ok: false, newShieldCount: input.currentShieldCount, reason: "cap_reached" };
  }
  return {
    ok: true,
    newShieldCount: Math.min(STREAK_SHIELD_CAP, input.currentShieldCount + 1),
    reason: "ok",
  };
}

export function migrateLegacyLocalShields(localCount: number): number {
  const safe = Number.isFinite(localCount) ? Math.trunc(localCount) : 0;
  return Math.max(0, Math.min(STREAK_SHIELD_CAP, safe));
}