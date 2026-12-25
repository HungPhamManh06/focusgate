import { z } from "zod";
import {
  discoverError,
  discoverJson,
  discoverNoContent,
  readDiscoverBody,
  withDiscoverAuth,
} from "@/lib/api/agent-discover-route";
import { deleteVictoryNote, listVictoryNotes, toggleVictoryPin } from "@/lib/data/victory-jar";

export const dynamic = "force-dynamic";

const patchSchema = z.object({ isPinned: z.boolean() });

const noteNotFoundStatus = (code: string) => (code === "victory_note_not_found" ? 404 : 400);

/**
 * Partial update for one victory note. Only the pinned flag is mutable; the
 * response is idempotent (no toggle when the value already matches).
 */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return withDiscoverAuth(request, async () => {
    const parsed = patchSchema.safeParse(await readDiscoverBody(request));
    if (!parsed.success) return discoverError("generic", 400);
    const notes = await listVictoryNotes(request);
    const existing = notes.find((note) => note.id === id);
    if (!existing) return discoverError("victory_note_not_found", 404);
    if (existing.isPinned === parsed.data.isPinned) return discoverJson(existing);
    return discoverJson(await toggleVictoryPin(id, request));
  }, noteNotFoundStatus);
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return withDiscoverAuth(
    request,
    async () => {
      await deleteVictoryNote(id, request);
      return discoverNoContent();
    },
    noteNotFoundStatus,
  );
}
