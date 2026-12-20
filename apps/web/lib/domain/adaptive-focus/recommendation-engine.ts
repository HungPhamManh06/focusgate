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

export function recommendFocusPlan(input: RecommendationInput): RecommendationOutput {
  const reasonCodes: string[] = [];
  const activeSession = input.activeSession;

  // Never recommend starting another session when one is active or status unknown.
  if (activeSession === "running" || activeSession === "paused" || activeSession === "unknown") {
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

  let duration = DEFAULT_DURATION[input.energy];
  if (input.energy === "high") reasonCodes.push("HIGH_ENERGY_DEEP_WORK");
  if (input.energy === "medium") reasonCodes.push("MEDIUM_ENERGY_STANDARD_BLOCK");
  if (input.energy === "low") reasonCodes.push("LOW_ENERGY_SHORT_START");
  if (input.energy === "unknown") reasonCodes.push("INSUFFICIENT_HISTORY");

  if (baseline.sufficient && baseline.medianActiveMinutes !== null) {
    const median = Math.round(baseline.medianActiveMinutes / 5) * 5;
    const clamped = Math.min(60, Math.max(10, median));
    // Blend: do not force longer than energy default for low energy.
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
  const minPlanned = Math.max(5, input.minValidMinutes);
  if (duration < minPlanned) duration = minPlanned;
  // Cap at 180.
  if (duration > 180) duration = 180;

  // Task selection.
  let taskId: string | null = null;
  if (input.tasks.length === 0) {
    reasonCodes.push("NO_TASK_CANDIDATE");
  } else {
    const scored = input.tasks.map((task) => {
      let score = 0;
      if (task.inTodayPlan) score += 40;
      if (task.kind === "must_do") score += 25;
      if (task.kind === "should_do") score += 10;
      // Fit with duration: prefer tasks whose required focus is close.
      const required = Math.max(0, task.requiredFocusMinutes);
      if (required > 0) {
        const fit = Math.max(0, 20 - Math.abs(required - duration));
        score += fit;
      }
      return { task, score };
    });
    scored.sort((a, b) => b.score - a.score);
    taskId = scored[0]?.task.id ?? null;
    if (taskId) {
      const selected = scored[0]?.task;
      if (selected && selected.inTodayPlan) reasonCodes.push("TASK_DEADLINE_PRIORITY");
      reasonCodes.push("TASK_DURATION_FIT");
    }
  }

  const confidence: "low" | "medium" | "high" =
    baseline.sampleSize >= 15
      ? "high"
      : baseline.sufficient
        ? "medium"
        : "low";

  // If no personal history, confidence stays low.
  if (!baseline.sufficient) {
    // Unknown energy with no history should not claim high confidence.
  }

  return {
    taskId,
    durationMinutes: duration,
    reasonCodes: Array.from(new Set(reasonCodes)),
    confidence,
    usesPersonalHistory: baseline.sufficient,
  };
}