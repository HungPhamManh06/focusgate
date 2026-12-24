"use client";

import {
  Calendar,
  CalendarClock,
  CalendarPlus,
  Check,
  GripVertical,
  Loader2,
  Plus,
  Sparkles,
  Sun,
  Sunrise,
} from "lucide-react";
import { useMemo, useState, useTransition } from "react";
import { addSuggestedTaskToTodayPlanAction } from "@/lib/actions/planner";
import {
  completeTaskAction,
  quickAddScheduledTaskAction,
  rescheduleOverdueToTodayAction,
  rescheduleTaskDateAction,
} from "@/lib/actions/tasks";
import type { Task, TaskKind } from "@/lib/data/types";
import {
  buildUpcomingSchedule,
  computeQuickRescheduleOptions,
} from "@/lib/domain/upcoming-schedule";
import { useLocale } from "@/components/i18n/language-provider";
import { KindBadge } from "@/components/domain/labels";
import { Card, CardContent } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

const VI_WEEKDAYS = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
const EN_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function formatDayHeading(dateIso: string, isToday: boolean, isTomorrow: boolean, isVi: boolean): string {
  const [y, m, d] = dateIso.split("-").map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
  const dow = dt.getUTCDay();
  const shortDate = `${d}/${m}`;
  if (isToday) return isVi ? `Hôm nay · ${VI_WEEKDAYS[dow]} ${shortDate}` : `Today · ${EN_WEEKDAYS[dow]} ${shortDate}`;
  if (isTomorrow) return isVi ? `Ngày mai · ${VI_WEEKDAYS[dow]} ${shortDate}` : `Tomorrow · ${EN_WEEKDAYS[dow]} ${shortDate}`;
  return isVi
    ? `${dow === 0 ? "Chủ nhật" : `Thứ ${dow + 1}`}, ${d} tháng ${m}`
    : `${EN_WEEKDAYS[dow]}, ${d}/${m}`;
}

export function UpcomingPlannerView({
  tasks,
  todayIso,
  todayPlanId,
  todayPlanTaskIds,
}: {
  tasks: Task[];
  todayIso: string;
  todayPlanId: string | null;
  todayPlanTaskIds: string[];
}) {
  const locale = useLocale();
  const isVi = locale === "vi";
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [selectedDay, setSelectedDay] = useState<string>(todayIso);
  const [addingDate, setAddingDate] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [newKind, setNewKind] = useState<TaskKind>("must_do");
  const [reschedulingTaskId, setReschedulingTaskId] = useState<string | null>(null);
  const [dragTaskId, setDragTaskId] = useState<string | null>(null);
  const [dragOverDate, setDragOverDate] = useState<string | null>(null);
  const [customDateJump, setCustomDateJump] = useState("");

  const schedule = useMemo(() => buildUpcomingSchedule(tasks, todayIso, 14), [tasks, todayIso]);
  const quickOptions = useMemo(() => computeQuickRescheduleOptions(todayIso), [todayIso]);
  const inTodayPlanSet = useMemo(() => new Set(todayPlanTaskIds), [todayPlanTaskIds]);

  function handleQuickAddForDate(dateIso: string, e: React.FormEvent) {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title || pending) return;
    startTransition(async () => {
      const res = await quickAddScheduledTaskAction({
        title,
        kind: newKind,
        dueDate: dateIso,
        todayIso,
      });
      if (res.error) {
        toast.push("error", res.error);
      } else {
        setNewTitle("");
        setAddingDate(null);
        toast.push(
          "success",
          isVi ? `Đã lên lịch "${title}" cho ngày ${dateIso.slice(8, 10)}/${dateIso.slice(5, 7)}.` : `Scheduled "${title}" for ${dateIso}.`,
        );
      }
    });
  }

  function handleReschedule(taskId: string, targetDate: string | null) {
    if (pending) return;
    setReschedulingTaskId(null);
    startTransition(async () => {
      const res = await rescheduleTaskDateAction(taskId, targetDate);
      if (res.error) toast.push("error", res.error);
      else {
        toast.push(
          "success",
          targetDate
            ? isVi
              ? `Đã dời lịch sang ${targetDate.slice(8, 10)}/${targetDate.slice(5, 7)}.`
              : `Rescheduled to ${targetDate}.`
            : isVi
              ? "Đã bỏ ngày lên lịch."
              : "Cleared scheduled date.",
        );
      }
    });
  }

  function handleMoveAllOverdueToday() {
    if (pending) return;
    startTransition(async () => {
      const res = await rescheduleOverdueToTodayAction(todayIso);
      if (res.error) toast.push("error", res.error);
      else toast.push("success", isVi ? "Đã dời toàn bộ việc quá hạn sang Hôm nay!" : "Moved all overdue tasks to Today!");
    });
  }

  function handleAddToTodayGate(task: Task) {
    if (pending) return;
    startTransition(async () => {
      const res = await addSuggestedTaskToTodayPlanAction({
        planId: todayPlanId,
        taskId: task.id,
        kind: task.kind,
      });
      if (res.error) toast.push("error", res.error);
      else toast.push("success", isVi ? `Đã nạp "${task.title}" vào Cổng hôm nay.` : `Added "${task.title}" to today's gate.`);
    });
  }

  function handleComplete(task: Task) {
    if (pending) return;
    startTransition(async () => {
      const res = await completeTaskAction(task.id, isVi ? "vi" : "en");
      if (res.error) toast.push("error", res.error);
      else
        toast.push(
          "success",
          res.success ?? (isVi ? `Đã hoàn thành "${task.title}"!` : `Completed "${task.title}"!`),
        );
    });
  }

  function jumpToDay(dateIso: string) {
    setSelectedDay(dateIso);
    const el = document.getElementById(`upcoming-day-${dateIso}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function renderTaskItem(task: Task, dateContextIso: string | null) {
    const isMenuOpen = reschedulingTaskId === task.id;
    const isTodayDue = dateContextIso === todayIso;
    const alreadyInGate = inTodayPlanSet.has(task.id);

    return (
      <li
        key={task.id}
        draggable
        onDragStart={() => setDragTaskId(task.id)}
        onDragEnd={() => {
          setDragTaskId(null);
          setDragOverDate(null);
        }}
        className={cn(
          "group flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line/80 bg-surface px-3 py-2.5 transition-all hover:border-accent/40",
          dragTaskId === task.id && "opacity-50",
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <GripVertical
            className="hidden size-3.5 shrink-0 cursor-grab text-muted/60 group-hover:text-muted sm:block"
            aria-hidden
          />
          <button
            type="button"
            disabled={pending}
            onClick={() => handleComplete(task)}
            title={isVi ? "Đánh dấu hoàn thành" : "Mark complete"}
            className="flex size-6 shrink-0 items-center justify-center rounded-full border border-line text-transparent transition-colors hover:border-success hover:bg-success-soft hover:text-success"
          >
            <Check className="size-3" strokeWidth={2.8} />
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-medium text-ink">{task.title}</p>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-muted">
              <KindBadge kind={task.kind} locale={locale} />
              <span className="tabular-nums">{task.estimatedMinutes}m</span>
              {alreadyInGate && isTodayDue ? (
                <span className="rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-semibold text-success">
                  {isVi ? "Trong Cổng hôm nay" : "In Today's Gate"}
                </span>
              ) : null}
            </div>
          </div>
        </div>

        <div className="relative flex shrink-0 items-center gap-1.5">
          {isTodayDue && !alreadyInGate ? (
            <button
              type="button"
              disabled={pending}
              onClick={() => handleAddToTodayGate(task)}
              className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-accent/35 bg-accent-soft px-3 text-[11.5px] font-semibold text-accent transition-colors hover:bg-accent hover:text-accent-ink"
            >
              <Sparkles className="size-3" />
              {isVi ? "Vào Cổng" : "To Gate"}
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => setReschedulingTaskId(isMenuOpen ? null : task.id)}
            className={cn(
              "inline-flex min-h-9 items-center gap-1 rounded-lg border px-3 text-[11.5px] font-medium transition-colors",
              isMenuOpen
                ? "border-accent bg-accent-soft text-accent"
                : "border-line bg-surface-2/70 text-ink-soft hover:border-accent/40 hover:text-ink",
            )}
          >
            <Calendar className="size-3" />
            {isVi ? "Dời ngày" : "Reschedule"}
          </button>

          {isMenuOpen ? (
            <div className="absolute right-0 top-9 z-40 w-52 rounded-2xl border border-line bg-surface p-2 shadow-lift">
              <p className="px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                {isVi ? "Chọn ngày nhanh" : "Quick schedule"}
              </p>
              <div className="space-y-1">
                {quickOptions.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => handleReschedule(task.id, opt.dateIso)}
                    className="flex min-h-10 w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-[12px] text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink"
                  >
                    <span className="flex items-center gap-1.5">
                      {opt.key === "today" ? (
                        <Sun className="size-3.5 text-warning" />
                      ) : opt.key === "tomorrow" ? (
                        <Sunrise className="size-3.5 text-accent" />
                      ) : (
                        <CalendarClock className="size-3.5 text-muted" />
                      )}
                      {isVi ? opt.labelVi : opt.labelEn}
                    </span>
                    <span className="font-mono text-[10.5px] text-muted">
                      {opt.dateIso.slice(8, 10)}/{opt.dateIso.slice(5, 7)}
                    </span>
                  </button>
                ))}
                <div className="border-t border-line pt-1.5">
                  <input
                    type="date"
                    defaultValue={dateContextIso ?? todayIso}
                    onChange={(e) => {
                      if (e.target.value) handleReschedule(task.id, e.target.value);
                    }}
                    className="w-full rounded-lg border border-line bg-surface-2 px-2 py-1 text-[11.5px] text-ink focus:border-accent focus:outline-none"
                  />
                </div>
                {dateContextIso ? (
                  <button
                    type="button"
                    onClick={() => handleReschedule(task.id, null)}
                    className="w-full rounded-xl px-2.5 py-1 text-left text-[11px] text-muted hover:bg-surface-2 hover:text-danger"
                  >
                    {isVi ? "Bỏ ngày lên lịch" : "Remove date"}
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      </li>
    );
  }

  return (
    <div className="mt-4 space-y-5">
      {/* Top 14-Day Interactive Week Scrubber (Todoist Upcoming Style) */}
      <Card className="overflow-hidden border-line/90">
        <CardContent className="p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[13px] font-semibold text-ink">
                {isVi ? "Lịch chuẩn bị 14 ngày tới" : "Upcoming 14-day schedule"}
              </p>
              <p className="text-[11.5px] text-muted">
                {isVi
                  ? "Bấm chọn ngày để nhảy tới, thêm việc trực tiếp, hoặc dời nhiệm vụ sang ngày khác bằng nút Dời ngày (không cần kéo-thả)."
                  : "Click any day to jump, add tasks inline, or move tasks with the Reschedule button (no dragging needed)."}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <label className="sr-only" htmlFor="upcoming-jump-date">
                {isVi ? "Chọn ngày bất kỳ" : "Jump to date"}
              </label>
              <input
                id="upcoming-jump-date"
                type="date"
                value={customDateJump}
                onChange={(e) => {
                  const val = e.target.value;
                  setCustomDateJump(val);
                  if (val) {
                    setAddingDate(val);
                    jumpToDay(val);
                  }
                }}
                className="h-8 rounded-xl border border-line bg-surface-2 px-2.5 text-[11.5px] text-ink focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
            {schedule.days.map((day) => {
              const active = selectedDay === day.dateIso;
              const dayNum = Number(day.dateIso.slice(8, 10));
              const dowLabel = isVi ? VI_WEEKDAYS[day.dayOfWeek] : EN_WEEKDAYS[day.dayOfWeek];
              const count = day.tasks.length;
              return (
                <button
                  key={day.dateIso}
                  type="button"
                  onClick={() => jumpToDay(day.dateIso)}
                  className={cn(
                    "flex min-w-[54px] shrink-0 flex-col items-center rounded-xl border px-2.5 py-2 transition-all",
                    active
                      ? "border-accent bg-accent text-accent-ink shadow-sm"
                      : day.isToday
                        ? "border-accent/40 bg-accent-soft/60 text-accent hover:bg-accent-soft"
                        : "border-line/80 bg-surface-2/50 text-ink-soft hover:border-accent/40 hover:bg-surface",
                  )}
                >
                  <span className={cn("text-[10px] font-medium", active ? "text-white/85" : "text-muted")}>
                    {dowLabel}
                  </span>
                  <span className="mt-0.5 text-[14px] font-bold tabular-nums">{dayNum}</span>
                  <span className="mt-1 flex h-1.5 items-center gap-0.5">
                    {count > 0 ? (
                      Array.from({ length: Math.min(count, 3) }).map((_, i) => (
                        <span
                          key={i}
                          className={cn(
                            "size-1.5 rounded-full",
                            active ? "bg-white" : "bg-accent",
                          )}
                        />
                      ))
                    ) : (
                      <span className="size-1 rounded-full bg-transparent" />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Overdue Section */}
      {schedule.overdue.length > 0 ? (
        <div className="rounded-2xl border border-danger/30 bg-danger-soft/35 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[13.5px] font-semibold text-danger">
              {isVi
                ? `Quá hạn (${schedule.overdue.length})`
                : `Overdue (${schedule.overdue.length})`}
            </h3>
            <button
              type="button"
              disabled={pending}
              onClick={handleMoveAllOverdueToday}
              className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-danger px-3 text-[11.5px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {pending ? <Loader2 className="size-3 animate-spin" /> : <CalendarClock className="size-3" />}
              {isVi ? "Dời tất cả sang Hôm nay" : "Reschedule all to Today"}
            </button>
          </div>
          <ul className="space-y-2">
            {schedule.overdue.map((task) => renderTaskItem(task, task.dueDate?.slice(0, 10) ?? null))}
          </ul>
        </div>
      ) : null}

      {/* Day-by-Day Vertical Upcoming Feed */}
      <div className="space-y-3">
        {schedule.days.map((day) => {
          const isAddingHere = addingDate === day.dateIso;
          const isDropTarget = dragOverDate === day.dateIso;
          return (
            <section
              key={day.dateIso}
              id={`upcoming-day-${day.dateIso}`}
              onDragOver={(e) => {
                e.preventDefault();
                if (dragOverDate !== day.dateIso) setDragOverDate(day.dateIso);
              }}
              onDragLeave={() => {
                if (dragOverDate === day.dateIso) setDragOverDate(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setDragOverDate(null);
                if (dragTaskId) {
                  handleReschedule(dragTaskId, day.dateIso);
                  setDragTaskId(null);
                }
              }}
              className={cn(
                "scroll-mt-24 rounded-2xl border bg-surface/95 p-4 transition-all",
                isDropTarget
                  ? "border-accent bg-accent-soft/30 ring-2 ring-accent/25"
                  : day.isToday
                    ? "border-accent/35 shadow-xs"
                    : "border-line/85",
              )}
            >
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3
                    className={cn(
                      "text-[13.5px] font-semibold",
                      day.isToday ? "text-accent" : "text-ink",
                    )}
                  >
                    {formatDayHeading(day.dateIso, day.isToday, day.isTomorrow, isVi)}
                  </h3>
                  {day.tasks.length > 0 ? (
                    <span className="rounded-full bg-surface-2 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-muted tabular-nums">
                      {day.tasks.length}
                    </span>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAddingDate(isAddingHere ? null : day.dateIso);
                    setNewTitle("");
                  }}
                  className="inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-[11.5px] font-medium text-muted transition-colors hover:bg-accent-soft/70 hover:text-accent"
                >
                  <Plus className="size-3.5" />
                  {isVi ? "Thêm việc" : "Add task"}
                </button>
              </div>

              {day.tasks.length > 0 ? (
                <ul className="space-y-2">{day.tasks.map((t) => renderTaskItem(t, day.dateIso))}</ul>
              ) : !isAddingHere ? (
                <p className="text-[11.5px] text-muted/80">
                  {isVi
                    ? "Trống — bấm + Thêm việc hoặc kéo thả nhiệm vụ vào ngày này."
                    : "Clear — click + Add task or drag a task here."}
                </p>
              ) : null}

              {isAddingHere ? (
                <form
                  onSubmit={(e) => handleQuickAddForDate(day.dateIso, e)}
                  className="mt-2.5 flex flex-wrap items-center gap-2 rounded-xl border border-accent/40 bg-surface-2/60 p-2"
                >
                  <input
                    type="text"
                    autoFocus
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder={
                      isVi
                        ? "Nhập tên nhiệm vụ cho ngày này…"
                        : "Task title for this day…"
                    }
                    className="h-8 min-w-[180px] flex-1 bg-transparent px-2 text-[13px] text-ink placeholder:text-muted/75 focus:outline-none"
                  />
                  <select
                    value={newKind}
                    onChange={(e) => setNewKind(e.target.value as TaskKind)}
                    className="h-8 rounded-lg border border-line bg-surface px-2 text-[11.5px] text-ink"
                  >
                    <option value="must_do">{isVi ? "Bắt buộc" : "Must-do"}</option>
                    <option value="should_do">{isVi ? "Nên làm" : "Should-do"}</option>
                    <option value="bonus">{isVi ? "Thưởng" : "Bonus"}</option>
                  </select>
                  <button
                    type="submit"
                    disabled={pending || !newTitle.trim()}
                    className="inline-flex h-8 items-center gap-1 rounded-lg bg-accent px-3 text-[12px] font-semibold text-accent-ink transition-opacity hover:opacity-95 disabled:opacity-40"
                  >
                    {pending ? <Loader2 className="size-3.5 animate-spin" /> : <CalendarPlus className="size-3.5" />}
                    {isVi ? "Lưu" : "Save"}
                  </button>
                </form>
              ) : null}
            </section>
          );
        })}
      </div>

      {/* Later (>14 days) */}
      {schedule.later.length > 0 ? (
        <section className="rounded-2xl border border-line bg-surface p-4">
          <h3 className="mb-2.5 text-[13.5px] font-semibold text-ink">
            {isVi ? `Xa hơn (${schedule.later.length})` : `Later (${schedule.later.length})`}
          </h3>
          <ul className="space-y-2">
            {schedule.later.map((task) => renderTaskItem(task, task.dueDate?.slice(0, 10) ?? null))}
          </ul>
        </section>
      ) : null}

      {/* Unscheduled Backlog Quick-Schedule */}
      {schedule.unscheduled.length > 0 ? (
        <section className="rounded-2xl border border-dashed border-line bg-surface-2/40 p-4">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <h3 className="text-[13px] font-semibold text-ink-soft">
              {isVi
                ? `Chưa lên ngày (${schedule.unscheduled.length}) — kéo lên hoặc bấm "Dời ngày"`
                : `Unscheduled (${schedule.unscheduled.length}) — drag up or click Reschedule`}
            </h3>
          </div>
          <ul className="space-y-2">
            {schedule.unscheduled.slice(0, 8).map((task) => renderTaskItem(task, null))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
