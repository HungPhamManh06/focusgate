import { z } from "zod";
import {
  discoverError,
  discoverJson,
  readDiscoverBody,
  runDiscoverRoute,
  withDiscoverAuth,
} from "@/lib/api/agent-discover-route";
import { addVictoryNote, listVictoryNotes } from "@/lib/data/victory-jar";
import { validateVictoryNoteBody } from "@/lib/domain/victory-jar";

export const dynamic = "force-dynamic";

/** Victory Jar notes collection for the Android client. */
export async function GET(request: Request) {
  return runDiscoverRoute(request, async () => ({ notes: await listVictoryNotes(request) }));
}

const createSchema = z.object({ body: z.string() });

export async function POST(request: Request) {
  return withDiscoverAuth(request, async () => {
    const parsed = createSchema.safeParse(await readDiscoverBody(request));
    const validated = parsed.success ? validateVictoryNoteBody(parsed.data.body) : null;
    if (!validated || !validated.ok) return discoverError("invalid_victory_note_body", 400);
    return discoverJson(await addVictoryNote(validated.body, request), 201);
  });
}
