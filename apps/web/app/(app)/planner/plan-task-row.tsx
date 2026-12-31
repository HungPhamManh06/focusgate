"use client";

import Link from "next/link";
import { ArrowRight, Check, FileEdit, Loader2, Lock, MoreHorizontal, Play, X } from "lucide-react";
import { useState, useTransition } from "react";
import { applyAuthoritativeServerBalance } from "@/lib/domain/coin-wallet-client";
import {
  amendPlanTaskAction,
  completePlanTaskAction,
  removePlanTaskAction,
} from "@/lib/actions/planner";
import { rolloverSelectedTasksAction } from "@/lib/actions/v2";
import { addDaysIso } from "@/lib/domain/upcoming-schedule";
import type { PlanStatus, PlanTask, TaskKind } from "@/lib/data/types";
import { formatMinutes } from "@/lib/data/format";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Label, Select, Textarea } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/components/ui/toast";
import { useLocale } from "@/components/i18n/language-provider";
import { getKindLabel } from "@/components/domain/labels";
import { cn } from "@/lib/utils";

export function PlanTaskRow({
  task,
  planStatus,
}: {
  task: PlanTask;
  planStatus: PlanStatus;
}) {
  const locale = useLocale();
  const isVi = locale === "vi";
  const [pending, startTransition] = useTransition();
  const [amendOpen, setAmendOpen] = useState(false);
  const [amendKind, setAmendKind] = useState<TaskKind>(
    task.kind === "must_do" ? "should_do" : "must_do",
  );
  const [amendReason, setAmendReason] = useState("");
  const [amendError, setAmendError] = useState<string | null>(null);
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);
  const [movedToTomorrow, setMovedToTomorrow] = useState(false);
  const toast = useToast();

  const done = Boolean(task.completedAt);
  const remainingFocus = Math.max(0, task.requiredFocusMinutes - task.focusDone);
  const focusPercent =
    task.requiredFocusMinutes > 0
      ? Math.min(100, Math.round((task.focusDone / task.requiredFocusMinutes) * 100))
      : 100;
  const canComplete = planStatus === "active" && !done && remainingFocus === 0;
  const isCommitted = planStatus === "confirmed" || planStatus === "active";
  const requiresAuditReason = isCommitted && task.kind === "must_do" && amendKind !== "must_do";

  function remove() {
    startTransition(async () => {
      const result = await removePlanTaskAction(task.id);
      if (result.error) toast.push("error", result.error);
      else if (result.success) toast.push("success", result.success);
      setConfirmRemoveOpen(false);
    });
  }

  function changeDraftKind(nextKind: TaskKind) {
    if (nextKind === task.kind) return;
    startTransition(async () => {
      const result = await amendPlanTaskAction({
        planTaskId: task.id,
        newKind: nextKind,
      });
      if (result.error) toast.push("error", result.error);
      else if (result.success) toast.push("success", result.success);
    });
  }

  function submitAmendment() {
    if (requiresAuditReason && amendReason.trim().length < 5) {
      setAmendError("Please provide a brief reason (at least 5 characters) for the gate audit log.");
      return;
    }
    setAmendError(null);
    startTransition(async () => {
      const result = await amendPlanTaskAction({
        planTaskId: task.id,
        newKind: amendKind,
        reason: amendReason,
      });
      if (result.error) {
        setAmendError(result.error);
        toast.push("error", result.error);
      } else {
        if (result.success) toast.push("success", result.success);
        setAmendOpen(false);
        setAmendReason("");
      }
    });
  }

  function complete() {
    startTransition(async () => {
      const result = await completePlanTaskAction(task.id);
      if (result.error) toast.push("error", result.error);
      else if (result.success) {
        if (typeof result.coinBalance === "number") {
          const todayKey = new Date().toISOString().slice(0, 10);
          applyAuthoritativeServerBalance(todayKey, result.coinBalance);
        }
        toast.push("success", result.success);
      }
    });
  }

  function deferToTomorrow() {
    if (pending || movedToTomorrow) return;
    const todayLocal = new Date().toISOString().slice(0, 10);
    const tomorrowLocal = addDaysIso(todayLocal, 1);
    startTransition(async () => {
      const result = await rolloverSelectedTasksAction([task.taskId], tomorrowLocal);
      if (result.error) toast.push("error", result.error);
      else {
        setMovedToTomorrow(true);
        toast.push(
          "success",
          isVi
            ? `Đã chuyển "${task.title}" sang ngày mai!`
            : `Moved "${task.title}" to tomorrow!`,
        );
      }
    });
  }

  return (
    <div className="flex items-start gap-3 border-b border-line px-3 py-3 last:border-b-0 sm:px-6">
      <span
        className={cn(
          "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg",
          done
            ? "bg-success-soft text-success"
            : planStatus === "active"
              ? "bg-accent-soft text-accent"
              : "bg-surface-2 text-muted",
        )}
      >
        {done ? (
          <Check className="size-3.5" strokeWidth={2.6} />
        ) : planStatus === "draft" || planStatus === "confirmed" ? (
          <Lock className="size-3.5" strokeWidth={1.8} />
        ) : (
          <span className="size-1.5 rounded-full bg-current" />
        )}
      </span>

      <div className="grid min-w-0 flex-1 items-center gap-2 lg:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className={cn("text-base [overflow-wrap:anywhere] font-medium", done && "text-muted line-through")}>
              {task.title}
            </p>
            {task.priority === "urgent" ? (
              <Badge tone="danger">{isVi ? "Khẩn cấp" : "Urgent"}</Badge>
            ) : null}
            {done ? <Badge tone="success">{isVi ? "Xong" : "Done"}</Badge> : null}
          </div>

          {task.requiredFocusMinutes > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Progress
                value={focusPercent}
                tone={focusPercent >= 100 ? "success" : "accent"}
                className="max-w-[210px]"
              />
              <span className="text-[13px] text-muted">
                {formatMinutes(task.focusDone)} / {formatMinutes(task.requiredFocusMinutes)}{" "}
                {isVi ? "tập trung" : "focus"}
              </span>
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-start gap-2 lg:max-w-xs lg:justify-end">
          {planStatus === "active" && !done && remainingFocus > 0 && (
            <Link
              href={`/focus?taskId=${task.taskId}`}
              aria-label={isVi ? `Tập trung vào ${task.title}` : `Focus on ${task.title}`}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-accent-soft px-3 text-sm font-semibold text-accent hover:bg-accent hover:text-accent-ink"
            >
              <Play className="size-4 shrink-0 fill-current" aria-hidden />
              {isVi ? "Tập trung" : "Focus"}
            </Link>
          )}
          {canComplete && (
            <button
              type="button"
              onClick={complete}
              disabled={pending}
              aria-label={isVi ? `Hoàn thành ${task.title}` : `Complete ${task.title}`}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-success-soft px-3 text-sm font-semibold text-success"
            >
              {pending ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
              {isVi ? "Hoàn thành" : "Complete"}
            </button>
          )}
          {(planStatus === "draft" || (isCommitted && !done)) && (
            <details className="min-w-0 open:w-full">
              <summary
                aria-label={isVi ? `Thêm thao tác cho ${task.title}` : `More actions for ${task.title}`}
                className="mb-2 flex size-11 cursor-pointer list-none items-center justify-center rounded-xl border border-line hover:bg-surface-2"
              >
                <MoreHorizontal className="size-5" aria-hidden />
              </summary>
              {planStatus === "draft" ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    value={task.kind}
                    onChange={(event) => changeDraftKind(event.target.value as TaskKind)}
                    disabled={pending}
                    aria-label={isVi ? `Đổi mức cam kết cho ${task.title}` : `Change gate tier for ${task.title}`}
                    className="min-h-11 max-w-full rounded-lg border border-line bg-surface-2 px-2 text-[13px] font-medium text-ink-soft transition-colors hover:border-ink/25 focus:border-accent focus:outline-none"
                  >
                    <option value="must_do">{getKindLabel("must_do", locale)}</option>
                    <option value="should_do">{getKindLabel("should_do", locale)}</option>
                    <option value="bonus">{getKindLabel("bonus", locale)}</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setConfirmRemoveOpen(true)}
                    disabled={pending}
                    aria-label={isVi ? `Gỡ ${task.title} khỏi kế hoạch` : `Remove ${task.title} from plan`}
                    className="flex size-11 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-danger-soft pointer-coarse:size-11 hover:text-danger disabled:opacity-50"
                  >
                    {pending ? <Loader2 className="size-3.5 animate-spin" /> : <X className="size-3.5" />}
                  </button>
                </div>
              ) : null}

              {isCommitted && !done ? (
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={deferToTomorrow}
                    disabled={pending || movedToTomorrow}
                    title={
                      isVi
                        ? "Chuyển riêng việc này sang ngày mai"
                        : "Move this task to tomorrow"
                    }
                    aria-label={isVi ? `Chuyển ${task.title} sang ngày mai` : `Move ${task.title} to tomorrow`}
                    className={cn(
                      "inline-flex min-h-11 items-center gap-1 rounded-lg border px-2.5 text-[13px] font-medium transition-colors disabled:opacity-70",
                      movedToTomorrow
                        ? "border-accent/35 bg-accent-soft text-accent"
                        : "border-line bg-surface-2/60 text-muted hover:border-accent/35 hover:bg-accent-soft/60 hover:text-accent",
                    )}
                  >
                    <ArrowRight className="size-3" />
                    <span className="inline">
                      {movedToTomorrow ? (
                        <span className="inline-flex items-center gap-1">
                          {isVi ? "Đã hẹn mai" : "Tomorrow"}
                          <Check className="size-3" aria-hidden="true" />
                        </span>
                      ) : isVi ? (
                        "Mai"
                      ) : (
                        "Tmrw"
                      )}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAmendKind(task.kind === "must_do" ? "should_do" : "must_do");
                      setAmendReason("");
                      setAmendError(null);
                      setAmendOpen(true);
                    }}
                    disabled={pending}
                    title={
                      isVi
                        ? "Điều chỉnh mức cam kết (được ghi vào lịch sử)"
                        : "Amend commitment tier (logged in gate history)"
                    }
                    aria-label={isVi ? `Điều chỉnh ${task.title}` : `Amend ${task.title}`}
                    className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-line bg-surface-2/60 px-2.5 text-[13px] font-medium text-muted transition-colors hover:border-ink/20 hover:bg-surface-2 hover:text-ink"
                  >
                    <FileEdit className="size-3" />
                    <span className="inline">{isVi ? "Điều chỉnh" : "Amend"}</span>
                  </button>

                </div>
              ) : null}
            </details>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmRemoveOpen}
        onClose={() => setConfirmRemoveOpen(false)}
        onConfirm={remove}
        eyebrow={isVi ? "Kế hoạch nháp" : "Draft plan"}
        title={isVi ? "Gỡ khỏi kế hoạch hôm nay?" : "Remove from today's plan?"}
        description={
          isVi ? (
            <>
              Gỡ <span className="font-medium text-ink">&ldquo;{task.title}&rdquo;</span> khỏi kế
              hoạch hôm nay? Nhiệm vụ vẫn được giữ trong hàng chờ.
            </>
          ) : (
            <>
              Remove <span className="font-medium text-ink">&ldquo;{task.title}&rdquo;</span> from
              today&apos;s plan? The task will remain in your backlog.
            </>
          )
        }
        confirmLabel={isVi ? "Gỡ khỏi kế hoạch" : "Remove from plan"}
        confirmVariant="danger"
        pending={pending}
      />

      <ConfirmDialog
        open={amendOpen}
        onClose={() => setAmendOpen(false)}
        onConfirm={submitAmendment}
        eyebrow={isVi ? "Điều chỉnh có ghi nhận" : "Audited plan amendment"}
        title={isVi ? "Điều chỉnh nhiệm vụ đã cam kết?" : "Amend committed task?"}
        description={
          isVi ? (
            <>
              Thay đổi <span className="font-medium text-ink">&ldquo;{task.title}&rdquo;</span> sau
              khi chốt sẽ ghi một mục cố định vào Lịch sử cổng hôm nay.
            </>
          ) : (
            <>
              Adjusting <span className="font-medium text-ink">&ldquo;{task.title}&rdquo;</span> after
              confirmation writes an immutable entry to today&apos;s Gate History.
            </>
          )
        }
        confirmLabel={
          requiresAuditReason
            ? isVi ? "Ghi ngoại lệ & hạ mức" : "Record exception & downgrade"
            : isVi ? "Cập nhật mức" : "Update tier"
        }
        confirmVariant="primary"
        pending={pending}
      >
        <div className="space-y-3 pt-1">
          {amendError ? (
            <p className="rounded-xl border border-danger/20 bg-danger-soft px-3 py-2 text-[11.5px] text-danger">
              {amendError}
            </p>
          ) : null}

          <div>
            <Label htmlFor={`amend-kind-${task.id}`}>
              {isVi ? "Mức cam kết mới" : "New commitment tier"}
            </Label>
            <Select
              id={`amend-kind-${task.id}`}
              value={amendKind}
              onChange={(event) => setAmendKind(event.target.value as TaskKind)}
            >
              {task.kind !== "must_do" ? (
                <option value="must_do">
                  {isVi ? "Bắt buộc (khóa cổng thưởng)" : "Must-do (locks reward gate)"}
                </option>
              ) : null}
              {task.kind !== "should_do" ? (
                <option value="should_do">
                  {isVi ? "Nên làm (không chặn thưởng)" : "Should-do (does not block reward)"}
                </option>
              ) : null}
              {task.kind !== "bonus" ? (
                <option value="bonus">
                  {isVi ? "Thưởng thêm (+phút thưởng)" : "Bonus (+extra reward minutes)"}
                </option>
              ) : null}
            </Select>
          </div>

          {requiresAuditReason ? (
            <div>
              <Label htmlFor={`amend-reason-${task.id}`}>
                {isVi ? "Lý do ngoại lệ (bắt buộc)" : "Reason for exception (required)"}
              </Label>
              <Textarea
                id={`amend-reason-${task.id}`}
                value={amendReason}
                onChange={(event) => setAmendReason(event.target.value)}
                placeholder={
                  isVi
                    ? "VD: Bị chặn bởi bên ngoài hoặc có sự cố khẩn cấp…"
                    : "e.g. Blocked by external dependency or unexpected urgent outage…"
                }
                maxLength={300}
                required
              />
              <p className="mt-1 text-[11px] text-muted">
                {isVi
                  ? "Hãy trung thực — lý do này sẽ lưu vĩnh viễn trong Lịch sử cổng."
                  : "Keep it honest — this reason appears in your permanent Gate History."}
              </p>
            </div>
          ) : null}
        </div>
      </ConfirmDialog>
    </div>
  );
}
