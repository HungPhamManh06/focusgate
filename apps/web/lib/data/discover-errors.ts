import "server-only";

import { classifyLoadError } from "@/lib/domain/load-error";

/**
 * Thrown when the Discover tables/RPCs are not present yet (for example when
 * the hosted Supabase database has not received migrations 0047/0048). Pages
 * render a calm "waiting for sync" state instead of crashing.
 */
export class DiscoverUnavailableError extends Error {
  readonly code = "discover_sync_unavailable";
  constructor(message = "Discover data is waiting for database sync.") {
    super(message);
    this.name = "DiscoverUnavailableError";
  }
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null && "message" in error) {
    return String((error as { message?: unknown }).message ?? "");
  }
  return String(error ?? "");
}

export function isDiscoverUnavailableError(error: unknown): boolean {
  if (error instanceof DiscoverUnavailableError) return true;
  const info = classifyLoadError(error);
  if (info.category === "schema_mismatch") return true;
  const message = errorMessage(error);
  return (
    /time_capsules|victory_jar_entries|rpc_(?:create|list|open|delete)_time_capsule|rpc_(?:add|list|draw|toggle|delete)_victory/i.test(
      message,
    ) &&
    /does not exist|could not find|schema cache|undefined function/i.test(message)
  );
}

export function normalizeDiscoverDataError(error: unknown): Error {
  if (error instanceof DiscoverUnavailableError) return error;
  if (isDiscoverUnavailableError(error)) {
    return new DiscoverUnavailableError(errorMessage(error) || "Discover data is waiting for database sync.");
  }
  return error instanceof Error ? error : new Error(errorMessage(error) || "Database request failed.");
}

export function throwDiscoverDataError(error: unknown): never {
  throw normalizeDiscoverDataError(error);
}
