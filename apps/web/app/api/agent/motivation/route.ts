import { NextResponse } from "next/server";
import { MotivationError, getMotivationStation } from "@/lib/data/motivation";
import { MOTIVATION_KINDS, type MotivationKind } from "@/lib/domain/motivation-station";
import { isAuthorizedApiRequest } from "@/lib/supabase/api-auth";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

/** Snapshot for Android: `?kind=video&tag=focus&q=...` are all optional. */
export async function GET(request: Request) {
  if (!(await isAuthorizedApiRequest(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  }

  const url = new URL(request.url);
  const rawKind = url.searchParams.get("kind");
  const kind =
    rawKind && (MOTIVATION_KINDS as readonly string[]).includes(rawKind)
      ? (rawKind as MotivationKind)
      : null;
  const tag = url.searchParams.get("tag");
  const query = url.searchParams.get("q");

  try {
    const snapshot = await getMotivationStation(
      { kind, tag: tag || null, query: query || null },
      request,
    );
    return NextResponse.json(snapshot, { headers: NO_STORE_HEADERS });
  } catch (error) {
    const code = error instanceof MotivationError ? error.code : "unknown";
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Motivation request failed", code },
      { status: code === "unauthorized" ? 401 : 400, headers: NO_STORE_HEADERS },
    );
  }
}
