"use client";
import { TaskPinButton } from "@/components/domain/task-priority";

import Link from "next/link";
import { MoreHorizontal, Check, Loader2, Play, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { applyAuthoritativeServerBalance } from "@/lib/domain/coin-wallet-client";
import { addSuggestedTaskToTodayPlanAction } from "@/lib/actions/planner";
import {
  completeTaskAction,
  deleteTaskAction,
  planCompletedTaskForTodayAction,
  reopenTaskAction,
  updateTaskAction,
} from "@/lib/actions/tasks";
import { EMPTY_ACTION_STATE } from "@/lib/actions/types";
import { formatMinutes } from "@/lib/data/format";
import type { PlanStatus, PlanTask, Task } from "@/lib/data/types";
import { useLocale } from "@/components/i18n/language-provider";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { getCategoryLabel, getKindLabel } from "@/components/domain/labels";
import { HabitStreakStrip } from "@/components/domain/habit-streak-strip";
import { TaskInspectorDrawer } from "@/components/domain/task-inspector-drawer";
import { formatTaskRowStatus } from "@/lib/domain/tasks-planner-state";
import { cn } from "@/lib/utils";
import { TaskFormDialog } from "./task-form-dialog";

const CATEGORY_DOT_COLORS: Record<string, string> = {
  work: "bg-accent",
  study: "bg-indigo-500",
  health: "bg-success",
  personal: "bg-warning",
  finance: "bg-teal-500",
  other: "bg-muted",
};

export function TaskRow({
  task,
  timezone,
  planId = null,
  planStatus = null,
  planTask = null,
}: {
  task: Task;
  timezone: string;
  planId?: string | null;
  planStatus?: PlanStatus | null;
  planTask?: PlanTask | null;
}) {
  const locale = useLocale();
  const isVi = locale === "vi";
  const [pending, startTransition] = useTransition();
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState(task.title);
  const [displayTitle, setDisplayTitle] = useState(task.title);
  const [priority, setPriority] = useState(task.priority);
  const [subtaskSummary, setSubtaskSummary] = useState<{ done: number; total: number } | null>(null);
  const [justCompleted, setJustCompleted] = useState(false);
  const toast = useToast();

  useEffect(() => {
    setDisplayTitle(task.title);
    setDraftTitle(task.title);
    setPriority(task.priority);
  }, [task.title, task.priority]);

  function cyclePriority() {
    if (completed || pending) return;
    const order: Array<Task["priority"]> = ["low", "medium", "high", "urgent"];
    const prev = priority;
    const next = order[(order.indexOf(prev) + 1) % order.length] ?? "medium";
    setPriority(next);
    startTransition(async () => {
      const fd = new FormData();
      fd.set("id", task.id);
      fd.set("title", displayTitle);
      fd.set("description", task.description ?? "");
      fd.set("category", task.category);
      fd.set("rankDomain", task.rankDomain ?? "auto");
      fd.set("kind", task.kind);
      fd.set("priority", next);
      fd.set("estimatedMinutes", String(task.estimatedMinutes));
      fd.set("requiredFocusMinutes", String(task.requiredFocusMinutes));
      fd.set("dueDate", task.dueDate ? task.dueDate.slice(0, 10) : "");
      if (task.isDailyHabit) fd.set("isDailyHabit", "on");
      const res = await updateTaskAction(EMPTY_ACTION_STATE, fd);
      if (res.error) {
        setPriority(prev);
        toast.push("error", res.error);
      }
    });
  }

  function saveInlineTitle() {
    const trimmed = draftTitle.trim();
    setEditingTitle(false);
    if (!trimmed || trimmed === displayTitle) {
      setDraftTitle(displayTitle);
      return;
    }
    const prev = displayTitle;
    setDisplayTitle(trimmed);
    startTransition(async () => {
      const fd = new FormData();
      fd.set("id", task.id);
      fd.set("title", trimmed);
      fd.set("description", task.description ?? "");
      fd.set("category", task.category);
      fd.set("rankDomain", task.rankDomain ?? "auto");
      fd.set("kind", task.kind);
      fd.set("priority", task.priority);
      fd.set("estimatedMinutes", String(task.estimatedMinutes));
      fd.set("requiredFocusMinutes", String(task.requiredFocusMinutes));
      fd.set("dueDate", task.dueDate ? task.dueDate.slice(0, 10) : "");
      if (task.isDailyHabit) fd.set("isDailyHabit", "on");
      const res = await updateTaskAction(EMPTY_ACTION_STATE, fd);
      if (res.error) {
        setDisplayTitle(prev);
        setDraftTitle(prev);
        toast.push("error", res.error);
      } else {
        toast.push("success", isVi ? "Đã đổi tên nhiệm vụ." : "Task renamed.");
      }
    });
  }

  useEffect(() => {
    try {
      const raw = JSON.parse(
        window.localStorage.getItem(`focusgate:subtasks:${task.id}`) || "[]",
      ) as Array<{ done?: boolean }>;
      if (Array.isArray(raw) && raw.length > 0) {
        setSubtaskSummary({ done: raw.filter((s) => Boolean(s.done)).length, total: raw.length });
      }
    } catch {
      // ignore
    }
  }, [task.id, inspectorOpen]);
  const rowStatus = formatTaskRowStatus(task, timezone, locale);
  const [optimisticCompleted, setOptimisticCompleted] = useState(rowStatus.completed);
  useEffect(() => {
    setOptimisticCompleted(rowStatus.completed);
  }, [rowStatus.completed]);
  const completed = optimisticCompleted;
  const ageDays = Math.floor(
    (Date.now() - new Date(task.createdAt).getTime()) / 86_400_000,
  );
  const isStale = !completed && Number.isFinite(ageDays) && ageDays >= 7;
  const effectiveRequiredFocus =
    task.requiredFocusMinutes === 0
      ? 0
      : (planTask?.requiredFocusMinutes ?? task.requiredFocusMinutes);
  const needsFocusInActivePlan =
    planStatus === "active" &&
    planTask !== null &&
    !completed &&
    effectiveRequiredFocus > 0 &&
    planTask.focusDone < effectiveRequiredFocus;
  const canAddToTodayPlan =
    !planTask &&
    !completed &&
    (planStatus === null ||
      planStatus === "draft" ||
      planStatus === "confirmed" ||
      planStatus === "active");

  function toggleComplete() {
    const prevCompleted = completed;
    if (pending || needsFocusInActivePlan) return;
    startTransition(async () => {
      const result = prevCompleted
        ? await reopenTaskAction(task.id)
        : await completeTaskAction(task.id, isVi ? "vi" : "en");
      if (result.error) {
        setOptimisticCompleted(prevCompleted);
        toast.push("error", result.error);
      } else if (result.success) {
        setOptimisticCompleted(!prevCompleted);
        setJustCompleted(!prevCompleted);
        if (!prevCompleted && typeof result.coinBalance === "number") {
          const todayKey = new Date().toISOString().slice(0, 10);
          applyAuthoritativeServerBalance(todayKey, result.coinBalance);
        }
        if (!prevCompleted && result.code === "rank_outside_plan") {
          // Completing outside today's plan earns no LIFE RANK XP. Offer the fix
          // instead of an Undo the user did not ask for.
          toast.push("success", result.success, {
            label: isVi ? "Thêm vào hôm nay" : "Add to today",
            onClick: () => {
              startTransition(async () => {
                const added = await planCompletedTaskForTodayAction({
                  planId,
                  taskId: task.id,
                  kind: task.kind,
                  locale: isVi ? "vi" : "en",
                });
                if (added.error) {
                  toast.push("error", added.error);
                  return;
                }
                if (added.success) toast.push("success", added.success);
              });
            },
          });
        } else if (!prevCompleted) {
          toast.push("success", result.success, {
            label: isVi ? "Hoàn tác" : "Undo",
            onClick: () => {
              setOptimisticCompleted(false);
              startTransition(async () => {
                await reopenTaskAction(task.id);
              });
            },
          });
        } else {
          toast.push("success", result.success);
        }
      }
    });
  }

  function remove() {
    startTransition(async () => {
      const result = await deleteTaskAction(task.id);
      if (result.error) toast.push("error", result.error);
      else if (result.success) toast.push("success", result.success);
      setConfirmDeleteOpen(false);
    });
  }

  function cycleEstimate() {
    const steps = [15, 25, 45, 60];
    const nextIdx = (steps.indexOf(task.estimatedMinutes) + 1) % steps.length;
    const nextMins = steps[nextIdx] ?? 25;
    startTransition(async () => {
      const fd = new FormData();
      fd.set("id", task.id);
      fd.set("title", task.title);
      fd.set("description", task.description ?? "");
      fd.set("category", task.category);
      fd.set("rankDomain", task.rankDomain ?? "auto");
      fd.set("kind", task.kind);
      fd.set("priority", task.priority);
      fd.set("estimatedMinutes", String(nextMins));
      fd.set("requiredFocusMinutes", String(Math.min(task.requiredFocusMinutes, nextMins)));
      fd.set("dueDate", task.dueDate ? task.dueDate.slice(0, 10) : "");
      if (task.isDailyHabit) fd.set("isDailyHabit", "on");
      const res = await updateTaskAction(EMPTY_ACTION_STATE, fd);
      if (res.error) toast.push("error", res.error);
      else toast.push("success", isVi ? `Đã đổi ước tính thành ${nextMins}p.` : `Estimate set to ${nextMins}m.`);
    });
  }

  function addToTodayPlan() {
    startTransition(async () => {
      const result = await addSuggestedTaskToTodayPlanAction({
        planId,
        taskId: task.id,
        kind: task.kind,
      });
      if (result.error) toast.push("error", result.error);
      else if (result.success) toast.push("success", result.success);
    });
  }

  function inspect(row: HTMLElement | null) {
    const show=()=>setInspectorOpen(true);
    if(!row || !document.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      document.documentElement.matches('[data-motion=reduced],[data-glass-motion="0"],[data-battery-saver]')) return show();
    row.style.viewTransitionName="fg-detail";
    document.startViewTransition(async ()=>{
      row.style.viewTransitionName="";
      show();
      await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
    });
  }
  const swipe = useRef<{x:number;y:number}|null>(null);
  const kindAccentBorder =
    task.kind === "must_do"
      ? "border-l-[3px] border-l-accent/85"
      : task.kind === "should_do"
        ? "border-l-[3px] border-l-warning/75"
        : "border-l-[3px] border-l-success/75";

  const focusProgressPct =
    planTask && planTask.requiredFocusMinutes > 0
      ? Math.min(100, Math.round((planTask.focusDone / planTask.requiredFocusMinutes) * 100))
      : 0;

  return (
      <div
        className={cn(
          "fg-task group relative flex items-start gap-3 px-3 py-4 transition-colors sm:px-5 sm:py-3",
          kindAccentBorder,
          justCompleted && "fg-task-settle",
        )}
        onTouchStart={event=>{
          const t=event.touches[0];
          swipe.current=t && event.touches.length===1 && !(event.target as Element).closest("input,textarea,details,[role=dialog]") ? {x:t.clientX,y:t.clientY} : null;
        }}
        onTouchCancel={()=>{swipe.current=null;}}
        onTouchEnd={event=>{
          const start=swipe.current;
          swipe.current=null;
          const t=event.changedTouches[0];
          if(!start || !t || Math.abs(t.clientY-start.y)>30 || Math.abs(t.clientX-start.x)<66) return;
          if(t.clientX>start.x) inspect(event.currentTarget);
          else {
            const menu=event.currentTarget.querySelector("details");
            if(menu) menu.open=!menu.open;
          }
        }}
        onAnimationEnd={(event) => {
          if (event.target === event.currentTarget) setJustCompleted(false);
        }}
      >
        {focusProgressPct > 0 && !completed && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 left-0 h-[2px] bg-accent/65 transition-all"
            style={{ width: `${focusProgressPct}%` }}
          />
        )}
        <span
          aria-hidden
          title={getCategoryLabel(task.category, locale)}
          className={cn(
            "mt-2.5 hidden size-2 shrink-0 sm:block rounded-full",
            CATEGORY_DOT_COLORS[task.category] ?? "bg-muted",
          )}
        />
      <button
        type="button"
        onClick={toggleComplete}
        disabled={pending || needsFocusInActivePlan}
        title={
          needsFocusInActivePlan && planTask
            ? isVi
              ? `Cần thêm ${formatMinutes(planTask.requiredFocusMinutes - planTask.focusDone)} tập trung trước`
              : `Needs ${formatMinutes(planTask.requiredFocusMinutes - planTask.focusDone)} more focus first`
            : undefined
        }
        aria-label={isVi ? `${completed ? "Mở lại" : "Hoàn thành"} ${task.title}` : completed ? `Reopen ${task.title}` : `Complete ${task.title}`}
        aria-pressed={completed}
        className={cn(
          "relative mt-1 flex size-8 shrink-0 items-center justify-center rounded-full border transition-all duration-200 after:absolute after:-inset-2 active:scale-90 sm:mt-0.5 sm:size-6 sm:after:-inset-2.5",
          completed
            ? "scale-105 border-success bg-success text-white shadow-[0_0_12px_-3px_var(--success)]"
            : "border-line bg-surface hover:scale-105 hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-45",
          pending && "opacity-60",
        )}
      >
        {pending ? (
          <Loader2 className="size-3 animate-spin" />
        ) : completed ? (
          <Check className="fg-animate-check size-3.5" strokeWidth={3} />
        ) : null}
      </button>

      <div className="grid min-w-0 flex-1 items-center gap-2 lg:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {editingTitle ? (
              <input
                type="text"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                onBlur={saveInlineTitle}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    saveInlineTitle();
                  } else if (e.key === "Escape") {
                    setDraftTitle(displayTitle);
                    setEditingTitle(false);
                  }
                }}
                maxLength={160}
                autoFocus
                className="min-w-0 flex-1 rounded-lg border border-accent bg-surface px-2 py-0.5 text-[14px] font-medium text-ink focus:outline-none"
              />
            ) : (
              <button
                type="button"
                onClick={e => inspect(e.currentTarget.closest<HTMLElement>(".fg-task"))}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  setEditingTitle(true);
                }}
                title={isVi ? "Bấm để xem chi tiết · Nháy đúp để đổi tên nhanh" : "Click to inspect · Double-click to rename"}
                className={cn(
                  "min-w-0 text-left text-[16px] [overflow-wrap:anywhere] font-semibold leading-snug transition-colors hover:text-accent sm:text-base",
                  completed && "fg-task-strike text-muted",
                )}
              >
                {displayTitle}
              </button>
            )}
            {planTask ? (
              <Badge tone="accent">
                {getKindLabel(planTask.kind, locale)}
              </Badge>
            ) : null}
            {task.isDailyHabit ? <HabitStreakStrip completedToday={completed} /> : null}
            {isStale ? (
              <Badge tone="neutral">
                {isVi ? `Mở ${ageDays} ngày` : `Open ${ageDays}d`}
              </Badge>
            ) : null}
            {subtaskSummary ? (
              <Badge tone={subtaskSummary.done === subtaskSummary.total ? "success" : "neutral"}>
                {subtaskSummary.done}/{subtaskSummary.total} {isVi ? "bước nhỏ" : "subtasks"}
              </Badge>
            ) : null}
          </div>

          {task.description ? (
            <p className="mt-1 line-clamp-2 text-[14px] leading-relaxed text-muted sm:line-clamp-1 sm:text-[12.5px]">{task.description}</p>
          ) : null}

          <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[14px] text-muted sm:mt-1.5 sm:gap-x-2 sm:gap-y-1 sm:text-[13px]">
            <span>{getCategoryLabel(task.category, locale)}</span>
            {planTask && effectiveRequiredFocus > 0 ? (
              <>
                <span aria-hidden>·</span>
                <span>
                  {formatMinutes(planTask.focusDone)}/{formatMinutes(planTask.requiredFocusMinutes)}{" "}
                  {isVi ? "tập trung" : "focus"}
                </span>
              </>
            ) : task.requiredFocusMinutes > 0 ? (
              <>
                <span aria-hidden>·</span>
                <span>
                  {task.requiredFocusMinutes}m {isVi ? "tập trung" : "focus"}
                </span>
              </>
            ) : null}
            {rowStatus.completedLabel ? (
              <>
                <span aria-hidden>·</span>
                <span>{rowStatus.completedLabel}</span>
              </>
            ) : rowStatus.dueLabel ? (
              <>
                <span aria-hidden>·</span>
                <span className={rowStatus.showOverdue ? "font-medium text-danger" : undefined}>
                  {rowStatus.dueLabel}
                </span>
              </>
            ) : null}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 pt-1 lg:max-w-xs lg:justify-end sm:pt-0">
          {!completed && (
            <Link
              href={`/focus?taskId=${task.id}`}
              aria-label={isVi ? `Tập trung vào ${task.title}` : `Focus on ${task.title}`}
              className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-accent-soft px-4 text-[15px] font-semibold text-accent hover:bg-accent hover:text-accent-ink sm:min-h-11 sm:px-3 sm:text-sm"
            >
              <Play className="size-4 shrink-0 fill-current" aria-hidden />
              {isVi ? "Tập trung" : "Focus"}
            </Link>
          )}
          {!completed && task.status !== "cancelled" && <TaskPinButton id={task.id} title={task.title} />}
          <details className="min-w-0 open:w-full">
            <summary
              aria-label={isVi ? `Thêm thao tác cho ${task.title}` : `More actions for ${task.title}`}
              className="fg-more flex size-12 cursor-pointer list-none items-center justify-center rounded-xl border border-line hover:bg-surface-2 sm:size-11"
            >
              <MoreHorizontal className="size-5" aria-hidden />
            </summary>
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl bg-surface-2 p-2 text-sm">
              <TaskFormDialog task={task} trigger="edit" className="size-11" />
              {canAddToTodayPlan && (
                <button type="button" onClick={addToTodayPlan} disabled={pending} className="inline-flex min-h-11 items-center gap-1 px-2">
                  <Plus className="size-4" /> {isVi ? "Hôm nay" : "Today"}
                </button>
              )}
              {!completed ? (
                <button
                  type="button"
                  onClick={cyclePriority}
                  disabled={pending}
                  title={isVi ? "Bấm để xoay vòng độ ưu tiên" : "Click to cycle priority"}
                  aria-label={isVi ? "Đổi độ ưu tiên" : "Change priority"}
                  className="min-h-11 min-w-11 transition-transform active:scale-95"
                >
                  {priority === "urgent" ? (
                    <Badge tone="danger">{isVi ? "Khẩn cấp" : "Urgent"}</Badge>
                  ) : priority === "high" ? (
                    <Badge tone="warning">{isVi ? "Cao" : "High"}</Badge>
                  ) : priority === "medium" ? (
                    <Badge tone="neutral">{isVi ? "Vừa" : "Med"}</Badge>
                  ) : (
                    <Badge tone="neutral">{isVi ? "Thấp" : "Low"}</Badge>
                  )}
                </button>
              ) : null}
              <button
                type="button"
                disabled={pending}
                onClick={cycleEstimate}
                title={isVi ? "Bấm để đổi nhanh thời lượng (15→25→45→60p)" : "Click to cycle estimate (15→25→45→60m)"}
                className="min-h-11 rounded-md px-1 py-0.5 transition-colors hover:bg-surface-2 hover:text-accent"
              >
                {isVi ? `ước tính ${task.estimatedMinutes}m` : `${task.estimatedMinutes}m estimate`}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(true)}
                disabled={pending}
                aria-label={isVi ? `Xóa ${task.title}` : `Delete ${task.title}`}
                className="flex size-11 items-center justify-center rounded-lg text-danger hover:bg-danger-soft"
              >
                <Trash2 className="size-4" aria-hidden />
              </button>
            </div>
          </details>
        </div>
      </div>

      <TaskInspectorDrawer
        task={task}
        open={inspectorOpen}
        onClose={() => setInspectorOpen(false)}
      />

      <ConfirmDialog
        open={confirmDeleteOpen}
        onClose={() => setConfirmDeleteOpen(false)}
        onConfirm={remove}
        eyebrow={isVi ? "Xóa nhiệm vụ" : "Delete task"}
        title={isVi ? "Xóa nhiệm vụ này?" : "Remove this task?"}
        description={
          isVi ? (
            <>
              Bạn sắp xóa vĩnh viễn{" "}
              <span className="font-medium text-ink">&ldquo;{task.title}&rdquo;</span>. Hành động
              này không thể hoàn tác.
            </>
          ) : (
            <>
              You are about to permanently delete{" "}
              <span className="font-medium text-ink">&ldquo;{task.title}&rdquo;</span>. This action
              cannot be undone.
            </>
          )
        }
        confirmLabel={isVi ? "Xóa nhiệm vụ" : "Delete task"}
        confirmVariant="danger"
        pending={pending}
      />
    </div>
  );
}
