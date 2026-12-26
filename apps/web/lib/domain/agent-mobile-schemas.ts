import { z } from "zod";
import {
  AGENT_TASK_CATEGORIES,
  AGENT_TASK_KINDS,
  AGENT_TASK_PRIORITIES,
  isValidDueDateInput,
} from "./agent-planner.ts";

/** Accepts `YYYY-MM-DD` or a full ISO timestamp (the shape `Task.dueDate` returns). */
export const dueDateInputSchema = z
  .string()
  .trim()
  .max(40, "Due date is too long.")
  .refine(isValidDueDateInput, { message: "Use a valid date (YYYY-MM-DD)." });

export const agentUuidSchema = z.string().uuid("Invalid id.");

export const agentLocaleSchema = z.enum(["en", "vi"]);

export const agentCreateTaskSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Task title is required.")
    .max(160, "Keep the title under 160 characters."),
  description: z
    .string()
    .trim()
    .max(2000, "Keep the description under 2000 characters.")
    .optional()
    .nullable(),
  category: z.enum(AGENT_TASK_CATEGORIES).default("other"),
  kind: z.enum(AGENT_TASK_KINDS).default("must_do"),
  priority: z.enum(AGENT_TASK_PRIORITIES).default("medium"),
  requiredFocusMinutes: z.number().int().min(0).max(240).default(0),
  estimatedMinutes: z.number().int().min(1).max(480).optional(),
  dueDate: dueDateInputSchema.optional().nullable(),
  isDailyHabit: z.boolean().default(false),
  addToTodayPlan: z.boolean().default(true),
});

export const agentPlanLifecycleSchema = z.object({
  action: z.enum(["confirm_and_activate", "complete_and_claim"]),
  deviceId: z.string().uuid().optional().nullable(),
});

export type AgentCreateTaskInput = z.infer<typeof agentCreateTaskSchema>;
export type AgentPlanLifecycleInput = z.infer<typeof agentPlanLifecycleSchema>;
