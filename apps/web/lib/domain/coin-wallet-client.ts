import type { TaiXiuSide } from "./tai-xiu-engine";

/**
 * Browser helpers for the shared server coin wallet. They return null when the
 * user is not signed in or the server cannot be reached, so callers fall back
 * to the local wallet.
 */

const NO_STORE_HEADERS = { "Content-Type": "application/json" };

export interface ServerWalletSnapshot {
  balance: number;
  version: number;
  updatedAtMs: number;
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
