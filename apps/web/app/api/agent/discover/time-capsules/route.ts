import { z } from "zod";
import {
  discoverError,
  discoverJson,
  readDiscoverBody,
  runDiscoverRoute,
  withDiscoverAuth,
} from "@/lib/api/agent-discover-route";
import { createTimeCapsule, listTimeCapsules } from "@/lib/data/time-capsules";
import { validateTimeCapsuleDraft } from "@/lib/domain/time-capsule";

export const dynamic = "force-dynamic";

/** Time capsule status list for the Android client (never returns sealed bodies). */
export async function GET(request: Request) {
  return runDiscoverRoute(request, async () => ({ capsules: await listTimeCapsules(request) }));
}

const createSchema = z.object({
  body: z.string(),
  unlockKind: z.enum(["date", "focus_minutes"]),
  unlockDate: z.string().nullable().optional(),
  targetFocusMinutes: z.number().nullable().optional(),
});

export async function POST(request: Request) {
  return withDiscoverAuth(request, async () => {
    const parsed = createSchema.safeParse(await readDiscoverBody(request));
    if (!parsed.success) return discoverError("invalid_unlock_kind", 400);
    // The database RPC stays authoritative for dates and timezone; UTC today is
    // only the early guard shared with the web form.
    const todayIso = new Date().toISOString().slice(0, 10);
    const validated = validateTimeCapsuleDraft(
      {
        body: parsed.data.body,
        unlockKind: parsed.data.unlockKind,
        unlockDate: parsed.data.unlockDate ?? null,
        targetFocusMinutes: parsed.data.targetFocusMinutes ?? null,
      },
      todayIso,
    );
    if (!validated.ok) return discoverError(validated.code, 400);
    return discoverJson(await createTimeCapsule(validated.value, request), 201);
  });
}
