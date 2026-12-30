import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { parseSupabasePublicEnv } from "@/lib/env";
import { encodeAuthUserHeader, FG_AUTH_USER_HEADER } from "./auth-headers";

const PUBLIC_PATHS = ["/login", "/welcome", "/auth/callback", "/auth/signout", "/api"];

function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export async function updateSession(request: NextRequest) {
  const env = parseSupabasePublicEnv({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });

  // In local PGlite dev mode (no Supabase env configured), allow all app routes.
  if (!env) {
    return NextResponse.next({ request });
  }

  const refreshedCookies: Array<{ name: string; value: string; options: Parameters<NextResponse["cookies"]["set"]>[2] }> = [];

  const supabase = createServerClient(env.url, env.anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        refreshedCookies.push(...cookiesToSet);
      },
    },
  });

  // Single auth verification per request: Server Components read the forwarded user
  // header instead of calling supabase.auth.getUser() again.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Never trust client-supplied copies of the internal auth header.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete(FG_AUTH_USER_HEADER);
  if (user) requestHeaders.set(FG_AUTH_USER_HEADER, encodeAuthUserHeader(user));

  // request.cookies.set() above already updates the cookie header in request.headers,
  // so the refreshed session token stays visible to downstream Server Components.
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  for (const { name, value, options } of refreshedCookies) {
    response.cookies.set(name, value, options);
  }

  const { pathname, search } = request.nextUrl;

  if (!user && !isPublicPath(pathname)) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    const nextPath = `${pathname}${search}`;
    if (nextPath && nextPath !== "/") {
      loginUrl.searchParams.set("next", nextPath);
    }
    return NextResponse.redirect(loginUrl);
  }

  if (user && pathname === "/login") {
    const homeUrl = request.nextUrl.clone();
    homeUrl.pathname = "/";
    homeUrl.search = "";
    return NextResponse.redirect(homeUrl);
  }

  return response;
}
