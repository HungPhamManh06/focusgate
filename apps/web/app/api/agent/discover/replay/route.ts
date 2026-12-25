import { discoverError, runDiscoverRoute } from "@/lib/api/agent-discover-route";
import { getFocusReplay } from "@/lib/data/focus-replay";
import type { ReplayPeriodDays } from "@/lib/domain/focus-replay";

export const dynamic = "force-dynamic";

/**
 * Focus Replay summary for the Android client.
 * `GET /api/agent/discover/replay?days=7|30` (defaults to 7).
 */
export async function GET(request: Request) {
  const rawDays = new URL(request.url).searchParams.get("days");
  if (rawDays !== null && rawDays !== "7" && rawDays !== "30") {
    return discoverError("invalid_period", 400);
  }
  const period: ReplayPeriodDays = rawDays === "30" ? 30 : 7;
  return runDiscoverRoute(request, () => getFocusReplay(period, request));
}
