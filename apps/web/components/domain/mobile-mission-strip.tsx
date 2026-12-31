"use client";

import Link from "next/link";
import { CheckCircle2, Play } from "lucide-react";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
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
import { cn } from "@/lib/utils";

export function MobileMissionStrip({
  plan, tasks, suggestion, minValidMinutes, locale, canStartNewSession, activeSession, motivation,
}: {
  plan: Plan | null;
  tasks: Task[];
  suggestion: NextMoveCandidateResult | null;
  minValidMinutes: number;
  locale: "en" | "vi";
  canStartNewSession: boolean;
  activeSession?: FocusSession | null;
  motivation: ReactNode;
}) {
  const vi = locale === "vi";
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [selectedId, select] = useState<string | null>(null);
  const [syncError, setSyncError] = useState(false);
  const action = useRef<HTMLButtonElement>(null);
  const snapshot = useFocusSessionSnapshot();
  const session = snapshot === undefined ? activeSession : snapshot;
  useEffect(() => {
    if (session?.id) window.dispatchEvent(new Event("focusgate:today-clock-ready"));
  }, [session?.id]);

  const planned = plan?.tasks ?? [];
  const completed = planned.filter(t => t.completedAt || t.status === "completed");
  const queue = (planned.length
    ? planned.filter(t => !completed.includes(t)).map(t => ({
        id: t.taskId, title: t.title, kind: t.kind, done: t.focusDone, required: t.requiredFocusMinutes,
      }))
    : tasks.map(t => ({ id: t.id, title: t.title, kind: t.kind, done: 0, required: 0 }))
  ).sort((a, b) => Number(b.kind === "must_do") - Number(a.kind === "must_do"));
  const task = queue.find(t => t.id === selectedId) ?? queue.find(t => t.id === suggestion?.task.id) ?? queue[0];
  const planTask = planned.find(row => row.taskId === task?.id);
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
        const result = await startFocusAction({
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

  return (
    <div className="space-y-4">
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(18rem,1fr)]">
        <section className="min-w-0 rounded-2xl border border-accent/30 bg-surface p-4 shadow-card">
          <p className="text-sm font-semibold text-accent">
            {session ? session.status === "paused" ? (vi ? "Tạm dừng" : "Paused") : (vi ? "Đang tập trung" : "Focusing")
              : task ? (vi ? "Việc tiếp theo" : "Next task") : (vi ? "Hôm nay" : "Today")}
          </p>
          <h2 className="mt-1 text-xl font-semibold leading-snug text-ink [overflow-wrap:anywhere]">
            {session ? session.taskTitle || (vi ? "Tập trung tự do" : "Free focus")
              : task?.title ?? (!canStartNewSession ? (vi ? "Đang đồng bộ" : "Syncing")
              : completed.length ? (vi ? "Đã xong mọi việc hôm nay" : "All done today")
              : (vi ? "Thêm việc đầu tiên để bắt đầu" : "Add your first task to get started"))}
          </h2>
          {session ? (
            <Link href="/focus" className={primary}>
              <span id="today-focus-clock" data-session={session.id} />
              {vi ? "Về phiên tập trung" : "Return to focus"}
            </Link>
          ) : syncError ? (
            <button className={primary} onClick={() => window.location.reload()}>
              {vi ? "Chưa đồng bộ · Thử lại" : "Not synced · Retry"}
            </button>
          ) : task ? (
            <>
              {task.required > 0 && (
                <div className="mt-2 text-sm text-ink-soft">
                  {vi ? `Đã ghi nhận ${task.done}/${task.required} phút` : `${task.done}/${task.required} min verified`}
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2">
                    <div className="h-full rounded-full bg-accent" style={{ width: Math.min(100, task.done / task.required * 100) + "%" }} />
                  </div>
                  {minutes && minutes > task.required - task.done ? (
                    <p className="mt-2">{vi ? `Còn thiếu ${task.required - task.done} phút · Phiên tối thiểu ${minutes} phút` : `${task.required - task.done} min left · Minimum block ${minutes} min`}</p>
                  ) : null}
                </div>
              )}
              {minutes ? (
                <button ref={action} type="button" className={primary} disabled={pending || !canStartNewSession} onClick={start}>
                  <Play className="size-4 fill-current" aria-hidden />
                  {pending ? (vi ? "Đang đồng bộ…" : "Syncing…") : vi
                    ? `Tập trung ${task.done ? "thêm " : ""}${minutes} phút`
                    : `Focus for ${minutes}${task.done ? " more" : ""} min`}
                </button>
              ) : canComplete ? (
                <button ref={action} type="button" className={primary} disabled={pending || !canStartNewSession} onClick={confirmDone}>
                  {pending ? (vi ? "Đang đồng bộ…" : "Syncing…") : (vi ? "Xác nhận đã xong việc" : "Confirm task complete")}
                </button>
              ) : (
                <Link href="/planner" className={primary}>{vi ? "Kiểm tra trong kế hoạch" : "Review in planner"}</Link>
              )}
            </>
          ) : null}
        </section>
        {motivation}
      </div>
      {(queue.length > 0 || completed.length > 0) && (
        <section className="rounded-2xl border border-line bg-surface p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold text-ink">{planned.length ? (vi ? "Việc hôm nay" : "Today's tasks") : (vi ? "Việc đang mở" : "Open tasks")}</h2>
            <Link href="/tasks" className="inline-flex min-h-11 items-center text-sm font-medium text-accent">{vi ? "Tất cả" : "View all"}</Link>
          </div>
          {queue.map(row => (
            <button key={row.id} type="button" disabled={!!session || pending}
              aria-pressed={!session && task?.id === row.id}
              className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-ink enabled:hover:bg-surface-2 aria-pressed:bg-accent-soft"
              onClick={() => {
                select(row.id);
                requestAnimationFrame(() => {
                  action.current?.focus();
                  action.current?.scrollIntoView({ block: "center" });
                });
              }}>
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{row.title}</span>
              <span className="text-right text-[13px] text-ink-soft">
                {row.kind === "must_do" && (vi ? "Bắt buộc" : "Must-do")}
                {row.required > 0 && <span className="block">{row.done}/{row.required} {vi ? "phút" : "min"}</span>}
              </span>
            </button>
          ))}
          {completed.length > 0 && (
            <details className="mt-2 border-t border-line text-ink-soft">
              <summary className="min-h-11 cursor-pointer py-3 text-sm">{vi ? "Đã xong" : "Completed"} ({completed.length})</summary>
              {completed.map(row => <p key={row.id} className="flex gap-2 py-2 [overflow-wrap:anywhere]"><CheckCircle2 aria-hidden className="size-5 shrink-0 text-success" />{row.title}</p>)}
            </details>
          )}
        </section>
      )}
    </div>
  );
}
