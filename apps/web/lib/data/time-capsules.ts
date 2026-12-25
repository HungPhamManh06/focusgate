import "server-only";

import { withUser } from "@/lib/db";
import {
  getSupabaseContext,
  type SupabaseSessionContext,
} from "@/lib/supabase/data-client";
import {
  parseTimeCapsuleState,
  parseTimeCapsuleUnlockKind,
  type OpenedTimeCapsule,
  type TimeCapsuleSummary,
} from "@/lib/domain/time-capsule";
import { throwDiscoverDataError } from "./discover-errors";

export interface CreateTimeCapsuleInput {
  body: string;
  unlockKind: "date" | "focus_minutes";
  unlockDate: string | null;
  targetFocusMinutes: number | null;
}

type RawRecord = Record<string, unknown>;

function toIsoString(value: unknown): string | null {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" && value.length > 0) return value;
  return null;
}

function normalizeDateOnly(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const text = String(value);
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(text);
  return match ? match[1]! : null;
}

function nullableNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseRpcPayload(value: unknown): RawRecord | null {
  if (typeof value === "string") {
    try {
      return parseRpcPayload(JSON.parse(value));
    } catch {
      return null;
    }
  }
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as RawRecord;
  }
  return null;
}

function mapSummary(raw: unknown): TimeCapsuleSummary | null {
  const record = parseRpcPayload(raw);
  if (!record) return null;
  const id = typeof record.id === "string" ? record.id : null;
  const createdAt = toIsoString(record.createdAt);
  if (!id || !createdAt) return null;

  const unlockKind = parseTimeCapsuleUnlockKind(record.unlockKind);
  const unlockDate = normalizeDateOnly(record.unlockDate);
  const targetFocusMinutes = nullableNumber(record.targetFocusMinutes);
  const currentFocusMinutes = nullableNumber(record.currentFocusMinutes);
  if (unlockKind === "focus_minutes" && (targetFocusMinutes === null || targetFocusMinutes < 30)) {
    return null;
  }
  if (unlockKind === "date" && !unlockDate) return null;

  return {
    id,
    unlockKind,
    unlockDate: unlockKind === "date" ? unlockDate : null,
    targetFocusMinutes: unlockKind === "focus_minutes" ? Math.round(targetFocusMinutes ?? 0) : null,
    currentFocusMinutes:
      unlockKind === "focus_minutes" ? Math.max(0, Math.round(currentFocusMinutes ?? 0)) : null,
    timezone:
      typeof record.timezone === "string" && record.timezone.trim().length > 0
        ? record.timezone.trim()
        : "UTC",
    createdAt,
    openedAt: toIsoString(record.openedAt),
    state: parseTimeCapsuleState(record.state),
  };
}

function mapOpened(raw: unknown): OpenedTimeCapsule | null {
  const record = parseRpcPayload(raw);
  if (!record) return null;
  const summary = mapSummary(record);
  if (!summary || summary.state !== "opened") return null;
  if (typeof record.body !== "string" || record.body.length === 0) return null;
  return { ...summary, body: record.body };
}

function mapListPayload(value: unknown): TimeCapsuleSummary[] {
  const payload = parseRpcPayload(value);
  const items = Array.isArray(payload?.capsules) ? payload.capsules : [];
  return items
    .map(mapSummary)
    .filter((entry): entry is TimeCapsuleSummary => entry !== null)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

async function withSupabase<T>(ctx: SupabaseSessionContext, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    throwDiscoverDataError(error);
  }
}

export async function listTimeCapsules(request?: Request): Promise<TimeCapsuleSummary[]> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    return withSupabase(ctx, async () => {
      const { data, error } = await ctx.supabase.rpc("rpc_list_time_capsules");
      if (error) throw error;
      return mapListPayload(data);
    });
  }

  try {
    return await withUser(async (db) => {
      const result = await db.query<{ result: unknown }>(
        "select public.rpc_list_time_capsules() as result",
      );
      return mapListPayload(result.rows[0]?.result);
    });
  } catch (error) {
    throwDiscoverDataError(error);
  }
}

export async function createTimeCapsule(
  input: CreateTimeCapsuleInput,
  request?: Request,
): Promise<TimeCapsuleSummary> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    return withSupabase(ctx, async () => {
      const { data, error } = await ctx.supabase.rpc("rpc_create_time_capsule", {
        p_body: input.body,
        p_unlock_kind: input.unlockKind,
        p_unlock_date: input.unlockDate,
        p_target_focus_minutes: input.targetFocusMinutes,
      });
      if (error) throw error;
      const summary = mapSummary(data);
      if (!summary) throw new Error("Invalid time capsule response.");
      return summary;
    });
  }

  try {
    return await withUser(async (db) => {
      const result = await db.query<{ result: unknown }>(
        `select public.rpc_create_time_capsule($1::text, $2::text, $3::date, $4::int) as result`,
        [input.body, input.unlockKind, input.unlockDate, input.targetFocusMinutes],
      );
      const summary = mapSummary(result.rows[0]?.result);
      if (!summary) throw new Error("Invalid time capsule response.");
      return summary;
    });
  } catch (error) {
    throwDiscoverDataError(error);
  }
}

export async function openTimeCapsule(id: string, request?: Request): Promise<OpenedTimeCapsule> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    return withSupabase(ctx, async () => {
      const { data, error } = await ctx.supabase.rpc("rpc_open_time_capsule", { p_id: id });
      if (error) throw error;
      const opened = mapOpened(data);
      if (!opened) throw new Error("time_capsule_not_found");
      return opened;
    });
  }

  try {
    return await withUser(async (db) => {
      const result = await db.query<{ result: unknown }>(
        "select public.rpc_open_time_capsule($1::uuid) as result",
        [id],
      );
      const opened = mapOpened(result.rows[0]?.result);
      if (!opened) throw new Error("time_capsule_not_found");
      return opened;
    });
  } catch (error) {
    throwDiscoverDataError(error);
  }
}

export async function deleteTimeCapsule(id: string, request?: Request): Promise<void> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    await withSupabase(ctx, async () => {
      const { error } = await ctx.supabase.rpc("rpc_delete_time_capsule", { p_id: id });
      if (error) throw error;
    });
    return;
  }

  try {
    await withUser(async (db) => {
      await db.query("select public.rpc_delete_time_capsule($1::uuid) as result", [id]);
    });
  } catch (error) {
    throwDiscoverDataError(error);
  }
}
