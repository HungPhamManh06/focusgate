import { z } from "zod";
import {
  normalizeRankHistoryLimit,
} from "../data/rank-local.ts";

/**
 * Pure request/query parsers for the bearer-auth Rank extra endpoints
 * (`/api/agent/rank/{achievements,history,equip,recap}`).
 *
 * Kept free of server-only imports so the Node test runner can exercise the
 * validation matrix directly.
 */

export const rankEquipBodySchema = z.object({
  slot: z.enum(["badge", "title"]),
  unlockId: z.string().uuid().nullable(),
});

export type RankEquipBody = z.infer<typeof rankEquipBodySchema>;

export type RankHistoryQueryResult =
  | { ok: true; limit: number; cursor: string | null }
  | { ok: false; error: string };

/**
 * Normalizes `GET /api/agent/rank/history?cursor=&limit=`.
 * `limit` is clamped to 1..50 (default 20) exactly like the data layer;
 * `cursor` is passed through untouched (the data layer rejects malformed
 * cursors with a 400-mapped error).
 */
export function parseRankHistoryQuery(
  params: Pick<URLSearchParams, "get"> | null | undefined,
): RankHistoryQueryResult {
  const rawLimit = params?.get("limit");
  let numericLimit: number | undefined;
  if (rawLimit !== null && rawLimit !== undefined && rawLimit.trim() !== "") {
    const parsed = Number(rawLimit);
    if (Number.isFinite(parsed)) numericLimit = parsed;
  }
  const limit = normalizeRankHistoryLimit(numericLimit);

  const rawCursor = params?.get("cursor");
  const cursor =
    rawCursor !== null && rawCursor !== undefined && rawCursor.trim() !== ""
      ? rawCursor.trim()
      : null;

  return { ok: true, limit, cursor };
}

export const AGENT_RANK_NO_STORE_HEADERS: Record<string, string> = {
  "Cache-Control": "no-store, max-age=0",
};
