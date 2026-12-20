"use client";

import Link from "next/link";
import { ArrowRight, Award, CalendarArrowUp, Check, MoonStar, Sparkles, X } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { completeTaskAction } from "@/lib/actions/tasks";
import { rolloverSelectedTasksAction, rolloverTasksAction } from "@/lib/actions/v2";
import { addDaysIso } from "@/lib/domain/upcoming-schedule";
import { formatMinutes } from "@/lib/data/format";
import type { PlanTask } from "@/lib/data/types";
import { useLocale } from "@/components/i18n/language-provider";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

export function EveningWrapupTrigger({
  focusMinutes,
  completedCount,
  earnedMinutes,
  remainingTasks,
}: {
  focusMinutes: number;
  completedCount: number;
  earnedMinutes: number | null;
  remainingTasks: PlanTask[];
}) {
  const isVi = useLocale() === "vi";
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [sealed, setSealed] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [movedIds, setMovedIds] = useState<string[]>([]);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const movedSet = new Set(movedIds);
  const selectableTasks = remainingTasks.filter((t) => !movedSet.has(t.taskId));
  const selectedSet = new Set(selectedIds);
  const activeSelectedIds = selectableTasks
    .map((t) => t.taskId)
    .filter((id) => selectedSet.has(id));

  function toggleSelect(taskId: string) {
    setSelectedIds((prev) =>
      prev.includes(taskId) ? prev.filter((id) => id !== taskId) : [...prev, taskId],
    );
  }

  function toggleSelectAll() {
    if (activeSelectedIds.length === selectableTasks.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(selectableTasks.map((t) => t.taskId));
    }
  }

  function finishTask(taskId: string) {
    startTransition(async () => {
      const res = await completeTaskAction(taskId);
      if (res.error) toast.push("error", res.error);
      else {
        setSelectedIds((prev) => prev.filter((id) => id !== taskId));
        toast.push("success", isVi ? "Đã đánh dấu xong!" : "Marked done!");
      }
    });
  }

  function moveTasksToTomorrow(taskIds: string[]) {
    if (pending || taskIds.length === 0) return;
    const todayLocal = new Date().toISOString().slice(0, 10);
    const tomorrowLocal = addDaysIso(todayLocal, 1);
    startTransition(async () => {
      const res = await rolloverSelectedTasksAction(taskIds, tomorrowLocal);
      if (res.error) toast.push("error", res.error);
      else {
        setMovedIds((prev) => Array.from(new Set([...prev, ...taskIds])));
        setSelectedIds((prev) => prev.filter((id) => !taskIds.includes(id)));
        toast.push(
          "success",
          isVi
            ? `Đã chuyển ${taskIds.length} việc sang ngày mai!`
            : `Moved ${taskIds.length} task${taskIds.length === 1 ? "" : "s"} to tomorrow!`,
        );
      }
    });
  }

  function rollRemainingToTomorrow() {
    if (pending || selectableTasks.length === 0) return;
    if (activeSelectedIds.length > 0) {
      moveTasksToTomorrow(activeSelectedIds);
      return;
    }
    const todayLocal = new Date().toISOString().slice(0, 10);
    const tomorrowLocal = addDaysIso(todayLocal, 1);
    startTransition(async () => {
      const res = await rolloverTasksAction(todayLocal, tomorrowLocal);
      if (res.error) toast.push("error", res.error);
      else {
        setMovedIds((prev) =>
          Array.from(new Set([...prev, ...selectableTasks.map((t) => t.taskId)])),
        );
        setSelectedIds([]);
        toast.push(
          "success",
          isVi
            ? `Đã chuyển tất cả ${selectableTasks.length} việc chưa xong sang ngày mai!`
            : `Rolled all ${selectableTasks.length} unfinished tasks to tomorrow!`,
        );
      }
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-[12px] font-medium leading-none text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink"
      >
        <MoonStar className="size-3.5 text-accent" />
        {isVi ? "Tổng kết ngày" : "Evening wrap-up"}
      </button>

      {open && typeof document !== "undefined"
        ? createPortal(
            <div
              className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
              role="dialog"
              aria-modal="true"
              aria-label={isVi ? "Tổng kết cuối ngày" : "Evening wrap-up"}
              onClick={(e) => {
                if (e.target === e.currentTarget) setOpen(false);
              }}
            >
          <div className="fg-animate-in relative w-full max-w-lg overflow-hidden rounded-3xl border border-line bg-surface/95 shadow-2xl backdrop-blur-xl">
            <div className="bg-gradient-to-br from-ink/5 via-surface to-accent-soft/50 px-6 pb-5 pt-6">
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close"
                className="absolute right-4 top-4 flex size-8 items-center justify-center rounded-full text-muted hover:bg-surface-2 hover:text-ink"
              >
                <X className="size-4" />
              </button>

              <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-2.5 py-0.5 text-[11px] font-semibold text-accent">
                <MoonStar className="size-3.5" />
                {isVi ? "Nghi thức cuối ngày · Day in Review" : "Evening Ritual · Day in Review"}
              </span>

              <h2 className="mt-2.5 font-display text-[28px] leading-tight text-ink">
                {isVi ? "Khép lại một ngày kỷ luật." : "Close today with intention."}
              </h2>

              <div className="mt-4 grid grid-cols-3 gap-2.5">
                <div className="rounded-2xl border border-line bg-surface p-3">
                  <p className="text-[10.5px] text-muted">{isVi ? "Tập trung" : "Focus"}</p>
                  <p className="mt-0.5 font-display text-[22px] tabular-nums text-ink">
                    {formatMinutes(focusMinutes)}
                  </p>
                </div>
                <div className="rounded-2xl border border-line bg-surface p-3">
                  <p className="text-[10.5px] text-muted">{isVi ? "Đã xong" : "Completed"}</p>
                  <p className="mt-0.5 font-display text-[22px] tabular-nums text-success">
                    {completedCount}
                  </p>
                </div>
                <div className="rounded-2xl border border-line bg-surface p-3">
                  <p className="text-[10.5px] text-muted">{isVi ? "Ví thưởng" : "Wallet"}</p>
                  <p className="mt-0.5 font-display text-[22px] tabular-nums text-accent">
                    {earnedMinutes === null ? "—" : formatMinutes(earnedMinutes)}
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-4 px-6 py-5">
              {remainingTasks.length > 0 ? (
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[12px] font-semibold text-ink">
                      {isVi
                        ? `Còn ${remainingTasks.length} việc chưa hoàn thành hôm nay:`
                        : `${remainingTasks.length} unfinished tasks today:`}
                    </p>
                    {selectableTasks.length > 1 ? (
                      <button
                        type="button"
                        onClick={toggleSelectAll}
                        className="text-[11px] font-medium text-accent hover:underline"
                      >
                        {activeSelectedIds.length === selectableTasks.length
                          ? isVi
                            ? "Bỏ chọn"
                            : "Clear"
                          : isVi
                            ? "Chọn tất cả"
                            : "Select all"}
                      </button>
                    ) : null}
                  </div>
                  <div className="mt-2 max-h-52 space-y-1.5 overflow-y-auto pr-1">
                    {remainingTasks.map((pt) => {
                      const isMoved = movedSet.has(pt.taskId);
                      const isChecked = selectedSet.has(pt.taskId) && !isMoved;
                      return (
                        <div
                          key={pt.id}
                          className={cn(
                            "flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[12.5px] transition-colors",
                            isMoved
                              ? "border-accent/25 bg-accent-soft/35"
                              : isChecked
                                ? "border-accent/45 bg-accent-soft/50"
                                : "border-line bg-surface-2/60",
                          )}
                        >
                          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              disabled={pending || isMoved}
                              onChange={() => toggleSelect(pt.taskId)}
                              aria-label={
                                isVi
                                  ? `Chọn "${pt.title}" để chuyển sang ngày mai`
                                  : `Select "${pt.title}" to move to tomorrow`
                              }
                              className="size-3.5 shrink-0 rounded border-line accent-[var(--color-accent)]"
                            />
                            <span className={cn("truncate text-ink", isMoved && "text-muted")}>
                              {pt.title}
                            </span>
                          </label>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {isMoved ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2.5 py-0.5 text-[10.5px] font-semibold text-accent">
                                <CalendarArrowUp className="size-3" />
                                {isVi ? "Đã hẹn mai ✓" : "Moved ✓"}
                              </span>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  disabled={pending}
                                  onClick={() => moveTasksToTomorrow([pt.taskId])}
                                  title={
                                    isVi
                                      ? "Chuyển riêng việc này sang ngày mai"
                                      : "Move only this task to tomorrow"
                                  }
                                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-line bg-surface px-2 py-0.5 text-[11px] font-medium text-ink-soft transition-colors hover:border-accent/40 hover:bg-accent-soft hover:text-accent disabled:opacity-50"
                                >
                                  <ArrowRight className="size-3" />
                                  {isVi ? "Mai" : "Tmrw"}
                                </button>
                                <button
                                  type="button"
                                  disabled={pending}
                                  onClick={() => finishTask(pt.taskId)}
                                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-success/40 bg-success-soft px-2.5 py-0.5 text-[11px] font-medium text-success transition-colors hover:bg-success hover:text-white disabled:opacity-50"
                                >
                                  <Check className="size-3" /> {isVi ? "Xong" : "Done"}
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-success/30 bg-success-soft/50 px-4 py-3 text-[12.5px] text-success">
                  {isVi
                    ? "Bạn đã hoàn thành toàn bộ kế hoạch hôm nay. Hãy nghỉ ngơi thật trọn vẹn!"
                    : "You finished every planned task today. Enjoy your well-earned rest!"}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
                {sealed ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="fg-animate-in inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-3 py-1 text-[12px] font-semibold text-amber-600 dark:text-amber-400">
                      <Award className="size-4" />
                      {isVi ? "Đã đóng dấu hoàn tất ngày hôm nay!" : "Today sealed & archived!"}
                    </span>
                    <Link
                      href="/relax"
                      onClick={() => setOpen(false)}
                      className="inline-flex items-center gap-1 rounded-full border border-accent/30 bg-accent-soft px-2.5 py-1 text-[11.5px] font-medium text-accent transition-colors hover:bg-accent hover:text-accent-ink"
                    >
                      <Sparkles className="size-3" />
                      {isVi ? "Thư giãn trước ngủ" : "Bedtime Chill"}
                    </Link>
                  </div>
                ) : selectableTasks.length > 0 ? (
                  <Button
                    type="button"
                    variant={activeSelectedIds.length > 0 ? "primary" : "outline"}
                    size="sm"
                    disabled={pending}
                    onClick={rollRemainingToTomorrow}
                  >
                    {activeSelectedIds.length > 0
                      ? isVi
                        ? `Chuyển ${activeSelectedIds.length} việc đã chọn sang ngày mai`
                        : `Move ${activeSelectedIds.length} selected to tomorrow`
                      : isVi
                        ? `Chuyển tất cả (${selectableTasks.length}) sang ngày mai`
                        : `Roll all (${selectableTasks.length}) to tomorrow`}
                    <ArrowRight className="size-3.5" />
                  </Button>
                ) : (
                  <span className="text-[11.5px] text-muted">
                    {isVi ? "Sẵn sàng kết thúc ngày?" : "Ready to close the ledger?"}
                  </span>
                )}

                <Button
                  type="button"
                  variant="accent"
                  size="sm"
                  onClick={() => {
                    if (!sealed) {
                      setSealed(true);
                      toast.push(
                        "success",
                        isVi ? "Đã đóng dấu tổng kết ngày!" : "Evening seal stamped!",
                      );
                    } else {
                      setOpen(false);
                    }
                  }}
                  className={cn(sealed && "bg-success hover:bg-success")}
                >
                  <Sparkles className="size-3.5" />
                  {sealed
                    ? isVi
                      ? "Đóng lại"
                      : "Done"
                    : isVi
                      ? "Đóng dấu kết thúc ngày"
                      : "Stamp day complete"}
                </Button>
              </div>
            </div>
          </div>
        </div>,
            document.body,
          )
        : null}
    </>
  );
}
