import { NextResponse } from "next/server";
import { z } from "zod";
import {
  MotivationStorageError,
  createMotivationFileUrl,
  motivationStorageEnabled,
} from "@/lib/data/motivation-storage";
import { isAuthorizedApiRequest } from "@/lib/supabase/api-auth";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

const bodySchema = z.object({
  path: z.string().trim().min(1).max(260),
  expiresIn: z.number().int().min(60).max(86_400).optional(),
});

/** Signed download URL for one uploaded image (private bucket, own folder only). */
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
      { error: parsed.error.issues[0]?.message ?? "Invalid payload", code: "invalid_path" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const url = await createMotivationFileUrl(parsed.data.path, request, parsed.data.expiresIn ?? 3600);
    return NextResponse.json({ url }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    const code = error instanceof MotivationStorageError ? error.code : "unknown";
    const status = code === "unauthorized" ? 401 : code === "storage_unavailable" ? 503 : 400;
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Signed URL failed",
        code,
      },
      { status, headers: NO_STORE_HEADERS },
    );
  }
}
