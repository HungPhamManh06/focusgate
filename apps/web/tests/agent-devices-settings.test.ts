import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  AGENT_DEVICE_NAME_MAX,
  agentBlockRulePatchSchema,
  agentRenameDeviceSchema,
  isNotFoundError,
  isValidUuid,
} from "../lib/domain/agent-devices.ts";
import {
  AGENT_SETTINGS_DISPLAY_NAME_MAX,
  AGENT_SETTINGS_GOAL_MAX,
  NATIVE_SETTINGS_PATCHABLE_KEYS,
  NATIVE_SETTINGS_SAFE_KEYS,
  agentSettingsPatchSchema,
  buildNativeSettingsResponse,
  isValidIanaTimezone,
  pickNativeSettings,
  type NativeSettingsSource,
} from "../lib/domain/agent-settings.ts";

describe("agent devices helpers", () => {
  it("validates UUID path ids", () => {
    assert.equal(isValidUuid("3c2b1a09-8f7e-4d6c-9b5a-4f3e2d1c0b9a"), true);
    assert.equal(isValidUuid("3C2B1A09-8F7E-4D6C-9B5A-4F3E2D1C0B9A"), true);
    assert.equal(isValidUuid("not-a-uuid"), false);
    assert.equal(isValidUuid("3c2b1a09-8f7e-4d6c-9b5a"), false);
    assert.equal(isValidUuid(null), false);
    assert.equal(isValidUuid(42), false);
  });

  it("trims and bounds device names", () => {
    const ok = agentRenameDeviceSchema.safeParse({ name: "  Phone  " });
    assert.equal(ok.success, true);
    assert.equal(ok.success && ok.data.name, "Phone");

    assert.equal(agentRenameDeviceSchema.safeParse({ name: "   " }).success, false);
    assert.equal(
      agentRenameDeviceSchema.safeParse({ name: "x".repeat(AGENT_DEVICE_NAME_MAX) }).success,
      true,
    );
    assert.equal(
      agentRenameDeviceSchema.safeParse({ name: "x".repeat(AGENT_DEVICE_NAME_MAX + 1) }).success,
      false,
    );
    assert.equal(
      agentRenameDeviceSchema.safeParse({ name: "Phone", userId: "abc" }).success,
      false,
    );
  });

  it("accepts only boolean isEnabled for block rule patches", () => {
    assert.equal(agentBlockRulePatchSchema.safeParse({ isEnabled: false }).success, true);
    assert.equal(agentBlockRulePatchSchema.safeParse({ isEnabled: "yes" }).success, false);
    assert.equal(agentBlockRulePatchSchema.safeParse({}).success, false);
    assert.equal(
      agentBlockRulePatchSchema.safeParse({ isEnabled: true, ruleType: "block" }).success,
      false,
    );
  });

  it("classifies not-found errors for 404 mapping", () => {
    assert.equal(isNotFoundError(new Error("Device not found.")), true);
    assert.equal(isNotFoundError(new Error("Rule not found.")), true);
    assert.equal(isNotFoundError(new Error("forbidden: unknown device")), true);
    assert.equal(isNotFoundError(new Error("database unavailable")), false);
    assert.equal(isNotFoundError("not found"), true);
  });
});

describe("agent settings schema", () => {
  it("accepts the curated safe patch fields", () => {
    const parsed = agentSettingsPatchSchema.safeParse({
      language: "vi",
      dailyFocusGoalMinutes: 90,
      dailyStepsGoal: 6000,
      dailySleepGoalHours: 7.5,
      targetWeightKg: 62.5,
      strictModeEnabled: true,
      bedtimeEnabled: false,
      displayName: "  Alex  ",
      gateTheme: "emerald",
      onboardingCompleted: true,
      allowedApps: ["com.example.app"],
      blockedDomains: ["youtube.com"],
      timezone: "Asia/Ho_Chi_Minh",
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.displayName, "Alex");
      assert.equal(parsed.data.language, "vi");
    }
  });

  it("rejects secrets, read-only balances, and unknown keys", () => {
    for (const key of [
      "telegramChatId",
      "discordWebhookUrl",
      "calendarIcsUrl",
      "earnedMinutesBalance",
      "streakFreezeCount",
      "unlockPassUntil",
      "frozenDates",
      "userId",
    ]) {
      const result = agentSettingsPatchSchema.safeParse({ [key]: "x" });
      assert.equal(result.success, false, `expected ${key} to be rejected`);
    }
  });

  it("validates languages, goal bounds, booleans, display name, theme", () => {
    assert.equal(agentSettingsPatchSchema.safeParse({ language: "fr" }).success, false);
    assert.equal(agentSettingsPatchSchema.safeParse({ language: "en" }).success, true);
    assert.equal(agentSettingsPatchSchema.safeParse({ dailyFocusGoalMinutes: 0 }).success, false);
    assert.equal(
      agentSettingsPatchSchema.safeParse({ dailyFocusGoalMinutes: AGENT_SETTINGS_GOAL_MAX + 1 })
        .success,
      false,
    );
    assert.equal(
      agentSettingsPatchSchema.safeParse({ dailyFocusGoalMinutes: AGENT_SETTINGS_GOAL_MAX })
        .success,
      true,
    );
    assert.equal(agentSettingsPatchSchema.safeParse({ dailyStepsGoal: 0 }).success, false);
    assert.equal(agentSettingsPatchSchema.safeParse({ dailyStepsGoal: 100_001 }).success, false);
    assert.equal(agentSettingsPatchSchema.safeParse({ dailyStepsGoal: 123.5 }).success, false);
    assert.equal(agentSettingsPatchSchema.safeParse({ dailyStepsGoal: 8000 }).success, true);
    assert.equal(agentSettingsPatchSchema.safeParse({ dailySleepGoalHours: 0 }).success, false);
    assert.equal(agentSettingsPatchSchema.safeParse({ dailySleepGoalHours: 25 }).success, false);
    assert.equal(agentSettingsPatchSchema.safeParse({ strictModeEnabled: "true" }).success, false);
    assert.equal(agentSettingsPatchSchema.safeParse({ bedtimeEnabled: 1 }).success, false);
    assert.equal(agentSettingsPatchSchema.safeParse({ displayName: "   " }).success, false);
    assert.equal(agentSettingsPatchSchema.safeParse({ displayName: null }).success, true);
    assert.equal(
      agentSettingsPatchSchema.safeParse({
        displayName: "x".repeat(AGENT_SETTINGS_DISPLAY_NAME_MAX + 1),
      }).success,
      false,
    );
    assert.equal(agentSettingsPatchSchema.safeParse({ gateTheme: "neon" }).success, false);
    assert.equal(agentSettingsPatchSchema.safeParse({ gateTheme: "gold" }).success, true);
    assert.equal(agentSettingsPatchSchema.safeParse({}).success, false);
  });

  it("validates IANA timezones", () => {
    assert.equal(isValidIanaTimezone("UTC"), true);
    assert.equal(isValidIanaTimezone("Asia/Ho_Chi_Minh"), true);
    assert.equal(isValidIanaTimezone("America/New_York"), true);
    assert.equal(isValidIanaTimezone("Mars/Olympus_Mons"), false);
    assert.equal(isValidIanaTimezone(""), false);
    assert.equal(agentSettingsPatchSchema.safeParse({ timezone: "Mars/Base" }).success, false);
    assert.equal(
      agentSettingsPatchSchema.safeParse({ timezone: "Asia/Ho_Chi_Minh" }).success,
      true,
    );
  });
});

describe("agent settings projections", () => {
  const source = {
    earnedMinutesBalance: 75,
    streakFreezeCount: 2,
    frozenDates: ["2026-12-01"],
    unlockPassUntil: "2026-12-25T10:00:00.000Z",
    whitelistFocusMode: true,
    allowedApps: ["com.example.focus"],
    allowedDomains: ["docs.example.com"],
    blockedDomains: ["youtube.com"],
    weekdayBedtimeStart: "23:00",
    weekdayBedtimeEnd: "06:00",
    weekendBedtimeStart: "00:00",
    weekendBedtimeEnd: "07:00",
    weekendRelaxedMode: false,
    lastDailyReviewDate: null,
    language: "en" as const,
    dailyFocusGoalMinutes: 120,
    dailyStepsGoal: 8000,
    dailySleepGoalHours: 7.5,
    targetWeightKg: 65,
    strictModeEnabled: false,
    bedtimeEnabled: true,
    displayName: "Alex",
    calendarIcsUrl: "https://secret.example/calendar.ics",
    calendarAutoLock: true,
    telegramChatId: "123456",
    discordWebhookUrl: "https://discord.com/api/webhooks/secret",
    gateTheme: "bronze" as const,
    onboardingCompleted: true,
  } satisfies Record<string, unknown>;

  it("pickNativeSettings never exposes secrets or non-curated fields", () => {
    const picked = pickNativeSettings(
      source as unknown as NativeSettingsSource,
    ) as unknown as Record<string, unknown>;
    for (const key of [
      "telegramChatId",
      "discordWebhookUrl",
      "calendarIcsUrl",
      "calendarAutoLock",
      "frozenDates",
      "whitelistFocusMode",
      "weekdayBedtimeStart",
      "allowedDomains",
    ]) {
      assert.equal(key in picked, false, `${key} must not be exposed`);
    }
    assert.equal(picked.earnedMinutesBalance, 75);
    assert.equal(picked.language, "en");
    assert.equal(picked.gateTheme, "bronze");
    assert.deepEqual(picked.allowedApps, ["com.example.focus"]);
    assert.deepEqual(picked.blockedDomains, ["youtube.com"]);
  });

  it("buildNativeSettingsResponse adds timezone and profile summary", () => {
    const response = buildNativeSettingsResponse(source as unknown as NativeSettingsSource, {
      email: "alex@focusgate.local",
      displayName: "Alex Morgan",
      timezone: "Asia/Ho_Chi_Minh",
    });
    assert.equal(response.timezone, "Asia/Ho_Chi_Minh");
    assert.equal(response.profile.email, "alex@focusgate.local");
    assert.equal(response.profile.displayName, "Alex Morgan");
    assert.equal("telegramChatId" in response, false);
    assert.equal("discordWebhookUrl" in response, false);
    assert.equal("calendarIcsUrl" in response, false);

    const fallback = buildNativeSettingsResponse(source as unknown as NativeSettingsSource, {
      email: null,
      displayName: null,
      timezone: "UTC",
    });
    assert.equal(fallback.profile.displayName, "Alex");
    assert.equal(fallback.profile.email, null);
  });

  it("keeps safe/patchable key lists aligned with the contract", () => {
    assert.ok(NATIVE_SETTINGS_SAFE_KEYS.includes("timezone"));
    assert.ok(NATIVE_SETTINGS_SAFE_KEYS.includes("earnedMinutesBalance"));
    assert.equal(
      (NATIVE_SETTINGS_PATCHABLE_KEYS as readonly string[]).includes("earnedMinutesBalance"),
      false,
    );
    assert.equal(
      (NATIVE_SETTINGS_PATCHABLE_KEYS as readonly string[]).includes("streakFreezeCount"),
      false,
    );
    assert.equal(
      (NATIVE_SETTINGS_PATCHABLE_KEYS as readonly string[]).includes("unlockPassUntil"),
      false,
    );
    assert.equal((NATIVE_SETTINGS_SAFE_KEYS as readonly string[]).includes("telegramChatId"), false);
  });
});
