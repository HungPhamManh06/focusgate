import "server-only";

import { cache } from "react";
import { LOCAL_USER_ID, withUser } from "@/lib/db";
import {
  assertSupabaseOk,
  getSupabaseContext,
  unwrapSupabase,
} from "@/lib/supabase/data-client";
import { toIso } from "./format";
import { getCoinWallet } from "./coin-wallet";
import type { Grant, LedgerEntry, UsageEntry, Wallet } from "./types";
import { getV2Settings } from "./v2-settings";
import { ensureDevice, ensureDeviceSupabase } from "./workspace";

interface GrantRow {
  id: string;
  daily_plan_id: string | null;
  granted_minutes: number;
  consumed_minutes: number;
  remaining_minutes: number;
  status: Grant["status"];
  source: string;
  expires_at: string | Date;
  created_at: string | Date;
}

interface LedgerRow {
  id: string;
  grant_id: string | null;
  delta_minutes: number;
  reason: string;
  note: string | null;
  created_at: string | Date;
}

interface UsageRow {
  id: string;
  identifier: string;
  display_name: string;
  duration_seconds: number;
  was_blocked: boolean;
  started_at: string | Date;
}

export interface EvaluateUnlockResult {
  grantId: string;
  grantedMinutes: number;
  remainingMinutes: number;
  idempotent: boolean;
  breakdown: { base: number; bonus: number; extraFocus: number; cappedAt: number };
}

export interface ConsumeResult {
  grantId: string;
  consumedMinutes: number;
  remainingMinutes: number;
  idempotent: boolean;
}

async function getWalletSummaryImpl(): Promise<number> {
  const ctx = await getSupabaseContext();
  if (ctx) {
    const rows = unwrapSupabase(
      await ctx.supabase
        .from("unlock_grants")
        .select("remaining_minutes")
        .eq("user_id", ctx.userId)
        .eq("status", "active")
        .gt("expires_at", new Date().toISOString()),
    ) as Array<{ remaining_minutes: number }>;
    return rows.reduce((sum, row) => sum + (row.remaining_minutes ?? 0), 0);
  }

  return withUser(async (db) => {
    const result = await db.query<{ remaining: number }>(
      `select coalesce(sum(remaining_minutes) filter (
                where status = 'active' and expires_at > now()
              ), 0)::int as remaining
       from public.unlock_grants where user_id = $1`,
      [LOCAL_USER_ID],
    );
    return result.rows[0]?.remaining ?? 0;
  });
}

function buildWalletPayload(
  grantRows: GrantRow[],
  ledgerRows: LedgerRow[],
  usageRows: UsageRow[],
): Wallet {
  const grants: Grant[] = grantRows.map((row) => ({
    id: row.id,
    dailyPlanId: row.daily_plan_id,
    grantedMinutes: row.granted_minutes,
    consumedMinutes: row.consumed_minutes,
    remainingMinutes: row.remaining_minutes,
    status: row.status,
    source: row.source,
    expiresAt: toIso(row.expires_at) ?? new Date().toISOString(),
    createdAt: toIso(row.created_at) ?? new Date().toISOString(),
  }));

  const ledger: LedgerEntry[] = ledgerRows.map((row) => ({
    id: row.id,
    grantId: row.grant_id,
    deltaMinutes: row.delta_minutes,
    reason: row.reason,
    note: row.note,
    createdAt: toIso(row.created_at) ?? new Date().toISOString(),
  }));

  const usage: UsageEntry[] = usageRows.map((row) => ({
    id: row.id,
    identifier: row.identifier,
    displayName: row.display_name,
    durationSeconds: row.duration_seconds,
    wasBlocked: row.was_blocked,
    startedAt: toIso(row.started_at) ?? new Date().toISOString(),
  }));

  const availableMinutes = grants
    .filter((grant) => grant.status === "active" && new Date(grant.expiresAt) > new Date())
    .reduce((sum, grant) => sum + grant.remainingMinutes, 0);

  return {
    availableMinutes,
    earnedMinutes: grants.reduce((sum, grant) => sum + grant.grantedMinutes, 0),
    consumedMinutes: grants.reduce((sum, grant) => sum + grant.consumedMinutes, 0),
    grants,
    ledger,
    usage,
  };
}

export async function getWallet(request?: Request): Promise<Wallet> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const [grantsRes, ledgerRes, usageRes] = await Promise.all([
      ctx.supabase
        .from("unlock_grants")
        .select(
          "id, daily_plan_id, granted_minutes, consumed_minutes, remaining_minutes, status, source, expires_at, created_at",
        )
        .eq("user_id", ctx.userId)
        .order("created_at", { ascending: false })
        .limit(20),
      ctx.supabase
        .from("reward_ledger")
        .select("id, grant_id, delta_minutes, reason, note, created_at")
        .eq("user_id", ctx.userId)
        .order("created_at", { ascending: false })
        .limit(25),
      ctx.supabase
        .from("usage_events")
        .select("id, identifier, display_name, duration_seconds, was_blocked, started_at")
        .eq("user_id", ctx.userId)
        .order("started_at", { ascending: false })
        .limit(15),
    ]);

    return buildWalletPayload(
      unwrapSupabase(grantsRes) as GrantRow[],
      unwrapSupabase(ledgerRes) as LedgerRow[],
      unwrapSupabase(usageRes) as UsageRow[],
    );
  }

  return withUser(async (db) => {
    const grantsResult = await db.query<GrantRow>(
      `select id, daily_plan_id, granted_minutes, consumed_minutes, remaining_minutes, status,
              source, expires_at, created_at
       from public.unlock_grants where user_id = $1
       order by created_at desc limit 20`,
      [LOCAL_USER_ID],
    );
    const ledgerResult = await db.query<LedgerRow>(
      `select id, grant_id, delta_minutes, reason, note, created_at
       from public.reward_ledger where user_id = $1
       order by created_at desc limit 25`,
      [LOCAL_USER_ID],
    );
    const usageResult = await db.query<UsageRow>(
      `select id, identifier, display_name, duration_seconds, was_blocked, started_at
       from public.usage_events where user_id = $1
       order by started_at desc limit 15`,
      [LOCAL_USER_ID],
    );

    const grants: Grant[] = grantsResult.rows.map((row) => ({
      id: row.id,
      dailyPlanId: row.daily_plan_id,
      grantedMinutes: row.granted_minutes,
      consumedMinutes: row.consumed_minutes,
      remainingMinutes: row.remaining_minutes,
      status: row.status,
      source: row.source,
      expiresAt: toIso(row.expires_at) ?? new Date().toISOString(),
      createdAt: toIso(row.created_at) ?? new Date().toISOString(),
    }));

    const ledger: LedgerEntry[] = ledgerResult.rows.map((row) => ({
      id: row.id,
      grantId: row.grant_id,
      deltaMinutes: row.delta_minutes,
      reason: row.reason,
      note: row.note,
      createdAt: toIso(row.created_at) ?? new Date().toISOString(),
    }));

    const usage: UsageEntry[] = usageResult.rows.map((row) => ({
      id: row.id,
      identifier: row.identifier,
      displayName: row.display_name,
      durationSeconds: row.duration_seconds,
      wasBlocked: row.was_blocked,
      startedAt: toIso(row.started_at) ?? new Date().toISOString(),
    }));

    const availableMinutes = grants
      .filter((grant) => grant.status === "active" && new Date(grant.expiresAt) > new Date())
      .reduce((sum, grant) => sum + grant.remainingMinutes, 0);

    return {
      availableMinutes,
      earnedMinutes: grants.reduce((sum, grant) => sum + grant.grantedMinutes, 0),
      consumedMinutes: grants.reduce((sum, grant) => sum + grant.consumedMinutes, 0),
      grants,
      ledger,
      usage,
    };
  });
}

export async function getRecentLedger(
  limit = 6,
  request?: Request,
): Promise<LedgerEntry[]> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const rows = unwrapSupabase(
      await ctx.supabase
        .from("reward_ledger")
        .select("id, grant_id, delta_minutes, reason, note, created_at")
        .eq("user_id", ctx.userId)
        .order("created_at", { ascending: false })
        .limit(limit),
    ) as LedgerRow[];
    return rows.map((row) => ({
      id: row.id,
      grantId: row.grant_id,
      deltaMinutes: row.delta_minutes,
      reason: row.reason,
      note: row.note,
      createdAt: toIso(row.created_at) ?? new Date().toISOString(),
    }));
  }

  return withUser(async (db) => {
    const result = await db.query<LedgerRow>(
      `select id, grant_id, delta_minutes, reason, note, created_at
       from public.reward_ledger where user_id = $1
       order by created_at desc limit $2`,
      [LOCAL_USER_ID, limit],
    );
    return result.rows.map((row) => ({
      id: row.id,
      grantId: row.grant_id,
      deltaMinutes: row.delta_minutes,
      reason: row.reason,
      note: row.note,
      createdAt: toIso(row.created_at) ?? new Date().toISOString(),
    }));
  });
}

export async function claimDailyReward(planId: string): Promise<EvaluateUnlockResult> {
  const ctx = await getSupabaseContext();
  if (ctx) {
    const device = await ensureDeviceSupabase(ctx.supabase, ctx.userId);
    return unwrapSupabase(
      await ctx.supabase.rpc("rpc_evaluate_unlock", {
        p_plan_id: planId,
        p_device_id: device.id,
        p_idempotency_key: `web-${crypto.randomUUID()}`,
      }),
      "The reward could not be evaluated.",
    ) as EvaluateUnlockResult;
  }

  return withUser(async (db) => {
    const device = await ensureDevice(db);
    const result = await db.query<{ result: EvaluateUnlockResult }>(
      "select public.rpc_evaluate_unlock($1, $2, $3) as result",
      [planId, device.id, `web-${crypto.randomUUID()}`],
    );
    const payload = result.rows[0]?.result;
    if (!payload) throw new Error("The reward could not be evaluated.");
    return payload;
  });
}

export async function spendUnlockMinutes(input: {
  grantId: string;
  minutes: number;
  label: string;
  request?: Request;
  idempotencyKey?: string;
}): Promise<ConsumeResult> {
  const idempotencyKey = input.idempotencyKey?.trim() || `web-${crypto.randomUUID()}`;
  const ctx = await getSupabaseContext(input.request);
  if (ctx) {
    const device = await ensureDeviceSupabase(ctx.supabase, ctx.userId);
    const payload = unwrapSupabase(
      await ctx.supabase.rpc("rpc_consume_unlock_minutes", {
        p_grant_id: input.grantId,
        p_device_id: device.id,
        p_minutes: input.minutes,
        p_idempotency_key: idempotencyKey,
      }),
      "The unlock minutes could not be spent.",
    ) as ConsumeResult;

    // A retried request returns the original consume result; do not record a
    // second usage event for the same spend.
    if (!payload.idempotent) {
      const endedAt = new Date();
      const startedAt = new Date(endedAt.getTime() - input.minutes * 60_000);
      assertSupabaseOk(
        await ctx.supabase.from("usage_events").insert({
          user_id: ctx.userId,
          device_id: device.id,
          grant_id: input.grantId,
          client_event_id: `web-usage-${crypto.randomUUID()}`,
          identifier: input.label,
          display_name: input.label,
          started_at: startedAt.toISOString(),
          ended_at: endedAt.toISOString(),
          duration_seconds: input.minutes * 60,
          was_blocked: false,
        }),
      );
    }

    return payload;
  }

  return withUser(async (db) => {
    const device = await ensureDevice(db);
    const result = await db.query<{ result: ConsumeResult }>(
      "select public.rpc_consume_unlock_minutes($1, $2, $3, $4) as result",
      [input.grantId, device.id, input.minutes, idempotencyKey],
    );
    const payload = result.rows[0]?.result;
    if (!payload) throw new Error("The unlock minutes could not be spent.");

    if (!payload.idempotent) {
      await db.query(
        `insert into public.usage_events
          (user_id, device_id, grant_id, client_event_id, identifier, display_name,
           started_at, ended_at, duration_seconds, was_blocked)
         values ($1, $2, $3, $4, $5, $5,
                 now() - make_interval(mins => $6), now(), $6 * 60, false)`,
        [
          LOCAL_USER_ID,
          device.id,
          input.grantId,
          `web-usage-${crypto.randomUUID()}`,
          input.label,
          input.minutes,
        ],
      );
    }

    return payload;
  });
}

export type WalletSpendErrorCode =
  | "invalid"
  | "insufficient_minutes"
  | "grant_expired"
  | "grant_exhausted"
  | "grant_not_found"
  | "forbidden"
  | "unknown";

export class WalletSpendError extends Error {
  code: WalletSpendErrorCode;
  constructor(code: WalletSpendErrorCode, message: string) {
    super(message);
    this.name = "WalletSpendError";
    this.code = code;
  }
}

function mapWalletSpendError(error: unknown): WalletSpendError {
  if (error instanceof WalletSpendError) return error;
  const message = error instanceof Error ? error.message : String(error);
  const lower = message.toLowerCase();
  if (lower.includes("not_authenticated") || lower.includes("unauthorized")) {
    return new WalletSpendError("forbidden", "Unauthorized: please sign in.");
  }
  if (lower.includes("unknown or revoked device")) {
    return new WalletSpendError("forbidden", message);
  }
  if (lower.includes("grant_expired") || lower.includes("expired")) {
    return new WalletSpendError("grant_expired", "The selected reward has expired.");
  }
  if (lower.includes("grant_exhausted")) {
    return new WalletSpendError("grant_exhausted", "Not enough earned minutes on that reward.");
  }
  if (lower.includes("grant_not_found")) {
    return new WalletSpendError("grant_not_found", "The reward grant could not be found.");
  }
  return new WalletSpendError("unknown", message || "The unlock minutes could not be spent.");
}

/**
 * Server-authoritative spend for bearer-auth clients (`POST /api/agent/wallet/spend`).
 *
 * The client supplies only `{ minutes, reason?, idempotencyKey? }`. The grant
 * is chosen on the server from the caller's active, unexpired unlock grants
 * (soonest-expiring first) and the actual debit is performed by the existing
 * `rpc_consume_unlock_minutes` RPC through `spendUnlockMinutes()`. A retried
 * `idempotencyKey` resolves the original grant/ledger row so it can never debit
 * twice.
 */
export async function spendWalletMinutes(
  input: {
    minutes: number;
    reason?: string;
    idempotencyKey?: string;
  },
  request?: Request,
): Promise<ConsumeResult> {
  const { minutes } = input;
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 600) {
    throw new WalletSpendError("invalid", "Minutes must be an integer between 1 and 600.");
  }
  const rawKey = input.idempotencyKey?.trim() ?? "";
  if (rawKey.length > 200) {
    throw new WalletSpendError("invalid", "Idempotency key is too long.");
  }
  const effectiveKey = `agent-wallet-${rawKey || crypto.randomUUID()}`;
  const ledgerKey = `${effectiveKey}:consume`;
  const label = input.reason?.trim().slice(0, 120) || "Entertainment time";

  let grantId: string | null = null;
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    // If this idempotency key already produced a ledger row, reuse its grant so
    // the RPC's idempotent branch reports the same grant back.
    const existing = await ctx.supabase
      .from("reward_ledger")
      .select("grant_id")
      .eq("user_id", ctx.userId)
      .eq("idempotency_key", ledgerKey)
      .maybeSingle();
    if (existing.error) throw new WalletSpendError("unknown", existing.error.message);
    if (typeof existing.data?.grant_id === "string" && existing.data.grant_id.length > 0) {
      grantId = existing.data.grant_id;
    }

    if (!grantId) {
      const nowIso = new Date().toISOString();
      const grantRes = await ctx.supabase
        .from("unlock_grants")
        .select("id")
        .eq("user_id", ctx.userId)
        .eq("status", "active")
        .gt("expires_at", nowIso)
        .gte("remaining_minutes", minutes)
        .order("expires_at", { ascending: true })
        .limit(1);
      if (grantRes.error) throw new WalletSpendError("unknown", grantRes.error.message);
      const row = (grantRes.data ?? [])[0] as { id?: string } | undefined;
      grantId = row?.id ?? null;
    }
  } else {
    grantId = await withUser(async (db) => {
      const existing = await db.query<{ grant_id: string | null }>(
        `select grant_id from public.reward_ledger
         where user_id = $1 and idempotency_key = $2 limit 1`,
        [LOCAL_USER_ID, ledgerKey],
      );
      const existingGrant = existing.rows[0]?.grant_id;
      if (existingGrant) return existingGrant;

      const grant = await db.query<{ id: string }>(
        `select id from public.unlock_grants
         where user_id = $1
           and status = 'active'
           and expires_at > now()
           and remaining_minutes >= $2
         order by expires_at asc
         limit 1`,
        [LOCAL_USER_ID, minutes],
      );
      return grant.rows[0]?.id ?? null;
    });
  }

  if (!grantId) {
    throw new WalletSpendError(
      "insufficient_minutes",
      "Not enough earned minutes available on a single active reward.",
    );
  }

  try {
    return await spendUnlockMinutes({
      grantId,
      minutes,
      label,
      request,
      idempotencyKey: effectiveKey,
    });
  } catch (error) {
    throw mapWalletSpendError(error);
  }
}

export interface WalletSnapshot {
  wallet: Wallet;
  ledger: LedgerEntry[];
  earnedMinutesBalance: number;
  unlockPassUntil: string | null;
  coinBalance?: number;
}

/** Shared read model for `GET /api/agent/wallet` and `POST /api/agent/wallet/spend`. */
export async function getWalletSnapshot(
  request?: Request,
  ledgerLimit = 10,
): Promise<WalletSnapshot> {
  const [wallet, ledger, settings, coin] = await Promise.all([
    getWallet(request),
    getRecentLedger(ledgerLimit, request),
    getV2Settings(request),
    getCoinWallet(request).catch(() => null),
  ]);

  const snapshot: WalletSnapshot = {
    wallet,
    ledger,
    earnedMinutesBalance: settings.earnedMinutesBalance,
    unlockPassUntil: settings.unlockPassUntil,
  };
  if (coin) snapshot.coinBalance = coin.balance;
  return snapshot;
}

/** Memoized per request: the sidebar wallet badge and the page share one read. */
export const getWalletSummary = cache(getWalletSummaryImpl);
