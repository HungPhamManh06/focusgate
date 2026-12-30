/**
 * Internal header used to pass the user verified by middleware to Server Components.
 * Middleware strips any incoming value before setting it, so clients cannot forge it.
 */
export const FG_AUTH_USER_HEADER = "x-fg-auth-user";

export interface AuthSessionUser {
  id: string;
  email?: string;
  user_metadata: Record<string, unknown>;
}

export function encodeAuthUserHeader(user: {
  id: string;
  email?: string | null;
  user_metadata?: Record<string, unknown> | null;
}): string {
  const displayName = user.user_metadata?.display_name;
  return encodeURIComponent(
    JSON.stringify({
      id: user.id,
      email: user.email ?? null,
      displayName: typeof displayName === "string" ? displayName : null,
    }),
  );
}

export function decodeAuthUserHeader(raw: string | null): AuthSessionUser | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(decodeURIComponent(raw));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const { id, email, displayName } = parsed as {
      id?: unknown;
      email?: unknown;
      displayName?: unknown;
    };
    if (typeof id !== "string" || !id) return null;
    if (email !== undefined && email !== null && typeof email !== "string") return null;
    if (displayName !== undefined && displayName !== null && typeof displayName !== "string") return null;
    return {
      id,
      email: typeof email === "string" ? email : undefined,
      user_metadata:
        typeof displayName === "string" ? { display_name: displayName } : {},
    };
  } catch {
    return null;
  }
}
