import { NextResponse } from "next/server";
import { friendlyDbError } from "@/lib/data/errors";
import {
  getActiveSession,
  getAdaptiveFocusHistory,
  getFocusCandidates,
  getRecentSessions,
  getTodayFocusSummary,
  getTodaySessions,
} from "@/lib/data/focus";
import {
  computeAgentFocusTiming,
  parseFocusOverviewDaysQuery,
} from "@/lib/domain/agent-focus-schemas";
import { isAuthorizedApiRequest } from "@/lib/supabase/api-auth";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

const RECENT_SESSIONS_LIMIT = 10;
const TODAY_SESSIONS_LIMIT = 20;

export async function GET(request: Request) {
  if (!(await isAuthorizedApiRequest(request))) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const days = parseFocusOverviewDaysQuery(
      new URL(request.url).searchParams.get("days"),
    );
    const [
      activeSession,
      todaySummary,
      recentSessions,
      sessionsToday,
      adaptiveHistory,
      candidates,
    ] = await Promise.all([
      getActiveSession(request),
      getTodayFocusSummary(request),
      getRecentSessions(RECENT_SESSIONS_LIMIT, request),
      getTodaySessions(TODAY_SESSIONS_LIMIT, request),
      getAdaptiveFocusHistory({ days }, request),
      getFocusCandidates(request),
    ]);

    const active = activeSession
      ? { ...activeSession, ...computeAgentFocusTiming(activeSession) }
      : null;

    return NextResponse.json(
      {
        active,
        todaySummary,
        recentSessions,
        sessionsToday,
        adaptiveHistory,
        candidates,
        days,
      },
      { headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    return NextResponse.json(
      { error: friendlyDbError(error) },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }
}
