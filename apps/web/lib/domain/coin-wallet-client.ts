import type { TaiXiuSide } from "./tai-xiu-engine";
import { loadGameLoopState, saveGameLoopState } from "./game-loop-engine";

/**
 * Browser helpers for the shared server coin wallet. They return null when the
 * user is not signed in or the server cannot be reached, so callers fall back
 * to the local wallet.
 */

const NO_STORE_HEADERS = { "Content-Type": "application/json" };

export type CoinActivityReason =
  | "daily_chest"
  | "morning_chest"
  | "quick_play"
  | "micro_step"
  | "boss_defeat"
  | "flash_bounty"
  | "distraction_resist"
  | "health_goal"
  | "checkin_bonus"
  | "chill_reset"
  | "crate_open"
  | "decor_purchase";

export interface ServerWalletSnapshot {
  balance: number;
  version: number;
  updatedAtMs: number;
}

export interface ServerCoinClaim extends ServerWalletSnapshot {
  coinsEarned: number;
  applied?: boolean;
}

export interface ServerTaiXiuRound {
  roundId: string;
  opensAtMs: number;
}

export interface ServerTaiXiuBet {
  dice: [number, number, number];
  total: number;
  result: TaiXiuSide;
  side: TaiXiuSide;
  stake: number;
  won: boolean;
  payout: number;
  net: number;
  balance: number;
  version: number;
  updatedAtMs: number;
}

async function postJson<T>(url: string, body: unknown): Promise<T | null> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: NO_STORE_HEADERS,
      credentials: "same-origin",
      body: JSON.stringify(body),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

let migratedAttemptedThisPage = false;

export function applyAuthoritativeServerBalance(todayIso: string, balance: number): void {
  if (typeof window === "undefined" || !Number.isSafeInteger(balance) || balance < 0) return;
  const cur = loadGameLoopState(todayIso);
  if (cur.coins !== balance) {
    saveGameLoopState({ ...cur, coins: balance });
  }
}

/**
 * Fetches the authoritative server coin balance (attempting the one-time local
 * migration on first call in this tab) and mirrors it into GameLoopState so all
 * Web components stay in sync across devices.
 */
export async function syncServerWalletToLocal(todayIso: string): Promise<number | null> {
  if (typeof window === "undefined") return null;
  const current = loadGameLoopState(todayIso);
  if (!migratedAttemptedThisPage) {
    migratedAttemptedThisPage = true;
    const migrated = await migrateLocalCoins(current.coins);
    if (migrated) {
      applyAuthoritativeServerBalance(todayIso, migrated.balance);
      return migrated.balance;
    }
  }
  const wallet = await fetchCoinWallet();
  if (!wallet) return null;
  applyAuthoritativeServerBalance(todayIso, wallet.balance);
  return wallet.balance;
}

// Passive dashboard mounts and focus/visibility events often arrive together.
// Explicit wallet actions still call the uncached sync function above.
let passiveSync: Promise<number | null> | null = null;
let lastPassiveSyncAt = 0;
let lastPassiveDate = "";

export function syncServerWalletOnResume(todayIso: string): Promise<number | null> {
  if (typeof window === "undefined" || document.hidden) return Promise.resolve(null);
  if (passiveSync) return passiveSync;
  if (lastPassiveDate === todayIso && Date.now() - lastPassiveSyncAt < 60_000) {
    return Promise.resolve(null);
  }
  lastPassiveDate = todayIso;
  lastPassiveSyncAt = Date.now();
  passiveSync = syncServerWalletToLocal(todayIso).finally(() => { passiveSync = null; });
  return passiveSync;
}

export async function claimActivityCoinsOnServer(input: {
  reason: CoinActivityReason;
  refId: string;
  idempotencyKey: string;
  amount?: number | null;
  todayIso?: string;
}): Promise<ServerCoinClaim | null> {
  const res = await postJson<ServerCoinClaim>("/api/agent/coins/claim", {
    kind: "activity",
    reason: input.reason,
    refId: input.refId,
    idempotencyKey: input.idempotencyKey,
    ...(input.amount !== undefined && input.amount !== null ? { amount: input.amount } : {}),
  });
  if (res && typeof res.balance === "number") {
    const today = input.todayIso ?? new Date().toISOString().slice(0, 10);
    applyAuthoritativeServerBalance(today, res.balance);
  }
  return res;
}

export async function fetchCoinWallet(): Promise<ServerWalletSnapshot | null> {
  try {
    const res = await fetch("/api/agent/coins", {
      credentials: "same-origin",
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()) as ServerWalletSnapshot;
  } catch {
    return null;
  }
}

export async function migrateLocalCoins(localBalance: number): Promise<ServerWalletSnapshot | null> {
  return postJson<ServerWalletSnapshot>("/api/agent/coins/migrate", {
    localBalance,
    idempotencyKey: "web-local-wallet-migration",
  });
}

export async function setCoinBalance(input: {
  balance: number;
  idempotencyKey: string;
}): Promise<ServerWalletSnapshot | null> {
  return postJson<ServerWalletSnapshot>("/api/agent/coins/set-balance", {
    balance: input.balance,
    idempotencyKey: input.idempotencyKey,
  });
}

export async function startTaiXiuRound(): Promise<ServerTaiXiuRound | null> {
  return postJson<ServerTaiXiuRound>("/api/agent/tai-xiu/start", {});
}

export async function betTaiXiuRound(input: {
  roundId: string;
  side: TaiXiuSide;
  stake: number;
  idempotencyKey: string;
}): Promise<ServerTaiXiuBet | null> {
  return postJson<ServerTaiXiuBet>("/api/agent/tai-xiu/bet", input);
}
