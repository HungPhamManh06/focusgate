import type { EnergyLevel, ActiveSessionState, FocusBaseline } from "./types.ts";
import type { FocusCandidate } from "@/lib/data/focus";
import type { FocusHistorySession } from "./types.ts";
import { computeFocusBaseline } from "./focus-baseline.ts";

export interface RecommendationInput {
  energy: EnergyLevel;
  history: readonly FocusHistorySession[];
  tasks: readonly FocusCandidate[];
  activeSession: ActiveSessionState;
  minValidMinutes: number;
  /** Optional override for "now" used for due-date urgency. Defaults to current time. */
  now?: Date;
}

export interface RecommendationOutput {
  taskId: string | null;
  durationMinutes: number;
  reasonCodes: string[];
  confidence: "low" | "medium" | "high";
  usesPersonalHistory: boolean;
}

const DEFAULT_DURATION: Record<EnergyLevel, number> = {
  high: 50,
  medium: 25,
  low: 15,
  unknown: 25,
};

const MAX_CUSTOM_MINUTES = 180;
const DUE_SOON_DAYS = 3;

function daysBetween(a: Date, b: Date): number {
  const ms = b.getTime() - a.getTime();
  return ms / (24 * 60 * 60 * 1000);
}

export function recommendFocusPlan(input: RecommendationInput): RecommendationOutput {
  const reasonCodes: string[] = [];
  const now = input.now ?? new Date();

  // Never recommend starting another session when one is active or status unknown.
  if (input.activeSession === "running" || input.activeSession === "paused" || input.activeSession === "unknown") {
    return {
      taskId: null,
      durationMinutes: 0,
      reasonCodes: ["ACTIVE_SESSION_PRESENT"],
      confidence: "low",
      usesPersonalHistory: false,
    };
  }

  const baseline = computeFocusBaseline(input.history);
  const usesPersonalHistory = baseline.sufficient;

  // Duration validity: if the minimum valid threshold exceeds the custom maximum,
  // no duration can be applied. Return an explicit no-valid state.
  const minPlannedThreshold = Math.max(5, input.minValidMinutes);
  if (minPlannedThreshold > MAX_CUSTOM_MINUTES) {
    return {
      taskId: null,
      durationMinutes: 0,
      reasonCodes: ["NO_VALID_DURATION"],
      confidence: "low",
      usesPersonalHistory: baseline.sufficient,
    };
  }

  let duration = DEFAULT_DURATION[input.energy];
  if (input.energy === "high") reasonCodes.push("HIGH_ENERGY_DEEP_WORK");
  if (input.energy === "medium") reasonCodes.push("MEDIUM_ENERGY_STANDARD_BLOCK");
  if (input.energy === "low") reasonCodes.push("LOW_ENERGY_SHORT_START");
  if (input.energy === "unknown") reasonCodes.push("ENERGY_UNKNOWN");

  if (baseline.sufficient && baseline.medianActiveMinutes !== null) {
    const median = Math.round(baseline.medianActiveMinutes / 5) * 5;
    const clamped = Math.min(60, Math.max(10, median));
    if (input.energy === "low") {
      duration = Math.min(duration, clamped);
    } else {
      duration = Math.round((duration + clamped) / 2 / 5) * 5;
    }
    reasonCodes.push("HISTORICALLY_RELIABLE_DURATION");
  } else {
    reasonCodes.push("INSUFFICIENT_HISTORY");
  }

  // Ensure duration is at least minimum valid planned threshold.
  if (duration < minPlannedThreshold) duration = minPlannedThreshold;
  if (duration > MAX_CUSTOM_MINUTES) duration = MAX_CUSTOM_MINUTES;

  // Make sure the final duration is a valid multiple-ish value accepted by validation:
  // validation only requires planned >= minValid and <= 180, so any integer is fine.

  // Task selection with explainable scoring.
  let taskId: string | null = null;
  const selectedReasons: string[] = [];
  if (input.tasks.length === 0) {
    reasonCodes.push("NO_TASK_CANDIDATE");
  } else {
    const scored = input.tasks.map((task) => {
      let score = 0;
      const taskReasons: string[] = [];

      // Actionable only.
      if (task.status !== "todo" && task.status !== "in_progress") {
        return { task, score: -1000, taskReasons };
      }

      // Overdue / due soon.
      if (task.dueDate) {
        const due = new Date(task.dueDate);
        if (!isNaN(due.getTime())) {
          if (due.getTime() < now.getTime()) {
            score += 60;
            taskReasons.push("TASK_OVERDUE");
          } else {
            const days = daysBetween(now, due);
            if (days <= DUE_SOON_DAYS) {
              score += 35;
              taskReasons.push("TASK_DUE_SOON");
            }
          }
        }
      }

      // Priority.
      const priorityScore: Record<string, number> = {
        urgent: 40,
        high: 25,
        medium: 10,
        low: 0,
      };
      const ps = priorityScore[task.priority] ?? 0;
      if (ps > 0) {
        score += ps;
        if (task.priority === "urgent" || task.priority === "high") {
          taskReasons.push("TASK_HIGH_PRIORITY");
        }
      }

      // Task kind.
      if (task.kind === "must_do") score += 25;
      if (task.kind === "should_do") score += 10;

      // In today's plan.
      if (task.inTodayPlan) {
        score += 30;
        taskReasons.push("TASK_IN_TODAY_PLAN");
      }

      // Duration fit.
      const required = Math.max(0, task.requiredFocusMinutes);
      if (required > 0) {
        const fit = Math.max(0, 20 - Math.abs(required - duration));
        score += fit;
        if (fit >= 10) taskReasons.push("TASK_DURATION_FIT");
      }

      return { task, score, taskReasons };
    });

    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.task.id.localeCompare(b.task.id);
    });

    const top = scored[0];
    if (top && top.score > -1000) {
      taskId = top.task.id;
      // Merge selected task's reasons into global reasonCodes (dedup later).
      for (const r of top.taskReasons) {
        if (!selectedReasons.includes(r)) selectedReasons.push(r);
      }
      // Always add TASK_DURATION_FIT if a fit reason wasn't added but task selected? Only if fit.
      if (selectedReasons.length === 0) {
        // fallback
      }
    }

    if (taskId) {
      for (const r of selectedReasons) {
        if (!reasonCodes.includes(r)) reasonCodes.push(r);
      }
      // Ensure at least one task reason code; if none matched, add TASK_DURATION_FIT when fit exists
      const hasTaskReason = reasonCodes.some((c) =>
        ["TASK_OVERDUE", "TASK_DUE_SOON", "TASK_HIGH_PRIORITY", "TASK_IN_TODAY_PLAN", "TASK_DURATION_FIT"].includes(c),
      );
      if (!hasTaskReason) {
        reasonCodes.push("TASK_DURATION_FIT");
      }
    }
  }

  // Confidence policy.
  let confidence: "low" | "medium" | "high" = "low";
  if (baseline.sufficient) {
    confidence = "medium";
    // High requires sufficient history, known energy, and a selected task.
    if (
      baseline.sampleSize >= 15 &&
      input.energy !== "unknown" &&
      taskId !== null
    ) {
      confidence = "high";
    }
  }
  if (!baseline.sufficient) {
    confidence = "low";
  }

  // If no personal history, confidence stays low even for known energy.
  if (!usesPersonalHistory) {
    if (confidence === "high") confidence = "medium";
  }

  return {
    taskId,
    durationMinutes: duration,
    reasonCodes: Array.from(new Set(reasonCodes)),
    confidence,
    usesPersonalHistory,
  };
}