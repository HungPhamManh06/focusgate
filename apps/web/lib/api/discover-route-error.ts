import { classifyLoadError } from "../domain/load-error.ts";

/**
 * Error codes that can come from the data layer (RPC messages). Input
 * validation codes (`body_too_short`, `date_in_past`, ...) are returned by the
 * routes themselves, so they are not matched here.
 */
const DATA_ERROR_TOKENS = [
  "invalid_unlock_kind",
  "invalid_unlock_date",
  "invalid_unlock_condition",
  "invalid_focus_target",
  "time_capsule_locked",
  "time_capsule_not_found",
  "invalid_victory_note_body",
  "victory_note_not_found",
] as const;

function isDiscoverUnavailableError(error: unknown): boolean {
  if (typeof error === "object" && error !== null) {
    const record = error as { name?: unknown; code?: unknown; message?: unknown };
    if (record.name === "DiscoverUnavailableError" || record.code === "discover_sync_unavailable") {
      return true;
    }
    const message = typeof record.message === "string" ? record.message : "";
    const classification = classifyLoadError(error);
    if (classification.category === "schema_mismatch") return true;
    return (
      /time_capsules|victory_jar_entries|rpc_(?:create|list|open|delete)_time_capsule|rpc_(?:add|list|draw|toggle|delete)_victory/i.test(
        message,
      ) &&
      /does not exist|could not find|schema cache|undefined function/i.test(message)
    );
  }
  return false;
}

export function discoverRouteErrorCode(error: unknown): string {
  if (isDiscoverUnavailableError(error)) return "discover_sync_unavailable";
  const raw = error instanceof Error ? error.message : String(error ?? "");
  if (/not_authenticated|permission denied/i.test(raw)) return "unauthorized";
  for (const token of DATA_ERROR_TOKENS) {
    if (raw.includes(token)) return token;
  }
  return "generic";
}
