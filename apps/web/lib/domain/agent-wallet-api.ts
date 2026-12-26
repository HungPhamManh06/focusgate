import { z } from "zod";

/**
 * Pure validation/helpers for `/api/agent/wallet` and `/api/agent/wallet/spend`.
 *
 * The client only ever sends `minutes`, an optional label (`reason`) and an
 * optional idempotency key. The grant/balance is resolved server-side.
 */

export const walletSpendBodySchema = z.object({
  minutes: z
    .number({ invalid_type_error: "minutes must be a number." })
    .int("minutes must be an integer.")
    .min(1, "minutes must be at least 1.")
    .max(600, "minutes must be at most 600."),
  reason: z.string().trim().max(120, "reason must be 120 characters or fewer.").optional(),
  idempotencyKey: z
    .string()
    .trim()
    .max(200, "idempotencyKey must be 200 characters or fewer.")
    .optional(),
});

export type WalletSpendBody = z.infer<typeof walletSpendBodySchema>;

export const WALLET_LEDGER_DEFAULT_LIMIT = 10;
export const WALLET_LEDGER_MAX_LIMIT = 50;

/** Normalizes `?limit=` for `GET /api/agent/wallet`: 1..50, default 10. */
export function parseWalletLedgerLimit(
  raw: string | null | undefined,
): number {
  if (raw === null || raw === undefined || raw.trim() === "") {
    return WALLET_LEDGER_DEFAULT_LIMIT;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return WALLET_LEDGER_DEFAULT_LIMIT;
  return Math.min(WALLET_LEDGER_MAX_LIMIT, Math.max(1, Math.trunc(parsed)));
}

/** Shared label fallback used for the usage event and consume ledger entry. */
export function formatWalletSpendLabel(reason?: string | null): string {
  const trimmed = typeof reason === "string" ? reason.trim() : "";
  if (trimmed.length === 0) return "Entertainment time";
  return trimmed.slice(0, 120);
}

export const AGENT_WALLET_NO_STORE_HEADERS: Record<string, string> = {
  "Cache-Control": "no-store, max-age=0",
};
