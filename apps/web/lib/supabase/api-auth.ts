import "server-only";

import { isSupabaseConfigured } from "@/lib/env";
import { parseAuthorizationHeader } from "@/lib/domain/rank-native-api";
import { createSupabaseServerClient } from "./server";

export { parseAuthorizationHeader };

export async function isAuthorizedApiRequest(request: Request): Promise<boolean> {
  const auth = parseAuthorizationHeader(request);
  // Never fall back to session cookies when an Authorization header was supplied.
  if (auth.present && !auth.token) {
    return false;
  }

  if (!isSupabaseConfigured()) return true;

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = auth.present ? await supabase.auth.getUser(auth.token!) : await supabase.auth.getUser();

  return Boolean(user);
}
