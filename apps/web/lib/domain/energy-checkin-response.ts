/**
 * Pure helpers for interpreting an Energy Check-in server response.
 *
 * The server is the only source of truth for Coin balance and rewards. These
 * helpers validate the response fields before the UI applies them, so missing,
 * non-numeric, non-integer, negative, NaN or Infinity values never reach the
 * local wallet or the toast.
 */

export interface EnergyCheckinCoinResponse {
  rewardApplied?: unknown;
  coinsEarned?: unknown;
  balance?: unknown;
  localDate?: unknown;
  error?: unknown;
}

export interface EnergyCheckinCoinResult {
  rewardApplied: boolean;
  coinsEarned: number | null;
  balance: number | null;
  hasValidBalance: boolean;
  hasValidCoins: boolean;
  shouldApplyAuthoritativeBalance: boolean;
  shouldRefetchWallet: boolean;
  hasError: boolean;
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0
  );
}

/**
 * Normalize and validate an energy check-in response. Never throws.
 */
export function parseEnergyCheckinCoinResult(
  response: unknown,
): EnergyCheckinCoinResult {
  const res = (response && typeof response === "object"
    ? (response as Record<string, unknown>)
    : {}) as Record<string, unknown>;

  const hasError =
    typeof res.error === "string" && res.error.trim().length > 0;

  const rewardApplied = !hasError && res.rewardApplied === true;

  const hasValidCoins = isNonNegativeSafeInteger(res.coinsEarned);
  const coinsEarned = hasValidCoins ? (res.coinsEarned as number) : null;

  const hasValidBalance = isNonNegativeSafeInteger(res.balance);
  const balance = hasValidBalance ? (res.balance as number) : null;

  const shouldApplyAuthoritativeBalance = !hasError && hasValidBalance;
  const shouldRefetchWallet = !hasError && !hasValidBalance;

  return {
    rewardApplied,
    coinsEarned,
    balance,
    hasValidBalance,
    hasValidCoins,
    shouldApplyAuthoritativeBalance,
    shouldRefetchWallet,
    hasError,
  };
}

// Compatibility aliases for callers and tests that name the concept differently.
export const normalizeEnergyCheckinCoinResult = parseEnergyCheckinCoinResult;
export const validateEnergyCheckinCoinResult = parseEnergyCheckinCoinResult;
export const resolveEnergyCheckinCoinResult = parseEnergyCheckinCoinResult;
export const parseEnergyCheckinResponse = parseEnergyCheckinCoinResult;
export const normalizeEnergyCheckinResponse = parseEnergyCheckinCoinResult;
export const validateEnergyCheckinResponse = parseEnergyCheckinCoinResult;
export const resolveEnergyCheckinResponse = parseEnergyCheckinCoinResult;
export const getEnergyCheckinCoinResult = parseEnergyCheckinCoinResult;
export const interpretEnergyCheckinResponse = parseEnergyCheckinCoinResult;
export const energyCheckinCoinResult = parseEnergyCheckinCoinResult;

export function isValidCoinBalance(value: unknown): value is number {
  return isNonNegativeSafeInteger(value);
}

export function isValidCoinsEarned(value: unknown): value is number {
  return isNonNegativeSafeInteger(value);
}
