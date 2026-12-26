import { NextResponse } from "next/server";
import { getFocusGhostSnapshot } from "@/lib/data/focus-ghost";
import { friendlyDbError } from "@/lib/data/errors";
import { isAuthorizedApiRequest } from "@/lib/supabase/api-auth";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

/**
 * `GET /api/agent/focus-ghost?locale=en|vi` — Today's Focus Ghost targets for
 * native clients. Request-scoped so bearer auth resolves the caller's history.
 */
export async function GET(request: Request) {
  if (!(await isAuthorizedApiRequest(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  }

  const localeParam = new URL(request.url).searchParams.get("locale");
  if (localeParam !== null && localeParam !== "en" && localeParam !== "vi") {
    return NextResponse.json(
      { error: "locale must be en or vi" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }
  const locale: "en" | "vi" = localeParam === "vi" ? "vi" : "en";

  try {
    const snapshot = await getFocusGhostSnapshot(locale, request);
    return NextResponse.json(snapshot, { headers: NO_STORE_HEADERS });
  } catch (error) {
    const message = friendlyDbError(error);
    const status = /unauthor/i.test(message) ? 401 : 400;
    return NextResponse.json({ error: message }, { status, headers: NO_STORE_HEADERS });
  }
}
