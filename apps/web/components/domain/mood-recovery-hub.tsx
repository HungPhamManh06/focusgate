"use client";

import { useEffect, useState } from "react";
import {
  browserLocalDateKey,
  MOOD_RECOVERY_OPEN_EVENT,
  type MoodRecoveryOpenDetail,
  type MoodRecoverySource,
  type MoodRecoveryTaskCandidate,
} from "@/lib/domain/mood-recovery-events";
import type { RestartContinuationTask } from "@/lib/domain/random-restart-engine";
import { MoodRecoveryModal } from "./mood-recovery-modal";

interface NormalizedOpenPayload {
  todayIso: string;
  tasks: RestartContinuationTask[];
  contextTaskId: string | null;
  source: MoodRecoverySource;
  autoSpin: boolean;
}

const VALID_STATUSES = new Set(["todo", "in_progress", "completed", "cancelled"]);

function normalizeTasks(
  candidates: MoodRecoveryTaskCandidate[] | undefined,
  contextTaskId: string | null,
): RestartContinuationTask[] {
  const byId = new Map<string, RestartContinuationTask>();
  for (const candidate of candidates ?? []) {
    if (!candidate || typeof candidate.id !== "string" || !candidate.id) continue;
    if (typeof candidate.title !== "string") continue;
    const status = VALID_STATUSES.has(candidate.status ?? "")
      ? (candidate.status as RestartContinuationTask["status"])
      : "todo";
    if (status === "completed" || status === "cancelled") continue;
    byId.set(candidate.id, {
      id: candidate.id,
      title: candidate.title,
      status,
      inTodayPlan: Boolean(candidate.inTodayPlan),
    });
  }
  if (contextTaskId && !byId.has(contextTaskId)) {
    byId.set(contextTaskId, {
      id: contextTaskId,
      title: "Current task",
      status: "in_progress",
      inTodayPlan: true,
    });
  }
  return Array.from(byId.values());
}

export function MoodRecoveryHub() {
  const [payload, setPayload] = useState<NormalizedOpenPayload | null>(null);
  const [openNonce, setOpenNonce] = useState(0);

  useEffect(() => {
    function onOpen(event: Event) {
      const detail = (event as CustomEvent<MoodRecoveryOpenDetail>).detail ?? {};
      const contextTaskId =
        typeof detail.contextTaskId === "string" && detail.contextTaskId
          ? detail.contextTaskId
          : null;
      const tasks = normalizeTasks(detail.tasks, contextTaskId);
      setPayload({
        todayIso: detail.todayIso || browserLocalDateKey(),
        tasks,
        contextTaskId,
        source: detail.source ?? "dashboard",
        autoSpin: detail.autoSpin === true,
      });
      setOpenNonce((value) => value + 1);
    }

    window.addEventListener(MOOD_RECOVERY_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(MOOD_RECOVERY_OPEN_EVENT, onOpen);
  }, []);

  if (!payload) return null;

  return (
    <MoodRecoveryModal
      key={openNonce}
      todayIso={payload.todayIso}
      tasks={payload.tasks}
      contextTaskId={payload.contextTaskId}
      source={payload.source}
      autoSpin={payload.autoSpin}
      onClose={() => setPayload(null)}
    />
  );
}
