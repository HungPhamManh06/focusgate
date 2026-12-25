import { discoverJson, withDiscoverAuth } from "@/lib/api/agent-discover-route";
import { openTimeCapsule } from "@/lib/data/time-capsules";

export const dynamic = "force-dynamic";

/**
 * Opens one time capsule and returns its body. Sealed letters answer 409 and
 * letters that are not the caller's answer 404; opened letters return again.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return withDiscoverAuth(
    request,
    async () => discoverJson(await openTimeCapsule(id, request)),
    (code) =>
      code === "time_capsule_locked" ? 409 : code === "time_capsule_not_found" ? 404 : 400,
  );
}
