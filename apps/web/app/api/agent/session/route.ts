import { NextResponse } from "next/server";
import { LOCAL_USER_ID } from "@/lib/db";
import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      accessToken: "local-dev-token",
      refreshToken: null,
      userId: LOCAL_USER_ID,
      email: "local@focusgate.dev",
    });
  }

  const supabase = await createSupabaseServerClient();
  const [
    {
      data: { user },
      error: userError,
    },
    {
      data: { session },
      error: sessionError,
    },
  ] = await Promise.all([supabase.auth.getUser(), supabase.auth.getSession()]);

  if (userError || !user || sessionError || !session) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  return NextResponse.json({
    accessToken: session.access_token,
    refreshToken: session.refresh_token ?? null,
    userId: user.id,
    email: user.email ?? null,
  });
}
