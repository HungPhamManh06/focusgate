import { z } from "zod";
import {
  AGENT_RECURRENCE_TYPES,
  AGENT_TASK_CATEGORIES,
  AGENT_TASK_KINDS,
  AGENT_TASK_PRIORITIES,
  isValidScheduleTime,
  normalizeDaysOfWeek,
} from "./agent-planner.ts";
import {
  agentLocaleSchema,
  agentUuidSchema,
  dueDateInputSchema,
} from "./agent-mobile-schemas.ts";

/* -------------------------------------------------------------------------- */
/* Tasks                                                                       */
/* -------------------------------------------------------------------------- */

export const agentListTasksQuerySchema = z.object({
  q: z.string().trim().max(140, "Search query is too long.").optional(),
  view: z.enum(["open", "done", "all"]).optional(),
  kind: z.enum(AGENT_TASK_KINDS).optional(),
});

export const agentTaskActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("complete") }),
  z.object({ action: z.literal("reopen") }),
  z.object({
    action: z.literal("reschedule"),
    dueDate: dueDateInputSchema.nullable().optional(),
  }),
]);

export const agentUpdateTaskSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Give the task a title.")
      .max(160, "Keep the title under 160 characters."),
    description: z
      .string()
      .trim()
      .max(2000, "Keep the description under 2000 characters.")
      .nullable(),
    category: z.enum(AGENT_TASK_CATEGORIES),
    kind: z.enum(AGENT_TASK_KINDS),
    priority: z.enum(AGENT_TASK_PRIORITIES),
    estimatedMinutes: z.number().int().min(1, "Estimate at least 1 minute.").max(480),
    requiredFocusMinutes: z.number().int().min(0).max(480),
    dueDate: dueDateInputSchema.nullable(),
    isDailyHabit: z.boolean(),
  })
  .partial()
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide an action or at least one task field to update.",
  });

export type AgentListTasksQuery = z.infer<typeof agentListTasksQuerySchema>;
export type AgentTaskActionInput = z.infer<typeof agentTaskActionSchema>;
export type AgentUpdateTaskInput = z.infer<typeof agentUpdateTaskSchema>;

/* -------------------------------------------------------------------------- */
/* Planner                                                                     */
/* -------------------------------------------------------------------------- */

const plannedStartSchema = z
  .string()
  .trim()
  .max(40)
  .refine((value) => !Number.isNaN(Date.parse(value)), {
    message: "Use a valid ISO date-time for plannedStart.",
  });

const scheduleTimeSchema = z
  .string()
  .trim()
  .max(20)
  .refine((value) => value === "" || isValidScheduleTime(value), {
    message: "Use HH:MM (24-hour) for scheduled times.",
  })
  .nullable()
  .optional();

export const agentPlanTaskActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("add"),
    taskId: agentUuidSchema,
    kind: z.enum(AGENT_TASK_KINDS).nullable().optional(),
    plannedStart: plannedStartSchema.nullable().optional(),
    plannedMinutes: z.number().int().min(1).max(480).nullable().optional(),
  }),
  z.object({
    action: z.literal("remove"),
    planTaskId: agentUuidSchema,
  }),
  z.object({
    action: z.literal("amend"),
    planTaskId: agentUuidSchema,
    kind: z.enum(AGENT_TASK_KINDS),
    reason: z.string().trim().max(500, "Keep the reason under 500 characters.").nullable().optional(),
  }),
  z.object({
    action: z.literal("schedule"),
    planTaskId: agentUuidSchema,
    start: scheduleTimeSchema,
    end: scheduleTimeSchema,
    scheduledStart: scheduleTimeSchema,
    scheduledEnd: scheduleTimeSchema,
  }),
]);

export type AgentPlanTaskActionInput = z.infer<typeof agentPlanTaskActionSchema>;

/* -------------------------------------------------------------------------- */
/* Goals                                                                       */
/* -------------------------------------------------------------------------- */

const goalTitleSchema = z
  .string()
  .trim()
  .min(1, "Goal title is required.")
  .max(120, "Keep the goal title under 120 characters.");
const goalPeriodTypeSchema = z.enum(["weekly", "monthly"]);
const goalTargetValueSchema = z
  .number()
  .finite("Target must be a number.")
  .gt(0, "Target must be greater than 0.")
  .max(1_000_000, "Target is too large.");
const goalUnitSchema = z
  .string()
  .trim()
  .min(1, "Unit is required.")
  .max(30, "Keep the unit under 30 characters.");

export const agentCreateGoalSchema = z.object({
  title: goalTitleSchema,
  periodType: goalPeriodTypeSchema.default("weekly"),
  targetValue: goalTargetValueSchema,
  unit: goalUnitSchema.default("hours"),
});

export const agentGoalActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("increment"),
    delta: z
      .number()
      .finite("Delta must be a number.")
      .min(-1_000_000, "Delta is too small.")
      .max(1_000_000, "Delta is too large."),
  }),
  z.object({ action: z.literal("archive") }),
]);

export const agentUpdateGoalSchema = z
  .object({
    title: goalTitleSchema,
    periodType: goalPeriodTypeSchema,
    targetValue: goalTargetValueSchema,
    unit: goalUnitSchema,
  })
  .partial()
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide an action or at least one goal field to update.",
  });

export type AgentCreateGoalInput = z.infer<typeof agentCreateGoalSchema>;
export type AgentGoalActionInput = z.infer<typeof agentGoalActionSchema>;
export type AgentUpdateGoalInput = z.infer<typeof agentUpdateGoalSchema>;

/* -------------------------------------------------------------------------- */
/* Routines + templates                                                        */
/* -------------------------------------------------------------------------- */

export const agentCreateRoutineSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Routine title is required.")
      .max(140, "Keep the title under 140 characters."),
    category: z.enum(AGENT_TASK_CATEGORIES).default("work"),
    kind: z.enum(AGENT_TASK_KINDS).default("must_do"),
    estimatedMinutes: z
      .number()
      .int("Estimate must be a whole number.")
      .min(5, "Estimate at least 5 minutes.")
      .max(240, "Estimate at most 240 minutes.")
      .default(30),
    recurrenceType: z.enum(AGENT_RECURRENCE_TYPES).default("daily"),
    daysOfWeek: z
      .array(
        z
          .number()
          .int("Weekday must be a whole number.")
          .min(1, "Weekday must be between 1 and 7.")
          .max(7, "Weekday must be between 1 and 7."),
      )
      .max(7, "Pick at most 7 weekdays.")
      .default([1, 2, 3, 4, 5]),
  })
  .refine(
    (data) => data.recurrenceType !== "custom" || data.daysOfWeek.length > 0,
    { message: "Pick at least one weekday for custom recurrence.", path: ["daysOfWeek"] },
  )
  .transform((data) => ({
    ...data,
    daysOfWeek: normalizeDaysOfWeek(data.daysOfWeek),
  }));

export const agentApplyTemplateSchema = z.object({
  templateId: z.string().trim().min(1, "Template id is required.").max(120),
  locale: agentLocaleSchema.optional(),
});

export type AgentCreateRoutineInput = z.infer<typeof agentCreateRoutineSchema>;
export type AgentApplyTemplateInput = z.infer<typeof agentApplyTemplateSchema>;
