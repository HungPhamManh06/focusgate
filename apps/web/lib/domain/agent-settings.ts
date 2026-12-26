import { z } from "zod";

/**
 * Pure contracts for the native Settings endpoint.
 *
 * The native app only receives/updates a curated safe subset of V2Settings.
 * Sensitive integration credentials (telegramChatId, discordWebhookUrl,
 * calendarIcsUrl) and server-derived reward state (frozenDates,
 * unlockPassUntil, earnedMinutesBalance, streakFreezeCount) are never writable
 * through this endpoint. Read-only balances may be read, never patched.
 */

export const GATE_THEME_IDS = ["stone", "bronze", "obsidian", "emerald", "gold"] as const;
export type GateThemeId = (typeof GATE_THEME_IDS)[number];

export const AGENT_SETTINGS_GOAL_MAX = 1440;
export const AGENT_SETTINGS_STEPS_MAX = 100_000;
export const AGENT_SETTINGS_DISPLAY_NAME_MAX = 80;

export interface NativeSettingsSource {
  earnedMinutesBalance: number;
  streakFreezeCount: number;
  unlockPassUntil: string | null;
  language: "en" | "vi";
  dailyFocusGoalMinutes: number;
  dailyStepsGoal: number;
  dailySleepGoalHours: number;
  targetWeightKg: number | null;
  strictModeEnabled: boolean;
  bedtimeEnabled: boolean;
  displayName: string | null;
  gateTheme: GateThemeId;
  onboardingCompleted: boolean;
  allowedApps: string[];
  blockedDomains: string[];
}

export interface NativeProfileSummary {
  email: string | null;
  displayName: string | null;
  timezone: string;
}

export interface NativeSettings extends NativeSettingsSource {
  timezone: string;
}

export interface NativeSettingsResponse extends NativeSettings {
  profile: { email: string | null; displayName: string | null };
}

/** Fields exposed by GET /api/agent/settings (safe subset; excludes integration secrets). */
export const NATIVE_SETTINGS_SAFE_KEYS = [
  "earnedMinutesBalance",
  "streakFreezeCount",
  "unlockPassUntil",
  "language",
  "dailyFocusGoalMinutes",
  "dailyStepsGoal",
  "dailySleepGoalHours",
  "targetWeightKg",
  "strictModeEnabled",
  "bedtimeEnabled",
  "displayName",
  "gateTheme",
  "onboardingCompleted",
  "allowedApps",
  "blockedDomains",
  "timezone",
] as const;

/** Fields accepted by PATCH /api/agent/settings (user-editable only). */
export const NATIVE_SETTINGS_PATCHABLE_KEYS = [
  "language",
  "dailyFocusGoalMinutes",
  "dailyStepsGoal",
  "dailySleepGoalHours",
  "targetWeightKg",
  "strictModeEnabled",
  "bedtimeEnabled",
  "displayName",
  "gateTheme",
  "onboardingCompleted",
  "allowedApps",
  "blockedDomains",
  "timezone",
] as const;

export function isValidIanaTimezone(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

// Focus-minutes goal is bounded 1..1440. Steps use a realistic upper bound
// (default is 8000, so 1440 would make the default invalid); sleep is hours.
const focusGoalSchema = z
  .number()
  .int("Goals must be whole numbers.")
  .min(1, "Goals must be at least 1.")
  .max(AGENT_SETTINGS_GOAL_MAX, `Goals must be at most ${AGENT_SETTINGS_GOAL_MAX}.`);
const stepsGoalSchema = z
  .number()
  .int("Goals must be whole numbers.")
  .min(1, "Goals must be at least 1.")
  .max(AGENT_SETTINGS_STEPS_MAX, `Steps goal must be at most ${AGENT_SETTINGS_STEPS_MAX}.`);

/**
 * `PATCH /api/agent/settings` body. Strict: unknown keys (including secrets and
 * read-only balances) are rejected with 400 rather than silently ignored.
 */
export const agentSettingsPatchSchema = z
  .object({
    language: z.enum(["en", "vi"]).optional(),
    dailyFocusGoalMinutes: focusGoalSchema.optional(),
    dailyStepsGoal: stepsGoalSchema.optional(),
    dailySleepGoalHours: z.number().min(1).max(24).optional(),
    targetWeightKg: z.number().min(1).max(500).nullable().optional(),
    strictModeEnabled: z.boolean().optional(),
    bedtimeEnabled: z.boolean().optional(),
    displayName: z
      .string()
      .trim()
      .min(1, "Display name cannot be empty.")
      .max(AGENT_SETTINGS_DISPLAY_NAME_MAX)
      .nullable()
      .optional(),
    gateTheme: z.enum(GATE_THEME_IDS).optional(),
    onboardingCompleted: z.boolean().optional(),
    allowedApps: z.array(z.string().trim().min(1).max(180)).max(200).optional(),
    blockedDomains: z.array(z.string().trim().min(1).max(253)).max(200).optional(),
    timezone: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .refine(isValidIanaTimezone, "Invalid IANA timezone.")
      .optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "Provide at least one setting to update.",
  });

export type AgentSettingsPatch = z.infer<typeof agentSettingsPatchSchema>;

export function pickNativeSettings(source: NativeSettingsSource): NativeSettingsSource {
  const safe: NativeSettingsSource = {
    earnedMinutesBalance: source.earnedMinutesBalance,
    streakFreezeCount: source.streakFreezeCount,
    unlockPassUntil: source.unlockPassUntil,
    language: source.language,
    dailyFocusGoalMinutes: source.dailyFocusGoalMinutes,
    dailyStepsGoal: source.dailyStepsGoal,
    dailySleepGoalHours: source.dailySleepGoalHours,
    targetWeightKg: source.targetWeightKg,
    strictModeEnabled: source.strictModeEnabled,
    bedtimeEnabled: source.bedtimeEnabled,
    displayName: source.displayName,
    gateTheme: source.gateTheme,
    onboardingCompleted: source.onboardingCompleted,
    allowedApps: source.allowedApps,
    blockedDomains: source.blockedDomains,
  };
  return safe;
}

export function buildNativeSettingsResponse(
  source: NativeSettingsSource,
  profile: NativeProfileSummary,
): NativeSettingsResponse {
  return {
    ...pickNativeSettings(source),
    timezone: profile.timezone,
    profile: {
      email: profile.email,
      displayName: profile.displayName ?? source.displayName,
    },
  };
}
