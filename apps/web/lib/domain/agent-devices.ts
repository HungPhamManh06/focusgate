import { z } from "zod";

/**
 * Pure schemas/helpers for the native Devices + block-rule management endpoints.
 * No server-only imports so the validation contracts can be unit tested in Node.
 */

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const AGENT_DEVICE_NAME_MAX = 80;
export const AGENT_BLOCK_RULE_ID_MAX = 64;

export function isValidUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

/** `PATCH /api/agent/devices/[id]` body. Strict: no extra fields (e.g. ownership/status). */
export const agentRenameDeviceSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Give the device a name.")
      .max(AGENT_DEVICE_NAME_MAX, `Keep the device name under ${AGENT_DEVICE_NAME_MAX} characters.`),
  })
  .strict();

/** `PATCH /api/agent/rules/[id]` body. Only enable/disable is supported remotely. */
export const agentBlockRulePatchSchema = z
  .object({
    isEnabled: z.boolean(),
  })
  .strict();

/**
 * Maps data-layer errors for unknown / non-owned device or rule ids to a 404
 * instead of a generic 400. Ownership is always enforced in the data layer.
 */
export function isNotFoundError(error: unknown): boolean {
  const raw = error instanceof Error ? error.message : String(error ?? "");
  const message = raw.toLowerCase();
  return (
    message.includes("not found") ||
    message.includes("unknown device") ||
    message.includes("unknown rule") ||
    message.includes("no rows")
  );
}

export type AgentRenameDeviceInput = z.infer<typeof agentRenameDeviceSchema>;
export type AgentBlockRulePatchInput = z.infer<typeof agentBlockRulePatchSchema>;
