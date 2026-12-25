import { NextResponse } from "next/server";
import { z } from "zod";
import {
  MotivationStorageError,
  createMotivationUploadTicket,
  motivationStorageEnabled,
} from "@/lib/data/motivation-storage";
import { MOTIVATION_MAX_FILE_BYTES } from "@/lib/domain/motivation-media";
import { isAuthorizedApiRequest } from "@/lib/supabase/api-auth";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

const bodySchema = z.object({
  contentType: z.string().trim().min(3).max(120),
  sizeBytes: z.number().int().positive().max(MOTIVATION_MAX_FILE_BYTES),
});

/**
 * Phase 6: returns a signed upload URL for one image (≤ 5 MB, image/*).
 * The client PUTs the bytes to Storage directly, then saves the card with
 * `storagePath` through `/api/agent/motivation/items`.
 */
export async function POST(request: Request) {
  if (!(await isAuthorizedApiRequest(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  }
  if (!motivationStorageEnabled()) {
    return NextResponse.json(
      { error: "Storage is not configured (local mode)", code: "storage_unavailable" },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400, headers: NO_STORE_HEADERS });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid payload", code: "invalid_type" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const ticket = await createMotivationUploadTicket(parsed.data, request);
    return NextResponse.json(ticket, { headers: NO_STORE_HEADERS });
  } catch (error) {
    const code = error instanceof MotivationStorageError ? error.code : "unknown";
    const status = code === "unauthorized" ? 401 : code === "storage_unavailable" ? 503 : 400;
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Upload ticket failed",
        code,
      },
      { status, headers: NO_STORE_HEADERS },
    );
  }
}
