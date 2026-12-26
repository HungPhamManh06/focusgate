import { NextResponse } from "next/server";
import { friendlyDbError } from "@/lib/data/errors";
import { getStatistics } from "@/lib/data/stats";
import { getV2Settings } from "@/lib/data/v2-settings";
import {
  AGENT_STATS_NO_STORE_HEADERS,
  parseStatisticsRange,
  shapeStatisticsForMobile,
} from "@/lib/domain/agent-stats-api";
import { isAuthorizedApiRequest } from "@/lib/supabase/api-auth";

export const dynamic = "force-dynamic";

/**
 * `GET /api/agent/statistics?range=7|30|90` (default 30)
 * Returns the full `getStatistics()` result plus the discipline score, 7-day
 * comparison and bounded 28-day heatmap used by the mobile Statistics tab.
 */
export async function GET(request: Request) {
  if (!(await isAuthorizedApiRequest(request))) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: AGENT_STATS_NO_STORE_HEADERS },
    );
  }

  const parsedRange = parseStatisticsRange(new URL(request.url).searchParams.get("range"));
  if (!parsedRange.ok) {
    return NextResponse.json(
      { error: parsedRange.error },
      { status: 400, headers: AGENT_STATS_NO_STORE_HEADERS },
    );
  }

  try {
    const settings = await getV2Settings(request).catch(() => null);
    const locale = settings?.language ?? "en";
    const stats = await getStatistics(parsedRange.range, locale, request);
    const shaped = shapeStatisticsForMobile(stats);
    return NextResponse.json(shaped, { headers: AGENT_STATS_NO_STORE_HEADERS });
  } catch (error) {
    return NextResponse.json(
      { error: friendlyDbError(error) },
      { status: 500, headers: AGENT_STATS_NO_STORE_HEADERS },
    );
  }
}
