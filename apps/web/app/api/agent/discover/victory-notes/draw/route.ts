import { runDiscoverRoute } from "@/lib/api/agent-discover-route";
import { drawVictoryNote } from "@/lib/data/victory-jar";

export const dynamic = "force-dynamic";

/**
 * Draws a random victory note (the database bumps its draw counter).
 * Returns `{ note: null }` when the jar is empty.
 */
export async function POST(request: Request) {
  return runDiscoverRoute(request, async () => ({ note: await drawVictoryNote(request) }));
}
