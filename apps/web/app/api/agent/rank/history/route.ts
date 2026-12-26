import { NextResponse } from "next/server";
import { friendlyDbError } from "@/lib/data/errors";
import { getRankXpHistory } from "@/lib/data/rank";
import {
  AGENT_RANK_NO_STORE_HEADERS,
  parseRankHistoryQuery,
} from "@/lib/domain/agent-rank-api";
import { isAuthorizedApiRequest } from "@/lib/supabase/api-auth";

export const dynamic = "force-dynamic";

/** `GET /api/agent/rank/history?cursor=&limit=` — keyset-paged XP history. */
export async function GET(request: Request) {
  if (!(await isAuthorizedApiRequest(request))) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: AGENT_RANK_NO_STORE_HEADERS },
    );
  }

  const parsed = parseRankHistoryQuery(new URL(request.url).searchParams);
  if (!parsed.ok) {
    return NextResponse.json(
      { error: parsed.error },
      { status: 400, headers: AGENT_RANK_NO_STORE_HEADERS },
    );
  }

  try {
    const page = await getRankXpHistory(
      parsed.limit,
      parsed.cursor,
      request,
    );
    return NextResponse.json(page, { headers: AGENT_RANK_NO_STORE_HEADERS });
  } catch (error) {
    const message = friendlyDbError(error);
    const status = /invalid rank history cursor/i.test(message) ? 400 : 500;
    return NextResponse.json(
      { error: message },
      { status, headers: AGENT_RANK_NO_STORE_HEADERS },
    );
  }
}
