import { discoverJson, runDiscoverRoute } from "@/lib/api/agent-discover-route";
import { listTimeCapsules } from "@/lib/data/time-capsules";
import { getFocusReplay } from "@/lib/data/focus-replay";
import { listVictoryNotes } from "@/lib/data/victory-jar";

export const dynamic = "force-dynamic";

/** Small summary payload for the Android Discover card. */
export async function GET(request: Request) {
  return runDiscoverRoute(request, async () => {
    const [notes, capsules, replay] = await Promise.all([
      listVictoryNotes(request),
      listTimeCapsules(request),
      getFocusReplay(7, request),
    ]);
    return {
      victoryNotes: notes.length,
      timeCapsules: capsules.length,
      replayHasActivity: replay.summary.hasActivity,
    };
  });
}
