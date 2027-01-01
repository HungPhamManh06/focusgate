import { z } from "zod";
import { FOCUS_SESSION_TYPES } from "./domain/focus-tracking.ts";
import {
  validateAnyShortFocusPlannedMinutes,
  type ShortFocusSessionType,
} from "./domain/momentum-system.ts";

export const taskKinds = ["must_do", "should_do", "bonus"] as const;
export const taskPriorities = ["low", "medium", "high", "urgent"] as const;
export const taskCategories = ["work", "study", "health", "personal", "finance", "other"] as const;
/**
 * LIFE RANK domains a task can feed. `auto` is the absence of an override: the
 * task category decides, exactly as the database trigger does.
 */
export const taskRankDomainValues = [
  "auto",
  "knowledge",
  "english",
  "career",
  "health",
  "personal",
] as const;
export const focusModes = ["pomodoro_25_5", "pomodoro_50_10", "custom", "open_ended"] as const;
export const shortFocusSessionTypes = [
  "quick_focus_2m",
  "micro_focus_1m",
  "momentum_focus_5m",
] as const satisfies readonly ShortFocusSessionType[];
export const devicePlatforms = ["windows", "android", "web"] as const;

export const deviceRegisterSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Give the device a name.")
    .max(80, "Keep the device name under 80 characters."),
  platform: z.enum(devicePlatforms),
});

export const deviceRenameSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Give the device a name.")
    .max(80, "Keep the device name under 80 characters."),
});

export const blockRuleTypes = ["block", "allow"] as const;
export const blockCategories = ["social", "video", "games", "entertainment", "other"] as const;
export const blockActions = ["overlay", "minimize", "terminate", "notify"] as const;

export const blockRuleSchema = z.object({
  deviceId: z.string().uuid("Choose a valid device."),
  ruleType: z.enum(blockRuleTypes),
  identifier: z
    .string()
    .trim()
    .min(1, "Enter an app or process identifier.")
    .max(256, "Keep the identifier under 256 characters."),
  displayName: z
    .string()
    .trim()
    .min(1, "Give the rule a display name.")
    .max(200, "Keep the display name under 200 characters."),
  category: z.enum(blockCategories),
  action: z.enum(blockActions),
});

export const usageEventInputSchema = z.object({
  clientEventId: z.string().trim().min(8).max(100),
  identifier: z.string().trim().min(1).max(256),
  displayName: z.string().trim().max(200).optional().nullable(),
  startedAt: z.string().datetime(),
  endedAt: z.string().datetime().optional().nullable(),
  durationSeconds: z.coerce.number().int().min(0).max(86_400),
  wasBlocked: z.boolean(),
});

export const usageBatchSchema = z.object({
  deviceId: z.string().uuid("Valid deviceId UUID is required."),
  events: z.array(usageEventInputSchema).min(1).max(100),
});

export const taskFormSchema = z
  .object({
    title: z.string().trim().min(1, "Give the task a title.").max(160, "Keep the title under 160 characters."),
    description: z.string().trim().max(2000, "Keep the description under 2000 characters."),
    category: z.enum(taskCategories),
    rankDomain: z.enum(taskRankDomainValues).optional().default("auto"),
    kind: z.enum(taskKinds),
    priority: z.enum(taskPriorities),
    estimatedMinutes: z.coerce.number().int().min(5, "Estimate at least 5 minutes.").max(480),
    requiredFocusMinutes: z.coerce.number().int().min(0).max(480),
    dueDate: z.string().trim().optional(),
    isDailyHabit: z.boolean().optional().default(false),
  })
  .refine((data) => data.requiredFocusMinutes <= data.estimatedMinutes, {
    message: "Required focus minutes cannot exceed the estimated duration.",
    path: ["requiredFocusMinutes"],
  });

export type TaskFormValues = z.infer<typeof taskFormSchema>;

export const focusStartSchema = z
  .object({
    taskId: z.string().uuid().nullable().optional(),
    mode: z.enum(focusModes),
    minutes: z.coerce.number().int().min(1, "A session needs at least 1 minute.").max(600),
    sessionType: z.enum(FOCUS_SESSION_TYPES).optional().default("standard_focus"),
  })
  .superRefine((data, ctx) => {
    if (data.sessionType === "standard_focus") {
      if (data.minutes < 5 && !data.taskId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["minutes"],
          message: "A session needs at least 5 minutes.",
        });
      }
      return;
    }
    const error = validateAnyShortFocusPlannedMinutes(data.sessionType, data.minutes);
    if (error) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["minutes"], message: error });
    }
  });

export const shortFocusStartSchema = z
  .object({
    taskId: z.string().uuid().nullable().optional(),
    minutes: z.coerce
      .number()
      .int()
      .min(1, "A short focus session needs at least 1 minute.")
      .max(25, "Momentum sessions top out at 25 minutes."),
    sessionType: z.enum(shortFocusSessionTypes),
  })
  .superRefine((data, ctx) => {
    const error = validateAnyShortFocusPlannedMinutes(data.sessionType, data.minutes);
    if (error) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["minutes"], message: error });
    }
  });

export type { ShortFocusSessionType };

export function getMinAllowedPlannedMinutes(minValidFocusMinutes: number): number {
  const safeMinValid = Math.max(1, Math.round(minValidFocusMinutes));
  return Math.max(5, Math.ceil(safeMinValid / 2));
}

export function validatePlannedDurationAgainstMinValid(input: {
  plannedMinutes: number;
  minValidFocusMinutes: number;
}): { valid: true } | { valid: false; error: string; minPlannedMinutes: number } {
  const safeMinValid = Math.max(1, Math.round(input.minValidFocusMinutes));
  const minPlannedMinutes = getMinAllowedPlannedMinutes(safeMinValid);
  if (input.plannedMinutes * 2 < safeMinValid) {
    return {
      valid: false,
      minPlannedMinutes,
      error: `A ${input.plannedMinutes}m block caps credit at ${input.plannedMinutes * 2}m, which is below your ${safeMinValid}m minimum valid duration. Choose at least ${minPlannedMinutes} minutes.`,
    };
  }
  return { valid: true };
}

export const spendSchema = z.object({
  grantId: z.string().uuid("Choose an active grant."),
  minutes: z.coerce.number().int().min(1, "Spend at least 1 minute.").max(600),
  label: z
    .string()
    .trim()
    .min(1, "What did you use the time on?")
    .max(120, "Keep the label under 120 characters."),
});

export function dateInputToIso(value: string | undefined): string | null {
  if (!value) return null;
  const parsed = new Date(`${value}T12:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export function isoToDateInput(value: string | null): string {
  if (!value) return "";
  return value.slice(0, 10);
}
