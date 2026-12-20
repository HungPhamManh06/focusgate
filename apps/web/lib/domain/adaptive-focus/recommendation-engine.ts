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
  now?: Date;
  timezone?: string;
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

// Supported preset durations the engine may snap to when personalizing.
const PRESET_DURATIONS = [15, 25, 50];

function snapToPreset(value: number): number {
  let best = PRESET_DURATIONS[0] ?? 15;
  let bestDist = Math.abs(value - best);
  for (const preset of PRESET_DURATIONS) {
    const dist = Math.abs(value - preset);
    if (dist < bestDist) {
      best = preset;
      bestDist = dist;
    }
  }
  return best;
}

function daysBetween(a: Date, b: Date): number {
  const ms = b.getTime() - a.getTime();
  return ms / (24 * 60 * 60 * 1000);
}

export function recommendFocusPlan(input: RecommendationInput): RecommendationOutput {
  const reasonCodes: string[] = [];
  const now = input.now ?? new Date();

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
    // Personal median is robust to a single outlier.
    const median = Math.round(baseline.medianActiveMinutes / 5) * 5;
    const clamped = Math.min(60, Math.max(10, median));

    // Blend personal median with energy default, but never exceed energy ceiling for low energy.
    if (input.energy === "low") {
      duration = Math.min(duration, clamped);
    } else {
      duration = Math.round((duration + clamped) / 2 / 5) * 5;
    }
    reasonCodes.push("HISTORICALLY_RELIABLE_DURATION");

    // Adapt for completion rate: if the user often stops early, prefer a shorter, achievable block.
    // Requires at least 5 samples (already sufficient) so one early stop cannot dominate.
    const completionRate = baseline.validSessionRate;
    if (completionRate !== null && completionRate < 0.5 && baseline.sampleSize >= 5) {
      duration = Math.max(minPlannedThreshold, duration - 5);
      reasonCodes.push("ADAPTED_FOR_COMPLETION_RATE");
    }

    // Adapt for interruption pattern: frequent interruptions suggest a shorter starting block.
    const avgInterruptions = baseline.avgInterruptionsPerSession;
    if (avgInterruptions !== null && avgInterruptions >= 2 && baseline.sampleSize >= 5) {
      duration = Math.max(minPlannedThreshold, duration - 5);
      reasonCodes.push("ADAPTED_FOR_INTERRUPTIONS");
    }

    // Snap to a supported preset when close, to keep recommendations actionable.
    if (PRESET_DURATIONS.includes(duration)) {
      // already a preset
    } else {
      const snapped = snapToPreset(duration);
      if (Math.abs(snapped - duration) <= 5) {
        duration = snapped;
      }
    }
  } else {
    reasonCodes.push("INSUFFICIENT_HISTORY");
  }

  if (duration < minPlannedThreshold) duration = minPlannedThreshold;
  if (duration > MAX_CUSTOM_MINUTES) duration = MAX_CUSTOM_MINUTES;

  // Task selection.
  let taskId: string | null = null;
  const selectedReasons: string[] = [];
  if (input.tasks.length === 0) {
    reasonCodes.push("NO_TASK_CANDIDATE");
  } else {
    const scored = input.tasks.map((task) => {
      let score = 0;
      const taskReasons: string[] = [];

      if (task.status !== "todo" && task.status !== "in_progress") {
        return { task, score: -1000, taskReasons };
      }

      if (task.dueDate) {
        const tz = input.timezone ?? "UTC";
        const dueDateStr = String(task.dueDate).slice(0, 10);
        let todayStr: string;
        try {
          todayStr = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(now);
        } catch {
          todayStr = new Intl.DateTimeFormat("en-CA", { timeZone: "UTC" }).format(now);
        }
        if (/^\d{4}-\d{2}-\d{2}$/.test(dueDateStr)) {
          if (dueDateStr < todayStr) {
            score += 60;
            taskReasons.push("TASK_OVERDUE");
          } else {
            // calendar-day difference
            const dueMs = Date.parse(dueDateStr + "T00:00:00Z");
            const todayMs = Date.parse(todayStr + "T00:00:00Z");
            const diffDays = Math.round((dueMs - todayMs) / (24 * 60 * 60 * 1000));
            if (diffDays >= 0 && diffDays <= DUE_SOON_DAYS) {
              score += 35;
              taskReasons.push("TASK_DUE_SOON");
            }
          }
        }
      }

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

      if (task.kind === "must_do") score += 25;
      if (task.kind === "should_do") score += 10;

      if (task.inTodayPlan) {
        score += 30;
        taskReasons.push("TASK_IN_TODAY_PLAN");
      }

      const required = Math.max(0, task.requiredFocusMinutes);
      if (required > 0) {
        const fit = Math.max(0, 20 - Math.abs(required - duration));
        score += fit;
        if (fit >= 10) taskReasons.push("TASK_DURATION_FIT");
      }

      // Energy compatibility: high energy favors deeper/longer tasks,
      // low energy favors manageable shorter tasks. Never exclude a task solely
      // because of energy; only adjust scores.
      if (input.energy === "high" && required >= 30) {
        score += 8;
      }
      if (input.energy === "low" && required > 0 && required <= 20) {
        score += 8;
      }
      if (input.energy === "low" && required >= 45) {
        score -= 8;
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
      for (const r of top.taskReasons) {
        if (!selectedReasons.includes(r)) selectedReasons.push(r);
      }
    }

    if (taskId) {
      for (const r of selectedReasons) {
        if (!reasonCodes.includes(r)) reasonCodes.push(r);
      }
      const hasTaskReason = reasonCodes.some((c) =>
        ["TASK_OVERDUE", "TASK_DUE_SOON", "TASK_HIGH_PRIORITY", "TASK_IN_TODAY_PLAN", "TASK_DURATION_FIT"].includes(c),
      );
      if (!hasTaskReason) {
        reasonCodes.push("TASK_DURATION_FIT");
      }
    }
  }

  let confidence: "low" | "medium" | "high" = "low";
  if (baseline.sufficient) {
    confidence = "medium";
    if (baseline.sampleSize >= 15 && input.energy !== "unknown" && taskId !== null) {
      confidence = "high";
    }
  }
  if (!baseline.sufficient) {
    confidence = "low";
  }
  if (!usesPersonalHistory && confidence === "high") {
    confidence = "medium";
  }

  return {
    taskId,
    durationMinutes: duration,
    reasonCodes: Array.from(new Set(reasonCodes)),
    confidence,
    usesPersonalHistory,
  };
}