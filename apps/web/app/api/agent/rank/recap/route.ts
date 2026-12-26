import { NextResponse } from "next/server";
import { friendlyDbError } from "@/lib/data/errors";
import { getRankSeasonRecaps } from "@/lib/data/rank-recap";
import { AGENT_RANK_NO_STORE_HEADERS } from "@/lib/domain/agent-rank-api";
import { isAuthorizedApiRequest } from "@/lib/supabase/api-auth";

export const dynamic = "force-dynamic";

/** `GET /api/agent/rank/recap` — season recaps + equipped season frame. */
export async function GET(request: Request) {
  if (!(await isAuthorizedApiRequest(request))) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: AGENT_RANK_NO_STORE_HEADERS },
    );
  }

  try {
    const overview = await getRankSeasonRecaps(request);
    return NextResponse.json(overview, { headers: AGENT_RANK_NO_STORE_HEADERS });
  } catch (error) {
    return NextResponse.json(
      { error: friendlyDbError(error) },
      { status: 500, headers: AGENT_RANK_NO_STORE_HEADERS },
    );
  }
}
