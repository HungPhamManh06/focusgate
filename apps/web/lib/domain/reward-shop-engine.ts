/**
 * Real-Life Reward Shop — pure rules (đổi xu lấy món ngoài đời).
 *
 * A user lists something they want to buy in the real world with its real price
 * (a 5.000đ snack). To "unlock" it they must convert coins they actually earned
 * by focusing, at 1 xu = 1đ by default. The coins are taken the moment the
 * receipt is created and come back only if the receipt is cancelled before the
 * purchase is marked done — so the shop never turns coins into money, it just
 * makes impulse spending cost work.
 *
 * Nothing in this file touches React, the database or the network, so the price
 * maths is unit-tested from `apps/web/tests/reward-shop-engine.test.ts`.
 */

export type RewardShopCategory = "snack" | "drink" | "fun" | "item" | "other";
export type RewardClaimStatus = "open" | "bought" | "cancelled";

export const REWARD_SHOP_CATEGORIES: readonly RewardShopCategory[] = [
  "snack",
  "drink",
  "fun",
  "item",
  "other",
];

export const REWARD_CATEGORY_LABELS: Record<
  RewardShopCategory,
  { vi: string; en: string; emoji: string }
> = {
  snack: { vi: "Ăn vặt", en: "Snack", emoji: "🍿" },
  drink: { vi: "Đồ uống", en: "Drink", emoji: "🧋" },
  fun: { vi: "Giải trí", en: "Fun", emoji: "🎬" },
  item: { vi: "Đồ dùng", en: "Item", emoji: "🛍️" },
  other: { vi: "Khác", en: "Other", emoji: "🎁" },
};

export const MIN_COINS_PER_VND = 1;
export const MAX_COINS_PER_VND = 20;
export const MAX_ITEM_PRICE_VND = 20_000_000;
export const MAX_ACTIVE_ITEMS = 60;

/** Coins a user earns per verified focus minute (rpc_coin_claim_focus_reward: 2/min). */
export const COINS_PER_FOCUS_MINUTE = 2;

export interface RewardShopItem {
  id: string;
  title: string;
  emoji: string;
  category: RewardShopCategory;
  priceVnd: number;
  /** Price converted to coins at the account's current ratio. */
  coins: number;
}

export interface RewardClaim {
  id: string;
  itemId: string | null;
  title: string;
  emoji: string;
  category: RewardShopCategory;
  priceVnd: number;
  coinsCharged: number;
  status: RewardClaimStatus;
  boughtAtMs: number | null;
  cancelledAtMs: number | null;
  cancelReason: string | null;
  createdAtMs: number;
}

export interface RewardShopStats {
  coinsSpent: number;
  vndSpent: number;
  coinsThisMonth: number;
  boughtCount: number;
  cancelledCount: number;
}

export interface RewardShopSnapshot {
  coinsPerVnd: number;
  balance: number;
  items: RewardShopItem[];
  openClaims: RewardClaim[];
  recentClaims: RewardClaim[];
  stats: RewardShopStats;
}

/** Item suggestions offered when the catalog is empty. */
export const PRESET_REWARD_ITEMS: readonly {
  title: string;
  emoji: string;
  category: RewardShopCategory;
  priceVnd: number;
}[] = [
  { title: "Gói snack", emoji: "🍿", category: "snack", priceVnd: 5_000 },
  { title: "Trà sữa", emoji: "🧋", category: "drink", priceVnd: 35_000 },
  { title: "Cà phê ngoài quán", emoji: "☕", category: "drink", priceVnd: 30_000 },
  { title: "Vé xem phim", emoji: "🎬", category: "fun", priceVnd: 90_000 },
  { title: "Một món đồ nhỏ", emoji: "🛍️", category: "item", priceVnd: 150_000 },
];

export function clampCoinsPerVnd(value: unknown): number {
  const numeric = Math.round(Number(value));
  if (!Number.isFinite(numeric)) return MIN_COINS_PER_VND;
  return Math.min(MAX_COINS_PER_VND, Math.max(MIN_COINS_PER_VND, numeric));
}

/**
 * Price in coins. Rounded up so a cheap item never costs 0, and never less than
 * 1 coin no matter how generous the ratio is.
 */
export function coinsForPrice(priceVnd: number, coinsPerVnd = MIN_COINS_PER_VND): number {
  const ratio = clampCoinsPerVnd(coinsPerVnd);
  const price = Math.max(0, Math.round(Number(priceVnd) || 0));
  if (price === 0) return 0;
  return Math.max(1, Math.ceil(price / ratio));
}

export function isValidItemPrice(priceVnd: unknown): boolean {
  const price = Number(priceVnd);
  return Number.isInteger(price) && price >= 1 && price <= MAX_ITEM_PRICE_VND;
}

export function affordability(
  balance: number,
  coins: number,
): { affordable: boolean; shortfall: number } {
  const safeBalance = Math.max(0, Math.round(Number(balance) || 0));
  const cost = Math.max(0, Math.round(Number(coins) || 0));
  return { affordable: safeBalance >= cost, shortfall: Math.max(0, cost - safeBalance) };
}

/** Focus minutes still needed to afford `coins` (2 coins per focus minute). */
export function focusMinutesFor(coins: number): number {
  const cost = Math.max(0, Math.round(Number(coins) || 0));
  return Math.ceil(cost / COINS_PER_FOCUS_MINUTE);
}

export function canMarkBought(claim: Pick<RewardClaim, "status"> | null | undefined): boolean {
  return claim?.status === "open";
}

export function canCancelClaim(claim: Pick<RewardClaim, "status"> | null | undefined): boolean {
  return claim?.status === "open";
}

/** Coins temporarily locked inside receipts that are still waiting to be bought. */
export function coinsLockedInClaims(claims: readonly RewardClaim[]): number {
  return claims
    .filter((claim) => claim.status === "open")
    .reduce((total, claim) => total + claim.coinsCharged, 0);
}

function groupDigits(value: number): string {
  return Math.round(Number(value) || 0)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/** 5000 -> "5.000đ" (vi) / "5.000 ₫" (en). */
export function formatVnd(amount: number, isVi = true): string {
  const digits = groupDigits(amount);
  return isVi ? `${digits}đ` : `${digits} ₫`;
}

/** 5000 -> "5.000". */
export function formatCoins(amount: number): string {
  return groupDigits(amount);
}

export function claimStatusLabel(status: RewardClaimStatus, isVi: boolean): string {
  if (status === "open") return isVi ? "Chờ mua" : "To buy";
  if (status === "bought") return isVi ? "Đã mua" : "Bought";
  return isVi ? "Đã huỷ" : "Cancelled";
}

/**
 * Validates an item before it goes to the server; mirrors the SQL constraints so
 * the form can explain the problem without a round trip.
 */
export function validateRewardItemInput(input: {
  title: string;
  priceVnd: number;
}): { ok: true; title: string } | { ok: false; error: string; isVi: boolean } {
  const title = input.title.trim();
  if (title.length < 1 || title.length > 80) {
    return { ok: false, error: "invalid_title", isVi: true };
  }
  if (!isValidItemPrice(input.priceVnd)) {
    return { ok: false, error: "invalid_price", isVi: true };
  }
  return { ok: true, title };
}
