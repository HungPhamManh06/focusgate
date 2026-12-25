import { NextResponse } from "next/server";
import { discoverRouteErrorCode } from "@/lib/api/discover-route-error";
import { isAuthorizedApiRequest } from "@/lib/supabase/api-auth";

/** Shared helpers for the `/api/agent/discover` routes (bearer-token clients). */

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

export function discoverJson(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export function discoverError(code: string, status = 400): NextResponse {
  return NextResponse.json({ error: code }, { status, headers: NO_STORE_HEADERS });
}

export function discoverNoContent(): NextResponse {
  return new NextResponse(null, { status: 204, headers: NO_STORE_HEADERS });
}

/** Reads a JSON body, or null when the body is missing or not JSON. */
export async function readDiscoverBody(request: Request): Promise<unknown> {
  return request.json().catch(() => null);
}

/**
 * Runs a route handler: auth check, then the handler, then error-code mapping.
 * `statusFor` turns a known error token into its HTTP status (default 400).
 */
export async function withDiscoverAuth(
  request: Request,
  handler: () => Promise<NextResponse>,
  statusFor?: (code: string) => number,
): Promise<NextResponse> {
  if (!(await isAuthorizedApiRequest(request))) return discoverError("Unauthorized", 401);
  try {
    return await handler();
  } catch (error) {
    const code = discoverRouteErrorCode(error);
    return discoverError(code, statusFor ? statusFor(code) : 400);
  }
}

/** Shortcut for simple GET routes that only need a JSON payload. */
export async function runDiscoverRoute(
  request: Request,
  run: () => Promise<unknown>,
  statusFor?: (code: string) => number,
): Promise<NextResponse> {
  return withDiscoverAuth(request, async () => discoverJson(await run()), statusFor);
}
