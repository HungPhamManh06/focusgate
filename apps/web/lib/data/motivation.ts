import "server-only";

import { withUser } from "@/lib/db";
import { getSupabaseContext, unwrapSupabase } from "@/lib/supabase/data-client";
import {
  EMPTY_MOTIVATION_STATS,
  MOTIVATION_KINDS,
  MOTIVATION_PROVIDERS,
  type MotivationItem,
  type MotivationKind,
  type MotivationNudge,
  type MotivationProvider,
  type MotivationSnapshot,
  type MotivationStats,
} from "@/lib/domain/motivation-station";

export type MotivationErrorCode =
  | "unauthorized"
  | "invalid"
  | "invalid_url"
  | "invalid_source"
  | "invalid_storage_path"
  | "invalid_title"
  | "invalid_note"
  | "invalid_kind"
  | "invalid_provider"
  | "invalid_tag"
  | "too_many_tags"
  | "duplicate_url"
  | "too_many_items"
  | "item_not_found"
  | "unknown";

export class MotivationError extends Error {
  readonly code: MotivationErrorCode;

  constructor(code: MotivationErrorCode, message: string) {
    super(message);
    this.name = "MotivationError";
    this.code = code;
  }
}

const DIRECT_CODES: MotivationErrorCode[] = [
  "invalid_url",
  "invalid_source",
  "invalid_storage_path",
  "invalid_title",
  "invalid_note",
  "invalid_kind",
  "invalid_provider",
  "invalid_tag",
  "too_many_tags",
  "duplicate_url",
  "too_many_items",
  "item_not_found",
];

export function mapMotivationError(error: unknown): MotivationError {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes("not_authenticated") || message.toLowerCase().includes("unauthorized")) {
    return new MotivationError("unauthorized", message);
  }
  for (const code of DIRECT_CODES) {
    if (message.includes(code)) return new MotivationError(code, message);
  }
  if (message.includes("invalid_")) return new MotivationError("invalid", message);
  return new MotivationError("unknown", message);
}

function toNumber(value: unknown): number {
  return typeof value === "number" ? value : Number(value) || 0;
}

function toNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function toNullableString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function mapKind(value: unknown): MotivationKind {
  return (MOTIVATION_KINDS as readonly string[]).includes(String(value))
    ? (value as MotivationKind)
    : "link";
}

function mapProvider(value: unknown): MotivationProvider {
  return (MOTIVATION_PROVIDERS as readonly string[]).includes(String(value))
    ? (value as MotivationProvider)
    : "other";
}

function mapTags(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((tag): tag is string => typeof tag === "string").map((tag) => tag.toLowerCase());
}

export function mapMotivationItem(raw: unknown): MotivationItem {
  const row = (raw ?? {}) as Record<string, unknown>;
  return {
    id: typeof row.id === "string" ? row.id : "",
    title: typeof row.title === "string" && row.title.trim() ? row.title : "Motivation",
    url: toNullableString(row.url),
    storagePath: toNullableString(row.storagePath),
    kind: mapKind(row.kind),
    provider: mapProvider(row.provider),
    note: toNullableString(row.note),
    tags: mapTags(row.tags),
    pinned: row.pinned === true,
    viewCount: toNumber(row.viewCount),
    lastViewedAtMs: toNullableNumber(row.lastViewedAtMs),
    createdAtMs: toNumber(row.createdAtMs),
  };
}

export function mapMotivationStats(raw: unknown): MotivationStats {
  const row = (raw ?? {}) as Record<string, unknown>;
  return {
    total: toNumber(row.total),
    videos: toNumber(row.videos),
    images: toNumber(row.images),
    links: toNumber(row.links),
    pinned: toNumber(row.pinned),
    views: toNumber(row.views),
    lastViewedAtMs: toNullableNumber(row.lastViewedAtMs),
    tags: mapTags(row.tags),
  };
}

export function mapMotivationSnapshot(raw: unknown): MotivationSnapshot {
  const row = (raw ?? {}) as Record<string, unknown>;
  const items = Array.isArray(row.items) ? row.items : [];
  return {
    items: items.map(mapMotivationItem),
    stats: row.stats ? mapMotivationStats(row.stats) : { ...EMPTY_MOTIVATION_STATS, tags: [] },
  };
}

/** Postgres text[] literal for the PGlite branch (array params would be implicit). */
function toPgTextArray(values: string[]): string {
  const escaped = values.map((value) => `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`);
  return `{${escaped.join(",")}}`;
}

/**
 * Same dual-mode shape as the reward shop: hosted Supabase calls the RPC by
 * name, the bundled PGlite database runs it with positional parameters.
 */
async function callRpc(
  rpc: string,
  args: Record<string, unknown>,
  sql: string,
  params: unknown[],
  request?: Request,
): Promise<unknown> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    return unwrapSupabase(await ctx.supabase.rpc(rpc, args));
  }
  return withUser(async (db) => {
    const result = await db.query<{ result: unknown }>(`select public.${sql} as result`, params);
    return result.rows[0]?.result;
  });
}

async function readSnapshot(request?: Request, options?: MotivationQuery): Promise<MotivationSnapshot> {
  const args = {
    p_kind: options?.kind ?? null,
    p_tag: options?.tag ?? null,
    p_query: options?.query ?? null,
  };
  const raw = await callRpc(
    "rpc_motivation_get",
    args,
    "rpc_motivation_get($1, $2, $3)",
    [args.p_kind, args.p_tag, args.p_query],
    request,
  );
  return mapMotivationSnapshot(raw);
}

export interface MotivationQuery {
  kind?: MotivationKind | null;
  tag?: string | null;
  query?: string | null;
}

export async function getMotivationStation(
  options?: MotivationQuery,
  request?: Request,
): Promise<MotivationSnapshot> {
  try {
    return await readSnapshot(request, options);
  } catch (error) {
    throw mapMotivationError(error);
  }
}

export interface UpsertMotivationInput {
  id?: string | null;
  title: string;
  url?: string | null;
  storagePath?: string | null;
  kind?: MotivationKind | null;
  provider?: MotivationProvider | null;
  note?: string | null;
  tags?: string[] | null;
  pinned?: boolean | null;
}

export async function upsertMotivationItem(
  input: UpsertMotivationInput,
  request?: Request,
): Promise<{ snapshot: MotivationSnapshot; item: MotivationItem }> {
  try {
    const tags = (input.tags ?? []).map((tag) => String(tag).trim().toLowerCase()).filter(Boolean);
    const args = {
      p_id: input.id ?? null,
      p_title: input.title,
      p_url: input.url ?? null,
      p_kind: input.kind ?? null,
      p_provider: input.provider ?? null,
      p_note: input.note ?? null,
      p_tags: tags,
      p_pinned: input.pinned ?? null,
      p_storage_path: input.storagePath ?? null,
    };
    const raw = await callRpc(
      "rpc_motivation_upsert_item",
      args,
      "rpc_motivation_upsert_item($1, $2, $3, $4, $5, $6, $7::text[], $8, $9)",
      [
        args.p_id,
        args.p_title,
        args.p_url,
        args.p_kind,
        args.p_provider,
        args.p_note,
        toPgTextArray(tags),
        args.p_pinned,
        args.p_storage_path,
      ],
      request,
    );
    return { item: mapMotivationItem(raw), snapshot: await readSnapshot(request) };
  } catch (error) {
    throw mapMotivationError(error);
  }
}

export async function archiveMotivationItem(
  id: string,
  archived: boolean,
  request?: Request,
): Promise<MotivationSnapshot> {
  try {
    await callRpc(
      "rpc_motivation_archive_item",
      { p_id: id, p_archived: archived },
      "rpc_motivation_archive_item($1, $2)",
      [id, archived],
      request,
    );
    return await readSnapshot(request);
  } catch (error) {
    throw mapMotivationError(error);
  }
}

export async function setMotivationPinned(
  id: string,
  pinned: boolean,
  request?: Request,
): Promise<MotivationSnapshot> {
  try {
    await callRpc(
      "rpc_motivation_set_pinned",
      { p_id: id, p_pinned: pinned },
      "rpc_motivation_set_pinned($1, $2)",
      [id, pinned],
      request,
    );
    return await readSnapshot(request);
  } catch (error) {
    throw mapMotivationError(error);
  }
}

export async function markMotivationViewed(
  id: string,
  request?: Request,
): Promise<{ viewCount: number; lastViewedAtMs: number | null; snapshot: MotivationSnapshot }> {
  try {
    const raw = await callRpc(
      "rpc_motivation_mark_viewed",
      { p_id: id },
      "rpc_motivation_mark_viewed($1)",
      [id],
      request,
    );
    const row = (raw ?? {}) as Record<string, unknown>;
    return {
      viewCount: toNumber(row.viewCount),
      lastViewedAtMs: toNullableNumber(row.lastViewedAtMs),
      snapshot: await readSnapshot(request),
    };
  } catch (error) {
    throw mapMotivationError(error);
  }
}

export async function randomMotivationItem(
  kind?: MotivationKind | null,
  request?: Request,
): Promise<MotivationItem | null> {
  try {
    const raw = await callRpc(
      "rpc_motivation_random",
      { p_kind: kind ?? null },
      "rpc_motivation_random($1)",
      [kind ?? null],
      request,
    );
    if (!raw || typeof raw !== "object") return null;
    return mapMotivationItem(raw);
  } catch (error) {
    throw mapMotivationError(error);
  }
}

export async function getMotivationNudge(request?: Request): Promise<MotivationNudge> {
  try {
    const raw = await callRpc("rpc_motivation_nudge", {}, "rpc_motivation_nudge()", [], request);
    const row = (raw ?? {}) as Record<string, unknown>;
    return {
      item: row.item && typeof row.item === "object" ? mapMotivationItem(row.item) : null,
      shownToday: row.shownToday === true,
      nudgeEnabled: row.nudgeEnabled !== false,
    };
  } catch (error) {
    throw mapMotivationError(error);
  }
}

export async function setMotivationNudge(
  enabled: boolean,
  request?: Request,
): Promise<{ nudgeEnabled: boolean; snapshot: MotivationSnapshot }> {
  try {
    const raw = await callRpc(
      "rpc_motivation_set_nudge",
      { p_enabled: enabled },
      "rpc_motivation_set_nudge($1)",
      [enabled],
      request,
    );
    const row = (raw ?? {}) as Record<string, unknown>;
    return {
      nudgeEnabled: row.nudgeEnabled !== false,
      snapshot: await readSnapshot(request),
    };
  } catch (error) {
    throw mapMotivationError(error);
  }
}
