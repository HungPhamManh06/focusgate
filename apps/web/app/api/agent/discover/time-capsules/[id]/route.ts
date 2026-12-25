import { discoverNoContent, withDiscoverAuth } from "@/lib/api/agent-discover-route";
import { deleteTimeCapsule } from "@/lib/data/time-capsules";

export const dynamic = "force-dynamic";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return withDiscoverAuth(
    request,
    async () => {
      await deleteTimeCapsule(id, request);
      return discoverNoContent();
    },
    (code) => (code === "time_capsule_not_found" ? 404 : 400),
  );
}
