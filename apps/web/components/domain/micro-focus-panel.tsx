"use client";

import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Flame,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Timer,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { formatFocusDuration } from "@/lib/domain/focus-tracking";
import {
  MOMENTUM_LADDER_MINUTES,
  formatCountdownClock,
  nextMomentumStageMinutes,
} from "@/lib/domain/momentum-system";
import { cn } from "@/lib/utils";

export interface MicroFocusActiveState {
  sessionId: string;
  sessionType: "micro_focus_1m" | "quick_focus_2m" | "momentum_focus_5m";
  plannedMinutes: number;
  startedAt: string;
  status: "running" | "paused";
  pausedAt: string | null;
  pausedSeconds: number;
  taskId: string | null;
  taskTitle: string | null;
  smallAction: string;
}

export interface MicroFocusCompletedState {
  sessionId: string;
  sessionType: "micro_focus_1m" | "quick_focus_2m" | "momentum_focus_5m";
  plannedMinutes: number;
  activeSeconds: number;
  taskId: string | null;
  taskTitle: string | null;
  smallAction: string;
}

export interface MicroFocusTaskOption {
  id: string;
  title: string;
}

interface MicroFocusPanelProps {
  isVi: boolean;
  hydrating: boolean;
  blockedByOtherSession: boolean;
  error: string | null;
  busy: boolean;
  tasks: MicroFocusTaskOption[];
  contextTaskId: string | null;
  stageMinutes: number;
  onStageChange: (minutes: number) => void;
  selectedTaskId: string;
  onSelectTaskId: (id: string) => void;
  smallAction: string;
  onSmallActionChange: (value: string) => void;
  active: MicroFocusActiveState | null;
  activeSeconds: number;
  remainingSeconds: number;
  completed: MicroFocusCompletedState | null;
  chainReachedMinutes: number;
  onStart: (minutes: number) => void;
  onPause: () => void;
  onResume: () => void;
  onFinishEarly: () => void;
  onCancel: () => void;
  onContinueChain: (minutes: number) => void;
  onFinishChain: () => void;
}

function stageButtonLabel(minutes: number, isVi: boolean): string {
  if (minutes === 1) return isVi ? "1 phút" : "1 min";
  return isVi ? `${minutes} phút` : `${minutes} min`;
}

export function MicroFocusPanel({
  isVi,
  hydrating,
  blockedByOtherSession,
  error,
  busy,
  tasks,
  contextTaskId,
  stageMinutes,
  onStageChange,
  selectedTaskId,
  onSelectTaskId,
  smallAction,
  onSmallActionChange,
  active,
  activeSeconds,
  remainingSeconds,
  completed,
  chainReachedMinutes,
  onStart,
  onPause,
  onResume,
  onFinishEarly,
  onCancel,
  onContinueChain,
  onFinishChain,
}: MicroFocusPanelProps) {
  const [confirmStart, setConfirmStart] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [pendingStage, setPendingStage] = useState<number | null>(null);

  const nextStage = completed
    ? nextMomentumStageMinutes(completed.plannedMinutes)
    : null;
  const currentTask = tasks.find((task) => task.id === selectedTaskId) ?? null;
  const contextTask = contextTaskId
    ? (tasks.find((task) => task.id === contextTaskId) ?? null)
    : null;
  const selectValue = currentTask?.id ?? "";

  useEffect(() => {
    setConfirmStart(false);
    setConfirmCancel(false);
  }, [stageMinutes, active?.sessionId, completed?.sessionId]);

  useEffect(() => {
    setPendingStage(null);
  }, [completed?.sessionId]);

  const plannedSeconds = active ? active.plannedMinutes * 60 : 0;
  const progressPct =
    active && plannedSeconds > 0
      ? Math.min(100, Math.max(0, Math.round((activeSeconds / plannedSeconds) * 100)))
      : 0;
  const recordedLabel = completed
    ? completed.activeSeconds > 0
      ? formatFocusDuration(completed.activeSeconds)
      : "0s"
    : "";
  const isStageOne = stageMinutes === 1;
  const title = active
    ? active.sessionType === "micro_focus_1m"
      ? isVi
        ? "Đang bắt đầu 1 phút"
        : "1-minute launch in progress"
      : isVi
        ? `Đang tiếp đà ${active.plannedMinutes} phút`
        : `${active.plannedMinutes}-minute momentum in progress`
    : completed
      ? isVi
        ? "Bạn đã bắt đầu được rồi."
        : "You have started."
      : isStageOne
        ? isVi
          ? "Chỉ 1 phút thôi!"
          : "Just 1 minute!"
        : isVi
          ? `Bắt đầu ${stageMinutes} phút`
          : `Start ${stageMinutes} minutes`;

  const subtitle = active
    ? isVi
      ? "Thời gian tạm dừng không được tính. Bạn có thể kết thúc bất cứ lúc nào."
      : "Paused time is not counted. You can finish at any time."
    : completed
      ? isVi
        ? "Không có phiên nào tự chạy. Bạn chọn bước tiếp theo."
        : "No session starts automatically. You choose the next step."
      : isStageOne
        ? isVi
          ? "Bạn không cần hoàn thành công việc. Chỉ cần bắt đầu."
          : "You do not need to finish the work. Just start."
        : isVi
          ? "Một bước nhỏ nữa thôi. Bạn vẫn có thể dừng bất cứ lúc nào."
          : "One more small step. You can still stop at any time.";

  const handleStageSelect = (minutes: number) => {
    if (active || completed || busy) return;
    setConfirmStart(false);
    onStageChange(minutes);
  };

  const handleStartClick = () => {
    if (busy || hydrating || blockedByOtherSession) return;
    if (stageMinutes === 1) {
      onStart(1);
      return;
    }
    setConfirmStart(true);
  };

  return (
    <section
      className="mt-4 space-y-3"
      aria-label={isVi ? "1-Minute Launch và Momentum" : "1-Minute Launch and Momentum"}
    >
      <div className="relative overflow-hidden rounded-2xl border border-cyan-400/25 bg-gradient-to-br from-cyan-500/15 via-violet-500/10 to-surface-2 p-4 sm:p-5">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-24 right-0 size-52 rounded-full bg-cyan-400/15 blur-3xl"
        />
        <div className="relative">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/35 bg-cyan-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.14em] text-cyan-200">
            <Flame className="size-3" />
            {isVi ? "Momentum · Khởi động nhẹ" : "Momentum · Start small"}
          </span>
          <h3 className="mt-2 text-[21px] font-extrabold leading-tight text-ink sm:text-[23px]">
            {title}
          </h3>
          <p className="mt-1 max-w-md text-[12px] leading-relaxed text-ink-soft sm:text-[12.5px]">
            {subtitle}
          </p>
        </div>
      </div>

      {hydrating ? (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center justify-center gap-2 rounded-2xl border border-line bg-surface-2/60 px-4 py-8 text-[12px] text-muted"
        >
          <Loader2 className="size-4 animate-spin text-accent" />
          {isVi
            ? "Đang kiểm tra phiên đang chạy…"
            : "Checking for an active session…"}
        </div>
      ) : (
        <>
          <div
            role="group"
            aria-label={isVi ? "Thang Momentum" : "Momentum ladder"}
            className="grid grid-cols-5 gap-1.5"
          >
            {MOMENTUM_LADDER_MINUTES.map((minutes) => {
              const selected = !active && !completed && stageMinutes === minutes;
              const current = active?.plannedMinutes === minutes;
              const reached = chainReachedMinutes >= minutes;
              const staticChip = Boolean(active || completed);
              const className = cn(
                "flex min-h-10 flex-col items-center justify-center rounded-xl border px-1.5 py-1.5 text-[11px] font-bold transition-colors",
                selected || current
                  ? "border-accent bg-accent text-accent-ink shadow-sm"
                  : reached
                    ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                    : "border-line bg-surface-2 text-ink-soft",
                !staticChip &&
                  !selected &&
                  "hover:border-accent/50 hover:text-ink",
              );
              const content = (
                <>
                  <span className="flex items-center gap-1 leading-none">
                    {reached && !selected && !current ? (
                      <Check className="size-3" aria-hidden />
                    ) : null}
                    {minutes}m
                  </span>
                  <span className="mt-0.5 text-[9px] font-semibold uppercase tracking-wide opacity-70">
                    {minutes === 1
                      ? isVi
                        ? "Bắt đầu"
                        : "Start"
                      : minutes === 25
                        ? isVi
                          ? "Sâu"
                          : "Deep"
                        : isVi
                          ? "Tiếp đà"
                          : "Next"}
                  </span>
                </>
              );
              if (staticChip) {
                return (
                  <div
                    key={minutes}
                    className={className}
                    aria-current={current ? "step" : undefined}
                  >
                    {content}
                  </div>
                );
              }
              return (
                <button
                  key={minutes}
                  type="button"
                  onClick={() => handleStageSelect(minutes)}
                  disabled={busy}
                  aria-pressed={selected}
                  aria-label={
                    isVi
                      ? `Chọn phiên ${minutes} phút`
                      : `Choose ${minutes}-minute session`
                  }
                  className={cn(
                    className,
                    "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50",
                  )}
                >
                  {content}
                </button>
              );
            })}
          </div>

          {error ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-400/35 bg-rose-500/10 px-3 py-2.5 text-[12px] leading-relaxed text-rose-200"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : null}

          {blockedByOtherSession ? (
            <div
              role="status"
              className="flex items-start gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2.5 text-[12px] leading-relaxed text-amber-100"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <span>
                {isVi
                  ? "Bạn đang có một phiên tập trung khác chạy. Hãy kết thúc hoặc hủy phiên đó trước khi bắt đầu phiên ngắn mới."
                  : "Another focus session is active. Finish or cancel it before starting a new short session."}
              </span>
            </div>
          ) : null}

          {active ? (
            <div className="space-y-3 rounded-2xl border border-line bg-surface-2/70 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-wider",
                    active.status === "paused"
                      ? "border-amber-400/35 bg-amber-500/15 text-amber-200"
                      : "border-cyan-400/35 bg-cyan-500/15 text-cyan-200",
                  )}
                >
                  <span
                    className={cn(
                      "size-1.5 rounded-full",
                      active.status === "paused" ? "bg-amber-300" : "bg-cyan-300",
                    )}
                    aria-hidden
                  />
                  {active.status === "paused"
                    ? isVi
                      ? "Đang tạm dừng"
                      : "Paused"
                    : isVi
                      ? "Đang tập trung"
                      : "Focusing"}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-1 text-[10.5px] font-semibold text-muted">
                  <Clock className="size-3" />
                  {active.plannedMinutes} {isVi ? "phút dự kiến" : "min planned"}
                </span>
              </div>

              <div className="text-center">
                <p
                  role="timer"
                  aria-label={
                    isVi
                      ? `Còn ${formatCountdownClock(remainingSeconds)}`
                      : `${formatCountdownClock(remainingSeconds)} remaining`
                  }
                  className="font-mono text-[52px] font-extrabold leading-none tracking-tight text-ink tabular-nums sm:text-[60px]"
                >
                  {formatCountdownClock(remainingSeconds)}
                </p>
                <p className="mt-1.5 text-[11px] text-muted tabular-nums">
                  {isVi
                    ? `Đã tập trung ${formatFocusDuration(activeSeconds)} (${Math.floor(activeSeconds)}s thực tế)`
                    : `${formatFocusDuration(activeSeconds)} focused (${Math.floor(activeSeconds)}s active)`}
                </p>
              </div>

              <div
                className="h-2 w-full overflow-hidden rounded-full bg-surface"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progressPct}
                aria-label={isVi ? "Tiến độ phiên" : "Session progress"}
              >
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-violet-400 transition-[width] duration-500 ease-linear motion-reduce:transition-none"
                  style={{ width: `${progressPct}%` }}
                />
              </div>

              <div className="rounded-xl border border-line bg-surface px-3 py-2.5">
                <p className="flex items-start gap-2 text-[12.5px] font-semibold text-ink">
                  <Timer className="mt-0.5 size-4 shrink-0 text-accent" />
                  <span className="min-w-0 break-words">
                    {active.taskTitle ??
                      (isVi ? "Tập trung tự do" : "Free focus")}
                  </span>
                </p>
                {active.smallAction ? (
                  <p className="mt-1 pl-6 text-[11.5px] leading-relaxed text-muted">
                    “{active.smallAction}”
                  </p>
                ) : null}
              </div>

              {active.pausedSeconds > 0 || active.status === "paused" ? (
                <p className="text-center text-[11px] leading-relaxed text-amber-200/85">
                  {isVi
                    ? `⏸ Thời gian tạm dừng không được tính${active.pausedSeconds > 0 ? ` (${Math.round(active.pausedSeconds)}s)` : ""}.`
                    : `⏸ Paused time is excluded${active.pausedSeconds > 0 ? ` (${Math.round(active.pausedSeconds)}s)` : ""}.`}
                </p>
              ) : null}

              <div className="grid gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={active.status === "running" ? onPause : onResume}
                  disabled={busy}
                  className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-accent/45 bg-accent-soft/50 px-3.5 py-2 text-[12px] font-bold text-accent transition-colors hover:bg-accent hover:text-accent-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50"
                >
                  {active.status === "running" ? (
                    <Pause className="size-4" />
                  ) : (
                    <Play className="size-4 fill-current" />
                  )}
                  {active.status === "running"
                    ? isVi
                      ? "Tạm dừng"
                      : "Pause"
                    : isVi
                      ? "Tiếp tục"
                      : "Resume"}
                </button>
                <button
                  type="button"
                  onClick={onFinishEarly}
                  disabled={busy}
                  className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-accent px-3.5 py-2 text-[12px] font-extrabold text-accent-ink shadow-md transition-all hover:opacity-95 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50"
                >
                  <Square className="size-3.5 fill-current" />
                  {isVi ? "Kết thúc" : "Finish"}
                </button>
                {!confirmCancel ? (
                  <button
                    type="button"
                    onClick={() => setConfirmCancel(true)}
                    disabled={busy}
                    className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-[12px] font-semibold text-muted transition-colors hover:border-rose-400/45 hover:text-rose-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50"
                  >
                    <X className="size-3.5" />
                    {isVi ? "Hủy phiên" : "Cancel session"}
                  </button>
                ) : (
                  <div className="sm:col-span-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-400/35 bg-rose-500/10 px-3 py-2.5">
                      <p className="text-[11.5px] leading-relaxed text-rose-100">
                        {isVi
                          ? "Hủy phiên này? Không có thời gian nào được tính."
                          : "Cancel this session? No time will be counted."}
                      </p>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmCancel(false);
                            onCancel();
                          }}
                          disabled={busy}
                          className="min-h-10 rounded-lg bg-rose-500 px-3 py-1.5 text-[11.5px] font-bold text-white hover:bg-rose-400 disabled:opacity-50"
                        >
                          {isVi ? "Xác nhận hủy" : "Confirm cancel"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmCancel(false)}
                          className="min-h-10 rounded-lg border border-line bg-surface px-3 py-1.5 text-[11.5px] font-semibold text-ink"
                        >
                          {isVi ? "Giữ phiên" : "Keep session"}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
              <p className="text-center text-[10.5px] leading-relaxed text-muted">
                {isVi
                  ? "Bạn có thể dừng bất cứ lúc nào. Thời gian làm việc thực được tính vào tổng hôm nay."
                  : "Stopping at any time is valid. Active work time counts toward today's total."}
              </p>
            </div>
          ) : completed ? (
            <div className="space-y-3 rounded-2xl border border-emerald-400/30 bg-gradient-to-br from-emerald-500/10 via-surface-2 to-surface-2 p-4">
              <div className="text-center">
                <span className="fg-animate-check mx-auto flex size-12 items-center justify-center rounded-full border border-emerald-300/40 bg-emerald-500/20 text-emerald-300">
                  <CheckCircle2 className="size-6" />
                </span>
                <p className="mt-2.5 text-[13px] font-extrabold leading-snug text-ink sm:text-[14px]">
                  {completed.plannedMinutes === 1
                    ? isVi
                      ? "Bạn đã bắt đầu được rồi. Tiếp tục thêm 5 phút nhé?"
                      : "You have started. Continue for 5 more minutes?"
                    : nextStage
                      ? isVi
                        ? `Bạn đã hoàn thành ${completed.plannedMinutes} phút. Tiếp tục thêm ${nextStage} phút nhé?`
                        : `You completed ${completed.plannedMinutes} minutes. Continue for ${nextStage} more?`
                      : isVi
                        ? "Bạn đã hoàn thành 25 phút!"
                        : "You completed 25 minutes!"}
                </p>
                <p className="mt-1 text-[11.5px] text-muted">
                  {isVi
                    ? `Đã ghi ${recordedLabel} (${completed.activeSeconds}s) vào thời gian tập trung hôm nay.`
                    : `Recorded ${recordedLabel} (${completed.activeSeconds}s) toward today's focus time.`}
                </p>
              </div>

              <div className="rounded-xl border border-line bg-surface px-3 py-2.5">
                <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted">
                  {isVi ? "Việc được giữ cho bước tiếp theo" : "Task kept for the next step"}
                </p>
                <p className="mt-1 flex items-start gap-2 text-[12.5px] font-semibold text-ink">
                  <Timer className="mt-0.5 size-4 shrink-0 text-accent" />
                  <span className="min-w-0 break-words">
                    {completed.taskTitle ??
                      (isVi ? "Tập trung tự do" : "Free focus")}
                  </span>
                </p>
                {completed.smallAction ? (
                  <p className="mt-1 pl-6 text-[11.5px] leading-relaxed text-muted">
                    “{completed.smallAction}”
                  </p>
                ) : null}
                {tasks.length > 0 ? (
                  <label className="mt-2.5 block">
                    <span className="text-[11px] text-muted">
                      {isVi ? "Đổi việc cho bước tiếp theo (tùy chọn)" : "Change task for the next step (optional)"}
                    </span>
                    <select
                      value={selectValue}
                      onChange={(event) => onSelectTaskId(event.target.value)}
                      disabled={busy}
                      className="mt-1 min-h-11 w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-[12px] font-semibold text-ink focus:border-accent focus:outline-none disabled:opacity-50"
                    >
                      <option value="">
                        {isVi ? "Tập trung tự do (không gắn việc)" : "Free focus (no task)"}
                      </option>
                      {tasks.map((task) => (
                        <option key={task.id} value={task.id}>
                          {task.title}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <p className="mt-1.5 text-[11px] text-muted">
                    {isVi
                      ? "Chưa có việc nào đang mở — bạn vẫn có thể tiếp tục tập trung tự do."
                      : "No open tasks — you can still continue with free focus."}
                  </p>
                )}
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                {nextStage ? (
                  <button
                    type="button"
                    onClick={() => onContinueChain(nextStage)}
                    disabled={busy}
                    className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-500 px-4 py-3 text-[12.5px] font-extrabold text-white shadow-[0_8px_24px_-12px_rgba(34,211,238,.9)] transition-transform hover:scale-[1.01] active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50"
                  >
                    <Play className="size-4 fill-current" />
                    {completed.plannedMinutes === 1
                      ? isVi
                        ? "Tiếp tục 5 phút"
                        : "Continue for 5 minutes"
                      : isVi
                        ? `Tiếp tục thêm ${nextStage} phút`
                        : `Continue for ${nextStage} minutes`}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onContinueChain(completed.plannedMinutes)}
                    disabled={busy}
                    className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-500 px-4 py-3 text-[12.5px] font-extrabold text-white shadow-[0_8px_24px_-12px_rgba(34,211,238,.9)] transition-transform hover:scale-[1.01] active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50"
                  >
                    <RotateCcw className="size-4" />
                    {isVi
                      ? `Lặp lại ${completed.plannedMinutes} phút`
                      : `Repeat ${completed.plannedMinutes} minutes`}
                  </button>
                )}
                {nextStage ? (
                  <button
                    type="button"
                    onClick={() => onContinueChain(completed.plannedMinutes)}
                    disabled={busy}
                    className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-4 py-3 text-[12px] font-bold text-ink transition-colors hover:border-accent/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50"
                  >
                    <RotateCcw className="size-4" />
                    {isVi
                      ? `Lặp lại ${completed.plannedMinutes} phút`
                      : `Repeat ${completed.plannedMinutes} minutes`}
                  </button>
                ) : null}
              </div>

              {(() => {
                const skipStages = MOMENTUM_LADDER_MINUTES.filter(
                  (minutes) =>
                    minutes !== completed.plannedMinutes && minutes !== nextStage,
                );
                if (skipStages.length === 0) return null;
                return (
                  <div className="rounded-xl border border-line bg-surface/70 px-3 py-2.5">
                    <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted">
                      {isVi
                        ? "Hoặc chọn mốc khác (cần xác nhận)"
                        : "Or jump to another rung (confirmation required)"}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {skipStages.map((minutes) => (
                        <button
                          key={minutes}
                          type="button"
                          onClick={() => setPendingStage(minutes)}
                          disabled={busy}
                          className="min-h-10 rounded-lg border border-line bg-surface-2 px-3 py-1.5 text-[11.5px] font-bold text-ink-soft transition-colors hover:border-accent/50 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50"
                        >
                          {stageButtonLabel(minutes, isVi)}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {pendingStage !== null ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-400/35 bg-cyan-500/10 px-3 py-2.5">
                  <p className="text-[11.5px] font-semibold leading-relaxed text-cyan-100">
                    {isVi
                      ? `Bắt đầu phiên ${pendingStage} phút?`
                      : `Start a ${pendingStage}-minute session?`}
                  </p>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const minutes = pendingStage;
                        setPendingStage(null);
                        onContinueChain(minutes);
                      }}
                      disabled={busy}
                      className="min-h-10 rounded-lg bg-cyan-500 px-3 py-1.5 text-[11.5px] font-extrabold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
                    >
                      {isVi
                        ? `Xác nhận ${pendingStage} phút`
                        : `Confirm ${pendingStage} min`}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingStage(null)}
                      className="min-h-10 rounded-lg border border-line bg-surface px-3 py-1.5 text-[11.5px] font-semibold text-ink"
                    >
                      {isVi ? "Hủy" : "Cancel"}
                    </button>
                  </div>
                </div>
              ) : null}

              <button
                type="button"
                onClick={() => {
                  setPendingStage(null);
                  onFinishChain();
                }}
                disabled={busy}
                className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-[12px] font-semibold text-muted transition-colors hover:bg-surface hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50"
              >
                {isVi ? "Kết thúc — nghỉ ngơi thôi" : "Finish — you can stop here"}
              </button>
            </div>
          ) : (
            <div className="space-y-3 rounded-2xl border border-line bg-surface-2/70 p-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted">
                  {isVi ? "Bạn sẽ làm gì trong ít phút tới?" : "What will you work on for the next few minutes?"}
                </p>
                {contextTask ? (
                  <button
                    type="button"
                    onClick={() => onSelectTaskId(contextTask.id)}
                    aria-pressed={selectedTaskId === contextTask.id}
                    disabled={busy}
                    className={cn(
                      "mt-2 flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-[12px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50",
                      selectedTaskId === contextTask.id
                        ? "border-accent bg-accent-soft/50 text-ink"
                        : "border-line bg-surface text-ink-soft hover:border-accent/50",
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <Sparkles className="size-3.5 shrink-0 text-accent" />
                      <span className="min-w-0">
                        <span className="block text-[10px] font-bold uppercase tracking-wide text-muted">
                          {isVi ? "Tiếp tục việc hiện tại" : "Continue current task"}
                        </span>
                        <span className="block truncate">{contextTask.title}</span>
                      </span>
                    </span>
                    {selectedTaskId === contextTask.id ? (
                      <Check className="size-4 shrink-0 text-accent" />
                    ) : null}
                  </button>
                ) : null}

                {tasks.length > 0 ? (
                  <label className="mt-2 block">
                    <span className="text-[11px] text-muted">
                      {isVi ? "Hoặc chọn một việc đang mở" : "Or select an existing task"}
                    </span>
                    <select
                      value={selectValue}
                      onChange={(event) => onSelectTaskId(event.target.value)}
                      disabled={busy}
                      aria-label={isVi ? "Chọn việc để tập trung" : "Select a task to focus on"}
                      className="mt-1 min-h-11 w-full rounded-xl border border-line bg-surface px-3 py-2 text-[12px] font-semibold text-ink focus:border-accent focus:outline-none disabled:opacity-50"
                    >
                      <option value="">
                        {isVi ? "Tập trung tự do (không gắn việc)" : "Free focus (no task)"}
                      </option>
                      {tasks.map((task) => (
                        <option key={task.id} value={task.id}>
                          {task.title}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <p className="mt-2 rounded-xl border border-line bg-surface px-3 py-2.5 text-[11.5px] leading-relaxed text-muted">
                    {isVi
                      ? "Chưa có việc nào đang mở. Bạn vẫn có thể bắt đầu một phút tập trung tự do."
                      : "No open tasks yet. You can still start a free 1-minute focus."}
                  </p>
                )}
              </div>

              <label className="block">
                <span className="text-[11px] font-semibold text-ink-soft">
                  {isVi
                    ? "Một bước nhỏ bạn sẽ làm (không bắt buộc)"
                    : "One small action you will take (optional)"}
                </span>
                <input
                  type="text"
                  value={smallAction}
                  maxLength={120}
                  onChange={(event) => onSmallActionChange(event.target.value)}
                  disabled={busy}
                  placeholder={
                    isVi
                      ? "Ví dụ: mở file và viết dòng tiêu đề đầu tiên…"
                      : "e.g. open the file and write the first heading…"
                  }
                  className="mt-1 min-h-11 w-full rounded-xl border border-line bg-surface px-3 py-2 text-[12px] text-ink placeholder:text-muted focus:border-accent focus:outline-none disabled:opacity-50"
                />
                <span className="mt-1 block text-[10.5px] leading-relaxed text-muted">
                  {isVi
                    ? "Chỉ lưu tạm trên thiết bị này. Không gửi vào thống kê hay XP."
                    : "Kept on this device only. Never sent to analytics or XP."}
                </span>
              </label>

              <div className="rounded-xl border border-line bg-surface px-3 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[12.5px] font-bold text-ink">
                      {isStageOne
                        ? isVi
                          ? "Sẵn sàng cho 1 phút?"
                          : "Ready for 1 minute?"
                        : isVi
                          ? `Sẵn sàng cho ${stageMinutes} phút?`
                          : `Ready for ${stageMinutes} minutes?`}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
                      {isStageOne
                        ? isVi
                          ? "Đồng hồ 60 giây thật sẽ bắt đầu sau khi bạn bấm nút."
                          : "A real 60-second timer starts only after you press the button."
                        : isVi
                          ? "Phiên dài hơn cần bạn xác nhận. Chưa có gì tự chạy."
                          : "Longer sessions need your confirmation. Nothing starts by itself."}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleStartClick}
                    disabled={busy || blockedByOtherSession}
                    className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-500 px-5 py-3 text-[13px] font-extrabold text-white shadow-[0_8px_24px_-12px_rgba(34,211,238,.9)] transition-transform hover:scale-[1.01] active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {busy ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Play className="size-4 fill-current" />
                    )}
                    {isStageOne
                      ? isVi
                        ? "Bắt đầu 1 phút"
                        : "Start 1 minute"
                      : isVi
                        ? `Bắt đầu ${stageMinutes} phút`
                        : `Start ${stageMinutes} minutes`}
                  </button>
                </div>

                {confirmStart && stageMinutes > 1 ? (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-400/35 bg-cyan-500/10 px-3 py-2.5">
                    <p className="text-[11.5px] font-semibold leading-relaxed text-cyan-100">
                      {isVi
                        ? `Xác nhận bắt đầu phiên ${stageMinutes} phút?`
                        : `Confirm starting a ${stageMinutes}-minute session?`}
                    </p>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmStart(false);
                          onStart(stageMinutes);
                        }}
                        disabled={busy}
                        className="min-h-10 rounded-lg bg-cyan-500 px-3 py-1.5 text-[11.5px] font-extrabold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
                      >
                        {isVi
                          ? `Xác nhận ${stageMinutes} phút`
                          : `Confirm ${stageMinutes} min`}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmStart(false)}
                        className="min-h-10 rounded-lg border border-line bg-surface px-3 py-1.5 text-[11.5px] font-semibold text-ink"
                      >
                        {isVi ? "Hủy" : "Cancel"}
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>

              <p className="text-center text-[10.5px] leading-relaxed text-muted">
                {isVi
                  ? "Dừng sau 1 phút vẫn là một kết quả hợp lệ. Không có phiên nào tự chạy tiếp."
                  : "Stopping after 1 minute is a valid outcome. No session starts automatically."}
              </p>
            </div>
          )}
        </>
      )}
    </section>
  );
}
