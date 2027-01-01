"use client";
import {alarmClient} from "@/lib/client/focus-chime";

import Link from "next/link";
import { Play } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { completePlanTaskAction } from "@/lib/actions/planner";
import { applyAuthoritativeServerBalance } from "@/lib/domain/coin-wallet-client";
import { startFocusAction } from "@/lib/actions/focus";
import { broadcastFocusGateSync, useFocusSessionSnapshot } from "@/lib/client/focus-session-sync";
import type { FocusSession, Plan, Task } from "@/lib/data/types";
import type { NextMoveCandidateResult } from "@/lib/domain/dashboard-state";
import { getAdaptiveRelayMinutes, getRelayBlockMinutes } from "@/lib/domain/focus-relay";
import { trackFocusSessionEvent } from "@/lib/domain/focus-session-analytics";
import { useToast } from "@/components/ui/toast";
import { buttonVariants } from "@/components/ui/button";
import { NextMoveCard } from "./next-move-card";
import { TaskPriorityPicker } from "./task-priority";
import { cn } from "@/lib/utils";

export function MobileMissionStrip({
  plan, tasks, suggestion, minValidMinutes, locale, canStartNewSession, activeSession, ...cardProps
}: {
  plan: Plan | null;
  tasks: Pick<Task, "id" | "title">[];
  suggestion: NextMoveCandidateResult | null;
  minValidMinutes: number;
  locale: "en" | "vi";
  canStartNewSession: boolean;
  activeSession?: FocusSession | null;
  pinned: boolean;
  totalTasksCount: number;
  completedTasksCount: number;
  countsAvailable: boolean;
  nextMoveAvailable: boolean;
  timezone: string;
}) {
  const vi = locale === "vi";
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [syncError, setSyncError] = useState(false);
  const snapshot = useFocusSessionSnapshot();
  const session = snapshot === undefined ? activeSession : snapshot;
  useEffect(() => {
    if (session?.id) window.dispatchEvent(new Event("focusgate:today-clock-ready"));
  }, [session?.id]);

  const task = suggestion && {
    id: suggestion.task.id,
    required: suggestion.inTodayPlan ? suggestion.focusRequired : 0,
    done: suggestion.focusDone,
  };
  const planTask = plan?.tasks.find(row => row.id === suggestion?.planTaskId);
  const canComplete = plan?.status === "active" && planTask && planTask.focusDone >= planTask.requiredFocusMinutes;
  const minutes = task?.required
    ? getAdaptiveRelayMinutes(task.required, task.done, minValidMinutes)
    : getRelayBlockMinutes(minValidMinutes, 25);
  const primary = cn(buttonVariants({ variant: "accent", size: "md" }), "mt-3 min-h-12 h-auto w-full whitespace-normal px-3 py-2 text-base");

  function confirmDone() {
    if (!canComplete || !planTask || pending || session || !canStartNewSession) return;
    startTransition(async () => {
      try {
        const result = await completePlanTaskAction(planTask.id);
        if (!result.success) {
          toast.push("error", vi ? "Chưa thể xác nhận hoàn thành." : result.error ?? "Could not confirm completion.");
          return;
        }
        if (typeof result.coinBalance === "number") {
          applyAuthoritativeServerBalance(new Date().toISOString().slice(0, 10), result.coinBalance);
        }
        toast.push("success", vi ? "Đã hoàn thành việc." : result.success);
      } catch {
        setSyncError(true);
      }
    });
  }

  function start() {
    if (!task || !minutes || pending || session || !canStartNewSession || syncError) return;
    startTransition(async () => {
      try {
        const result = await startFocusAction({ clientId: alarmClient(),
          taskId: task.id,
          mode: minutes === 25 ? "pomodoro_25_5" : minutes === 50 ? "pomodoro_50_10" : "custom",
          minutes,
        });
        if (result.error || !result.success) {
          toast.push("error", vi ? "Không thể bắt đầu phiên. Vui lòng kiểm tra lại." : result.error ?? "Unable to start.");
          return;
        }
        trackFocusSessionEvent("focus_session_started", {
          source: "focus_mode", sessionType: result.sessionType ?? "standard_focus",
          sessionId: result.sessionId, activeSeconds: 0,
        });
      } catch {
        setSyncError(true);
      } finally {
        broadcastFocusGateSync();
      }
    });
  }

  const picker = <TaskPriorityPicker tasks={tasks} />;
  if (session) {
    return (
      <section className="spotlight-card min-w-0 rounded-2xl border border-line border-l-[3px] border-l-accent bg-surface p-4 shadow-card">
        <p className="text-sm font-semibold text-accent">
          {session.status === "paused" ? (vi ? "Tạm dừng" : "Paused") : (vi ? "Đang tập trung" : "Focusing")}
        </p>
        <h2 className="mt-1 text-xl font-semibold leading-snug text-ink [overflow-wrap:anywhere]">
          {session.taskTitle || (vi ? "Tập trung tự do" : "Free focus")}
        </h2>
        <Link href="/focus" className={primary}>
          <span id="today-focus-clock" data-session={session.id} />
          {vi ? "Về phiên tập trung" : "Return to focus"}
        </Link>
        {picker}
      </section>
    );
  }

  return (
    <NextMoveCard {...cardProps} suggestion={suggestion} hasPlan={!!plan} locale={locale}>
      {syncError ? (
        <button className={primary} onClick={() => window.location.reload()}>
          {vi ? "Chưa đồng bộ · Thử lại" : "Not synced · Retry"}
        </button>
      ) : task ? (
        <>
          {task.required > 0 && minutes && minutes > task.required - task.done ? (
            <p className="mt-2">{vi ? `Còn thiếu ${task.required - task.done} phút · Phiên tối thiểu ${minutes} phút` : `${task.required - task.done} min left · Minimum block ${minutes} min`}</p>
          ) : null}
          {minutes ? (
            <button type="button" className={primary} disabled={pending || !canStartNewSession} onClick={start}>
              <Play className="size-4 fill-current" aria-hidden />
              {pending ? (vi ? "Đang đồng bộ…" : "Syncing…") : vi
                ? `Tập trung ${task.done ? "thêm " : ""}${minutes} phút`
                : `Focus for ${minutes}${task.done ? " more" : ""} min`}
            </button>
          ) : canComplete ? (
            <button type="button" className={primary} disabled={pending || !canStartNewSession} onClick={confirmDone}>
              {pending ? (vi ? "Đang đồng bộ…" : "Syncing…") : (vi ? "Xác nhận đã xong việc" : "Confirm task complete")}
            </button>
          ) : (
            <Link href="/planner" className={primary}>{vi ? "Kiểm tra trong kế hoạch" : "Review in planner"}</Link>
          )}
        </>
      ) : null}
      {picker}
    </NextMoveCard>
  );
}
