"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, Play } from "lucide-react";
import { useTransition } from "react";
import { startFocusAction } from "@/lib/actions/focus";
import { formatMinutes } from "@/lib/data/format";
import type { Plan } from "@/lib/data/types";
import type { NextMoveCandidateResult } from "@/lib/domain/dashboard-state";
import { buildMobileMissionSummary } from "@/lib/domain/dashboard-state";
import { getRelayBlockMinutes } from "@/lib/domain/focus-relay";
import { trackFocusSessionEvent } from "@/lib/domain/focus-session-analytics";
import { useToast } from "@/components/ui/toast";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Compact mobile summary near the top of the dashboard. It replaces the
 * duplicated One Thing / Next Move / Daily Mission headline on small screens
 * with one row: remaining Must-do count, prioritized next task, and start.
 */
export function MobileMissionStrip({
  plan,
  suggestion,
  nextMoveAvailable,
  minValidMinutes,
  locale = "en",
  canStartNewSession,
  activeSession = false,
}: {
  plan: Plan | null;
  suggestion: NextMoveCandidateResult | null;
  nextMoveAvailable: boolean;
  minValidMinutes: number;
  locale?: "en" | "vi";
  canStartNewSession: boolean;
  activeSession?: boolean;
}) {
  const isVi = locale === "vi";
  const router = useRouter();
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const summary = buildMobileMissionSummary(plan, suggestion);
  const blockMinutes = getRelayBlockMinutes(minValidMinutes, 25);

  const countLabel = !summary.hasPlan
    ? isVi
      ? "Chưa có kế hoạch"
      : "No plan yet"
    : summary.mustDoTotal === 0
      ? isVi
        ? "Chưa đặt việc Bắt buộc"
        : "No Must-do set"
      : summary.allMustDosDone
        ? isVi
          ? "Đã xong mọi việc Bắt buộc"
          : "All Must-do done"
        : isVi
          ? `Còn ${summary.remainingMustDo} việc Bắt buộc`
          : `${summary.remainingMustDo} Must-do left`;

  const nextLabel = summary.nextTaskTitle
    ? summary.nextTaskTitle
    : !nextMoveAvailable
      ? isVi
        ? "Việc tiếp theo không khả dụng"
        : "Next task unavailable"
      : isVi
        ? "Không còn việc nào đang mở"
        : "No open task queued";

  function handleStart() {
    if (pending || !canStartNewSession || !nextMoveAvailable) return;
    startTransition(async () => {
      const mode =
        blockMinutes === 25
          ? "pomodoro_25_5"
          : blockMinutes === 50
            ? "pomodoro_50_10"
            : "custom";
      const result = await startFocusAction({
        taskId: summary.nextTaskId,
        mode,
        minutes: blockMinutes,
      });
      if (result.error) {
        toast.push("error", result.error);
        return;
      }
      if (result.success) {
        toast.push("success", result.success);
        trackFocusSessionEvent("focus_session_started", {
          source: "focus_mode",
          sessionType: result.sessionType ?? "standard_focus",
          sessionId: result.sessionId,
          activeSeconds: 0,
        });
        router.push("/focus");
        router.refresh();
      }
    });
  }

  return (
    <section
      aria-label={isVi ? "Nhiệm vụ nhanh trên di động" : "Mobile mission strip"}
      className="mt-4 rounded-2xl border border-accent/30 bg-surface px-4 py-4 shadow-card lg:hidden"
    >
      <div className="min-w-0">
        <p className="mb-1 text-[13px] font-semibold text-accent">{isVi ? "Việc tiếp theo" : "Next task"}</p>
        <h2 className="mb-2 break-words text-[20px] font-semibold leading-snug text-ink [overflow-wrap:anywhere]">{nextLabel}</h2>
        <div className="flex items-center gap-2">
          <span
            className={cn(
              "inline-flex min-w-7 items-center justify-center rounded-lg px-1.5 py-0.5 text-[12px] font-bold tabular-nums",
              summary.allMustDosDone
                ? "bg-success-soft text-success"
                : "bg-accent-soft text-accent",
            )}
          >
            {summary.hasPlan && summary.mustDoTotal > 0 ? (
              summary.allMustDosDone ? (
                <CheckCircle2 className="size-3.5" aria-hidden />
              ) : (
                summary.remainingMustDo
              )
            ) : (
              "—"
            )}
          </span>
          <p className="text-[11.5px] font-semibold text-ink-soft">{countLabel}</p>
        </div>
        {suggestion && suggestion.focusRequired > 0 && suggestion.inTodayPlan ? (
          <p className="mt-0.5 text-[11px] text-muted tabular-nums">
            {isVi
              ? `${formatMinutes(suggestion.focusDone)} / ${formatMinutes(suggestion.focusRequired)} tập trung hợp lệ`
              : `${formatMinutes(suggestion.focusDone)} / ${formatMinutes(suggestion.focusRequired)} verified focus`}
          </p>
        ) : null}
      </div>

      <div className="mt-4">
      {canStartNewSession && nextMoveAvailable && summary.nextTaskId ? (
        <button
          type="button"
          onClick={handleStart}
          disabled={pending}
          aria-label={
            summary.nextTaskTitle
              ? isVi
                ? `Bắt đầu tập trung ${blockMinutes} phút cho ${summary.nextTaskTitle}`
                : `Start ${blockMinutes}-minute focus on ${summary.nextTaskTitle}`
              : isVi
                ? `Bắt đầu tập trung tự do ${blockMinutes} phút`
                : `Start ${blockMinutes}-minute free focus`
          }
          className={cn(
            buttonVariants({ variant: "accent", size: "md" }),
            "min-h-12 w-full px-4 text-base",
          )}
        >
          <Play className="size-3.5 fill-current" aria-hidden />
          {pending
            ? isVi
              ? "Đang bắt đầu…"
              : "Starting…"
            : isVi
              ? "Bắt đầu tập trung"
              : "Start focus"}
        </button>
      ) : (
        <Link
          href={activeSession || !nextMoveAvailable ? "/focus" : "/tasks"}
          className={cn(
            buttonVariants({ variant: "accent", size: "md" }),
            "min-h-12 w-full px-4 text-base",
          )}
        >
          <Play className="size-3.5 fill-current" aria-hidden />
          {activeSession
            ? isVi ? "Quay lại phiên tập trung" : "Return to focus"
            : !nextMoveAvailable
            ? isVi
              ? "Mở Focus"
              : "Open Focus"
            : isVi
              ? "Mở danh sách việc"
              : "Open tasks"}
        </Link>
      )}
      </div>
    </section>
  );
}
