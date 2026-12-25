import "server-only";

import { withUser } from "@/lib/db";
import {
  getSupabaseContext,
  type SupabaseSessionContext,
} from "@/lib/supabase/data-client";
import { sortVictoryNotes, type VictoryNote } from "@/lib/domain/victory-jar";
import { throwDiscoverDataError } from "./discover-errors";

type RawRecord = Record<string, unknown>;

function toIsoString(value: unknown): string | null {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" && value.length > 0) return value;
  return null;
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

function mapVictoryNote(raw: unknown): VictoryNote | null {
  const record = parseRpcPayload(raw);
  if (!record) return null;
  const id = typeof record.id === "string" ? record.id : null;
  const body = typeof record.body === "string" ? record.body : null;
  const createdAt = toIsoString(record.createdAt);
  if (!id || body === null || !createdAt) return null;
  const drawCountRaw = record.drawCount;
  const drawCount =
    typeof drawCountRaw === "number" ? drawCountRaw : Number(drawCountRaw ?? 0);
  return {
    id,
    body,
    isPinned: record.isPinned === true,
    drawCount: Number.isFinite(drawCount) ? Math.max(0, Math.round(drawCount)) : 0,
    lastDrawnAt: toIsoString(record.lastDrawnAt),
    createdAt,
  };
}

function mapListPayload(value: unknown): VictoryNote[] {
  const payload = parseRpcPayload(value);
  const items = Array.isArray(payload?.notes) ? payload.notes : [];
  return sortVictoryNotes(
    items.map(mapVictoryNote).filter((entry): entry is VictoryNote => entry !== null),
  );
}

async function withSupabase<T>(ctx: SupabaseSessionContext, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    throwDiscoverDataError(error);
  }
}

export async function listVictoryNotes(request?: Request): Promise<VictoryNote[]> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    return withSupabase(ctx, async () => {
      const { data, error } = await ctx.supabase.rpc("rpc_list_victory_notes");
      if (error) throw error;
      return mapListPayload(data);
    });
  }

  try {
    return await withUser(async (db) => {
      const result = await db.query<{ result: unknown }>(
        "select public.rpc_list_victory_notes() as result",
      );
      return mapListPayload(result.rows[0]?.result);
    });
  } catch (error) {
    throwDiscoverDataError(error);
  }
}

export async function addVictoryNote(body: string, request?: Request): Promise<VictoryNote> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    return withSupabase(ctx, async () => {
      const { data, error } = await ctx.supabase.rpc("rpc_add_victory_note", {
        p_body: body,
      });
      if (error) throw error;
      const note = mapVictoryNote(data);
      if (!note) throw new Error("Invalid victory note response.");
      return note;
    });
  }

  try {
    return await withUser(async (db) => {
      const result = await db.query<{ result: unknown }>(
        "select public.rpc_add_victory_note($1::text) as result",
        [body],
      );
      const note = mapVictoryNote(result.rows[0]?.result);
      if (!note) throw new Error("Invalid victory note response.");
      return note;
    });
  } catch (error) {
    throwDiscoverDataError(error);
  }
}

export async function drawVictoryNote(request?: Request): Promise<VictoryNote | null> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    return withSupabase(ctx, async () => {
      const { data, error } = await ctx.supabase.rpc("rpc_draw_victory_note");
      if (error) throw error;
      if (data === null || data === undefined) return null;
      const note = mapVictoryNote(data);
      if (!note) throw new Error("Invalid victory draw response.");
      return note;
    });
  }

  try {
    return await withUser(async (db) => {
      const result = await db.query<{ result: unknown }>(
        "select public.rpc_draw_victory_note() as result",
      );
      const raw = result.rows[0]?.result;
      if (raw === null || raw === undefined) return null;
      const note = mapVictoryNote(raw);
      if (!note) throw new Error("Invalid victory draw response.");
      return note;
    });
  } catch (error) {
    throwDiscoverDataError(error);
  }
}

export async function toggleVictoryPin(id: string, request?: Request): Promise<VictoryNote> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    return withSupabase(ctx, async () => {
      const { data, error } = await ctx.supabase.rpc("rpc_toggle_victory_pin", { p_id: id });
      if (error) throw error;
      const note = mapVictoryNote(data);
      if (!note) throw new Error("Invalid victory note response.");
      return note;
    });
  }

  try {
    return await withUser(async (db) => {
      const result = await db.query<{ result: unknown }>(
        "select public.rpc_toggle_victory_pin($1::uuid) as result",
        [id],
      );
      const note = mapVictoryNote(result.rows[0]?.result);
      if (!note) throw new Error("Invalid victory note response.");
      return note;
    });
  } catch (error) {
    throwDiscoverDataError(error);
  }
}

export async function deleteVictoryNote(id: string, request?: Request): Promise<void> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    await withSupabase(ctx, async () => {
      const { error } = await ctx.supabase.rpc("rpc_delete_victory_note", { p_id: id });
      if (error) throw error;
    });
    return;
  }

  try {
    await withUser(async (db) => {
      await db.query("select public.rpc_delete_victory_note($1::uuid) as result", [id]);
    });
  } catch (error) {
    throwDiscoverDataError(error);
  }
}
