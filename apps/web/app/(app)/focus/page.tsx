import Link from "next/link";
import { MobileDisclosure } from "@/components/ui/mobile-disclosure";
import { RetryButton } from "@/components/ui/retry-button";
import { buildLoadDiagnosticEntry, createDiagnosticReference, getSafeErrorMessage, isAuthenticationError } from "@/lib/domain/load-error";
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock3,
  ShieldCheck,
  Timer,
  Wallet,
} from "lucide-react";
import { ActionButton } from "@/components/ui/action-button";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Progress } from "@/components/ui/progress";
import { StatCard } from "@/components/ui/stat-card";
import { Badge } from "@/components/ui/badge";
import {
  activatePlanAction,
  completePlanTaskAction,
  confirmAndActivatePlanAction,
} from "@/lib/actions/planner";
import { formatMinutes, formatTime } from "@/lib/data/format";
import { formatFocusDuration } from "@/lib/domain/focus-tracking";
import {
  getActiveSession,
  getAdaptiveFocusHistory,
  getFocusCandidates,
  getTodayFocusSummary,
  getTodaySessions,
} from "@/lib/data/focus";
import { getTodayPlan } from "@/lib/data/planner";
import { getRankChallengeOverview } from "@/lib/data/rank-challenges";
import { getV2Settings } from "@/lib/data/v2-settings";
import { listRecentFocusNotes } from "@/lib/data/v3-features";
import { getWorkspace } from "@/lib/data/workspace";
import {
  buildFocusPageMetrics,
  formatFocusModeLabel,
  formatSessionDurationSummary,
} from "@/lib/domain/focus-timer-state";
import {
  findReadyToCompletePlanTasks,
  resolveInitialFocusTaskId,
} from "@/lib/domain/tasks-planner-state";
import { AmbientDeskClockTrigger } from "./ambient-desk-clock";
import { AmbientMixerCard } from "./ambient-mixer-card";
import { BreakTimerCard } from "./break-timer-card";
import { CustomFocusPresetsCard } from "./custom-focus-presets";
import { FocusAsideTabs } from "./focus-aside-tabs";
import { FocusChimePicker } from "./focus-chime-picker";
import { FocusIntentionCard } from "./focus-intention-card";
import { FocusQueueCard } from "./focus-queue-card";
import { FocusReadyStudio } from "./focus-ready-studio";
import { FocusTimer } from "./focus-timer";
import { SessionHistoryTimeline } from "./session-history-timeline";
import { SessionNotesCard } from "./session-notes-card";
import { SessionDebriefModal } from "@/components/domain/session-debrief-modal";
import { FocusStakesCard } from "@/components/domain/rank/focus-stakes-card";

export const dynamic = "force-dynamic";

function isAuthError(error: unknown): boolean {
  return isAuthenticationError(error);
}

function FocusLoadError({
  isVi,
  message,
  reference,
}: {
  isVi: boolean;
  message: string;
  reference?: string | null;
}) {
  return (
    <div className="mx-auto w-full max-w-[1280px] px-5 py-8 sm:px-8 sm:py-10">
      <div className="rounded-2xl border border-danger/30 bg-danger-soft px-5 py-6">
        <h1 className="text-[16px] font-semibold text-danger">
          {isVi ? "Không thể tải dữ liệu tập trung" : "Could not load focus data"}
        </h1>
        <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">
          {isVi
            ? "Đã xảy ra lỗi khi tải phiên tập trung hôm nay. Vui lòng thử lại."
            : "An error occurred while loading today's focus sessions. Please try again."}
        </p>
        <p className="mt-1 text-[11.5px] text-ink-soft">{message}</p>
        {reference ? (
          <p className="mt-1 text-[11.5px] text-muted">Reference: {reference}</p>
        ) : null}
        <div className="mt-4">
          <RetryButton label={isVi ? "Thử lại" : "Retry"} />
        </div>
      </div>
    </div>
  );
}

export default async function FocusPage({
  searchParams,
}: {
  searchParams?: Promise<{ taskId?: string; from?: string; minutes?: string; studio?: string; mood?: string }>;
}) {
  const params = searchParams ? await searchParams : {};
  const recovery = params.studio === "mood" || params.mood === "1";
  const launchStudio = params.studio === "1";

  let core: {
    workspace: Awaited<ReturnType<typeof getWorkspace>>;
    active: Awaited<ReturnType<typeof getActiveSession>>;
    candidates: Awaited<ReturnType<typeof getFocusCandidates>>;
    sessions: Awaited<ReturnType<typeof getTodaySessions>>;
    summary: Awaited<ReturnType<typeof getTodayFocusSummary>>;
    plan: Awaited<ReturnType<typeof getTodayPlan>>;
  } | null = null;
  let coreErrorRaw: unknown = null;

  try {
    const [workspace, active, candidates, sessions, summary, plan] = await Promise.all([
      getWorkspace(),
      getActiveSession(),
      getFocusCandidates(),
      getTodaySessions(10),
      getTodayFocusSummary(),
      getTodayPlan(),
    ]);
    core = { workspace, active, candidates, sessions, summary, plan };
  } catch (error) {
    if (isAuthError(error)) throw error;
    coreErrorRaw = error;
    try {
      console.error(JSON.stringify(buildLoadDiagnosticEntry({ route: "/focus", step: "core", error })));
    } catch {
      // ignore
    }
  }

  const v2Settings = await getV2Settings().catch((error) => {
    if (isAuthenticationError(error)) throw error;
    try {
      console.error(JSON.stringify(buildLoadDiagnosticEntry({ route: "/focus", step: "getV2Settings", error })));
    } catch {}
    return null;
  });
  const rankChallenges = await getRankChallengeOverview().catch((error) => {
    if (isAuthenticationError(error)) throw error;
    try {
      console.error(JSON.stringify(buildLoadDiagnosticEntry({ route: "/focus", step: "getRankChallengeOverview", error })));
    } catch {}
    return null;
  });
  const focusNotes = await listRecentFocusNotes(5).catch((error) => {
    if (isAuthenticationError(error)) throw error;
    try {
      console.error(JSON.stringify(buildLoadDiagnosticEntry({ route: "/focus", step: "listRecentFocusNotes", error })));
    } catch {}
    return [];
  });

  const isVi = (v2Settings?.language ?? "en") === "vi";

  if (coreErrorRaw) {
    return (
      <FocusLoadError
        isVi={isVi}
        message={getSafeErrorMessage(coreErrorRaw, isVi ? "vi" : "en")}
        reference={createDiagnosticReference(coreErrorRaw)}
      />
    );
  }

  const { workspace, active, candidates, sessions, summary, plan } = core!;
  let adaptiveHistory: Awaited<ReturnType<typeof getAdaptiveFocusHistory>> = [];
  try {
    adaptiveHistory = await getAdaptiveFocusHistory({ days: 30 });
  } catch (error) {
    if (isAuthError(error)) throw error;
    try {
      console.error(JSON.stringify(buildLoadDiagnosticEntry({ route: "/focus", step: "adaptiveHistory", error })));
    } catch {
      // ignore
    }
  }
  const { timezone } = workspace.profile;
  const initialTaskId = params.taskId === "free" ? "free" : resolveInitialFocusTaskId(candidates, params.taskId ?? null);
  const parsedInitialMinutes = params.minutes ? Number.parseInt(params.minutes, 10) : null;
  const initialMinutes =
    parsedInitialMinutes !== null && Number.isFinite(parsedInitialMinutes)
      ? parsedInitialMinutes
      : null;
  const readyToComplete = active ? [] : findReadyToCompletePlanTasks(plan);
  const metrics = buildFocusPageMetrics({
    sessionsCount: summary.sessions,
    validSessionsCount: summary.validSessions,
    minValidFocusMinutes: workspace.settings.minValidFocusMinutes,
    plan,
  });

  return (
    <div className="mx-auto w-full max-w-[1280px] px-5 py-8 sm:px-8 sm:py-10">
      <SessionDebriefModal />
      <PageHeader
        compactMobile
        mobileTitle={active ? (isVi ? "Phiên đang chạy" : "Active session") : (isVi ? "Tập trung" : "Focus")}
        eyebrow={isVi ? "Chế độ tập trung" : "Focus mode"}
        title={
          active
            ? isVi ? "Cổng đang mở." : "The gate is open."
            : isVi ? "Bảo vệ giờ tiếp theo." : "Protect the next hour."
        }
        description={
          active
            ? isVi
              ? "Mỗi lần một phiên. Đồng hồ chạy theo mốc thời gian máy chủ; hãy kết thúc khi công việc thực sự hoàn thành."
              : "One session at a time. The clock is running on the server start timestamp; end it when the work is genuinely done."
            : isVi
              ? "Một phiên chỉ được tính khi đạt ngưỡng tối thiểu và được máy chủ xác thực. Chọn một việc và bắt đầu."
              : "A block only counts when it meets the minimum threshold and is verified by the server. Choose one thing and begin."
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <AmbientDeskClockTrigger />
            <Link href="/planner" className={buttonVariants({ variant: "outline", size: "md" })}>
              <CalendarClock className="size-4" /> {isVi ? "Kế hoạch hôm nay" : "Today's plan"}
            </Link>
            <Link href="/focus/insights" className={buttonVariants({ variant: "ghost", size: "md" })}>
              {isVi ? "Insights" : "Insights"}
            </Link>
          </div>
        }
      />

      {active ? (
        <div className="mt-6 hidden flex-wrap items-center gap-x-5 gap-y-1.5 rounded-xl border border-line bg-surface px-4 py-2.5 text-[12px] text-muted lg:flex">
          <span>
            {isVi ? "Tập trung hôm nay:" : "Focus today:"}{" "}
            <strong className="font-medium text-ink">{formatFocusDuration(summary.seconds)}</strong>
          </span>
          <span aria-hidden>·</span>
          <span>
            {isVi ? "Tỉ lệ hợp lệ:" : "Valid rate:"}{" "}
            <strong className="font-medium text-ink">{metrics.validRateValue}</strong>
          </span>
          <span aria-hidden>·</span>
          <span>
            {isVi ? "Còn lại trong kế hoạch:" : "Plan focus left:"}{" "}
            <strong className="font-medium text-ink">{metrics.planFocusLeftValue}</strong>
          </span>
        </div>
      ) : (
        <>
          <div className="mt-5 hidden grid-cols-3 gap-2 rounded-2xl border border-line bg-surface p-2 sm:hidden">
            <div className="rounded-xl px-2.5 py-2">
              <p className="text-[11px] font-medium text-muted">{isVi ? "Hôm nay" : "Today"}</p>
              <p className="mt-0.5 text-[15px] font-bold text-ink tabular-nums">{formatFocusDuration(summary.seconds)}</p>
            </div>
            <div className="rounded-xl border-x border-line/70 px-2.5 py-2">
              <p className="text-[11px] font-medium text-muted">{isVi ? "Hợp lệ" : "Valid"}</p>
              <p className="mt-0.5 text-[15px] font-bold text-ink tabular-nums">{metrics.validRateValue}</p>
            </div>
            <div className="rounded-xl px-2.5 py-2">
              <p className="text-[11px] font-medium text-muted">{isVi ? "Kế hoạch" : "Plan"}</p>
              <p className="mt-0.5 truncate text-[13.5px] font-bold text-ink tabular-nums">
                {isVi && metrics.planFocusLeftValue === "No plan"
                  ? "Chưa có"
                  : isVi && metrics.planFocusLeftValue === "Not configured"
                    ? "Tự do"
                    : metrics.planFocusLeftValue}
              </p>
            </div>
          </div>

          <section className="mt-6 hidden gap-3 lg:grid lg:grid-cols-3">
            <StatCard
              label={isVi ? "Tập trung hôm nay" : "Focus today"}
              value={formatFocusDuration(summary.seconds)}
              hint={
                summary.sessions > 0
                  ? isVi
                    ? `${summary.validSessions} phiên hợp lệ / ${summary.sessions} phiên`
                    : `${summary.validSessions} verified of ${summary.sessions} session${summary.sessions === 1 ? "" : "s"}`
                  : isVi
                    ? "Chưa có phiên hoàn thành hôm nay"
                    : "No completed sessions today"
              }
              icon={Timer}
              tone="accent"
            />
            <StatCard
              label={isVi ? "Tỉ lệ hợp lệ" : "Valid rate"}
              value={metrics.validRateValue}
              hint={
                isVi
                  ? summary.sessions > 0
                    ? `${summary.validSessions} / ${summary.sessions} phiên đạt ngưỡng ${formatMinutes(workspace.settings.minValidFocusMinutes)}`
                    : "Chưa có phiên nào hôm nay"
                  : metrics.validRateHint
              }
              icon={ShieldCheck}
              tone={metrics.validRateTone}
            />
            <StatCard
              label={isVi ? "Còn lại trong kế hoạch" : "Plan focus left"}
              value={
                isVi && metrics.planFocusLeftValue === "No plan"
                  ? "Chưa có"
                  : isVi && metrics.planFocusLeftValue === "Not configured"
                    ? "Tự do"
                    : metrics.planFocusLeftValue
              }
              hint={
                isVi
                  ? plan
                    ? metrics.planFocusRemaining > 0
                      ? `Còn cần ${formatMinutes(metrics.planFocusRemaining)} cho việc Bắt buộc`
                      : "Không ràng buộc phút tập trung tối thiểu"
                    : "Tạo kế hoạch hôm nay để đặt mục tiêu"
                  : metrics.planFocusLeftHint
              }
              icon={Clock3}
              tone={metrics.planFocusLeftTone}
            />
          </section>
        </>
      )}

      <div className="mt-4 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-4">
          <div className="contents">
          {rankChallenges ? (
            <div className="order-3 lg:order-none">
            <MobileDisclosure title={isVi ? "Thử thách xếp hạng" : "Rank challenges"}>
              <FocusStakesCard challenges={rankChallenges} isVi={isVi} />
            </MobileDisclosure>
            </div>
          ) : null}
          {plan && (plan.status === "draft" || plan.status === "confirmed") ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warning/25 bg-warning-soft px-4 py-3 text-[12px]">
              <p className="text-ink-soft">
                {isVi ? (
                  <>
                    Kế hoạch hôm nay vẫn đang ở trạng thái{" "}
                    <strong className="font-semibold">
                      {plan.status === "draft" ? "Bản nháp" : "Đã chốt"}
                    </strong>
                    {plan.progress.mustDoTotal === 0
                      ? " và chưa có việc Bắt buộc. Hãy thêm việc Bắt buộc trong Kế hoạch."
                      : ". Hãy kích hoạt để phiên tập trung được tính vào cổng ngày."}
                  </>
                ) : (
                  <>
                    Today&apos;s plan is still <strong className="font-semibold">{plan.status}</strong>
                    {plan.progress.mustDoTotal === 0
                      ? " with no Must-do tasks yet. Add Must-dos in Planner to lock today's gate."
                      : ". Activate it so verified focus counts toward today's gate."}
                  </>
                )}
              </p>
              {plan.status === "draft" && plan.progress.mustDoTotal > 0 ? (
                <ActionButton
                  action={confirmAndActivatePlanAction.bind(null, plan.id)}
                  variant="primary"
                  size="sm"
                >
                  {isVi ? "Xác nhận & kích hoạt" : "Confirm & activate"}
                </ActionButton>
              ) : plan.status === "confirmed" ? (
                <ActionButton
                  action={activatePlanAction.bind(null, plan.id)}
                  variant="primary"
                  size="sm"
                >
                  {isVi ? "Kích hoạt tập trung" : "Activate focus"}
                </ActionButton>
              ) : (
                <Link
                  href="/planner"
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  {isVi ? "Mở Kế hoạch" : "Open planner"} <ArrowRight className="size-3.5" />
                </Link>
              )}
            </div>
          ) : null}

          {!active && readyToComplete.length > 0 ? (
            <div className="rounded-2xl border border-success/25 bg-success-soft px-4 py-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[12.5px] font-semibold text-success">
                  {isVi
                    ? "Đã đủ thời gian tập trung — sẵn sàng đánh dấu hoàn thành"
                    : "Focus requirement met — ready to mark complete"}
                </p>
                <Link
                  href="/planner"
                  className="inline-flex items-center gap-1 text-[11.5px] font-medium text-success hover:underline"
                >
                  {isVi ? "Mở Kế hoạch" : "Open Planner"} <ArrowRight className="size-3.5" />
                </Link>
              </div>
              <div className="mt-2.5 space-y-2">
                {readyToComplete.map((task) => (
                  <div
                    key={task.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-success/20 bg-surface px-3 py-2 text-[12px]"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-ink">{task.title}</p>
                      <p className="text-[11px] text-muted">
                        {formatMinutes(task.focusDone)} / {formatMinutes(task.requiredFocusMinutes)}{" "}
                        {isVi ? "tập trung hợp lệ" : "verified focus"}
                      </p>
                    </div>
                    <ActionButton
                      action={completePlanTaskAction.bind(null, task.id)}
                      variant="primary"
                      size="sm"
                    >
                      {isVi ? "Đánh dấu hoàn thành" : "Mark complete"}
                    </ActionButton>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          </div>
          <div className="order-first min-w-0 space-y-4 lg:order-none">
          {active ? (
            <FocusTimer openRecovery={recovery} openStudio={launchStudio} completed={summary.validSessions} completedSeconds={summary.completedSeconds} timezone={timezone} owner={workspace.profile.id}
              initialNow={Date.now()}
              session={active}
              minValidMinutes={workspace.settings.minValidFocusMinutes}
              queueItems={candidates.slice(0, 6).map((c) => ({
                id: c.id,
                title: c.title,
                requiredMinutes: c.requiredFocusMinutes,
              }))}
            />
          ) : (
            <div className="flex flex-col gap-4">
              <div className="order-2 lg:order-none">
                <MobileDisclosure title={isVi ? "Ý định trước phiên" : "Session intention"}>
                  <FocusIntentionCard />
                </MobileDisclosure>
              </div>
              <div className="order-1 lg:order-none">
              <FocusReadyStudio
                key={recovery ? "mood" : launchStudio ? "studio" : "ready"}
                openRecovery={recovery}
                openStudio={launchStudio}
                candidates={candidates}
                minValidMinutes={workspace.settings.minValidFocusMinutes}
                initialTaskId={initialTaskId}
                initialMinutes={initialMinutes}
                fromMoodRecovery={params.from === "mood-recovery"}
                todaySessions={sessions}
                timezone={workspace.profile.timezone}
                userId={workspace.profile.id}
                adaptiveHistory={adaptiveHistory.map((entry) => ({
                  sessionId: entry.sessionId,
                  status: entry.status as "completed" | "running" | "paused" | "cancelled",
                  sessionType: entry.sessionType,
                  startedAt: entry.startedAt,
                  plannedMinutes: entry.plannedMinutes,
                  actualMinutes: entry.actualMinutes,
                  activeSeconds: entry.activeSeconds,
                  pausedSeconds: entry.pausedSeconds,
                  interruptionCount: entry.interruptionCount,
                  isValid: entry.isValid,
                }))}
              />
              </div>
            </div>
          )}
          </div>

          {sessions.length > 0 ? (
            <SessionHistoryTimeline
              sessions={sessions.map((s) => ({
                id: s.id,
                taskTitle: s.taskTitle,
                creditedMinutes: s.creditedMinutes,
                actualMinutes: s.actualMinutes,
                isValid: s.isValid,
                startedAt: s.startedAt,
              }))}
            />
          ) : null}
        </div>

        <MobileDisclosure title={isVi ? "Công cụ và hàng đợi" : "Focus tools and queue"}>
        <FocusAsideTabs
          notesCount={focusNotes.length}
          gatePanel={
            <>
              <Card>
                <CardHeader>
                  <CardTitle>{isVi ? "Cổng hôm nay" : "Today's gate"}</CardTitle>
                  <Link href="/planner" className="text-[11px] font-medium text-accent hover:underline">
                    {isVi ? "Kế hoạch" : "Plan"}
                  </Link>
                </CardHeader>
                <CardContent className="pt-4">
                  {plan && metrics.gateConfigured ? (
                    <>
                      {metrics.planFocusRequired > 0 ? (
                        <>
                          <div className="flex items-end justify-between gap-3">
                            <p className="font-display text-[30px] leading-none tabular-nums">
                              {formatMinutes(metrics.planFocusDone)}
                              <span className="font-sans text-[12px] text-muted">
                                {" "}
                                / {formatMinutes(metrics.planFocusRequired)}
                              </span>
                            </p>
                            <p className="text-[11px] text-muted">{isVi ? "được tính" : "credited"}</p>
                          </div>
                          <Progress
                            value={metrics.planFocusPercent}
                            tone={metrics.planFocusRemaining === 0 ? "success" : "accent"}
                            className="mt-3"
                          />
                        </>
                      ) : (
                        <div className="rounded-xl border border-line bg-surface-2/50 px-3.5 py-2.5">
                          <p className="text-[12.5px] font-semibold text-ink">
                            {isVi ? "Không yêu cầu phút tập trung" : "No focus minutes required"}
                          </p>
                          <p className="mt-0.5 text-[11px] text-muted">
                            {isVi
                              ? "Các việc Bắt buộc của bạn có yêu cầu tập trung là 0m."
                              : "Your Must-do tasks have a 0m focus requirement."}
                          </p>
                        </div>
                      )}
                      <ul className="mt-4 space-y-2.5 border-t border-line pt-4">
                        <li className="flex items-center justify-between gap-3 text-[11.5px]">
                          <span className="text-muted">
                            {isVi ? "Việc Bắt buộc đã xong" : "Must-dos complete"}
                          </span>
                          <span className="font-medium tabular-nums">
                            {plan.progress.mustDoCompleted}/{plan.progress.mustDoTotal}
                          </span>
                        </li>
                        <li className="flex items-center justify-between gap-3 text-[11.5px]">
                          <span className="text-muted">
                            {isVi ? "Việc Thưởng đã xong" : "Bonus done"}
                          </span>
                          <span className="font-medium tabular-nums">{plan.progress.bonusCompleted}</span>
                        </li>
                        <li className="flex items-center justify-between gap-3 text-[11.5px]">
                          <span className="text-muted">
                            {isVi ? "Tập trung còn lại" : "Focus remaining"}
                          </span>
                          <span className="font-medium tabular-nums">
                            {formatMinutes(metrics.planFocusRemaining)}
                          </span>
                        </li>
                      </ul>
                      {plan.status === "active" &&
                      metrics.planFocusRequired > 0 &&
                      metrics.planFocusRemaining === 0 ? (
                        <p className="mt-4 flex items-start gap-2 rounded-xl bg-success-soft px-3 py-2.5 text-[11px] leading-relaxed text-success">
                          <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" />{" "}
                          {isVi
                            ? "Đã đạt mục tiêu tập trung. Hãy hoàn thành các việc Bắt buộc trong Kế hoạch để chốt ngày."
                            : "Focus target met. Complete the must-do tasks in the planner to close the day."}
                        </p>
                      ) : null}
                    </>
                  ) : (
                    <div className="rounded-xl border border-line bg-surface-2/40 p-4">
                      <p className="text-[13px] font-semibold text-ink">
                        {isVi ? "Chưa thiết lập cổng ngày" : metrics.gateTitle}
                      </p>
                      <p className="mt-1 text-[12px] leading-relaxed text-ink-soft">
                        {isVi
                          ? "Tạo và xác nhận kế hoạch hôm nay để tính giờ tập trung vào phần thưởng."
                          : metrics.gateDescription}
                      </p>
                      <div className="mt-3">
                        <Link
                          href="/planner"
                          className={buttonVariants({ variant: "outline", size: "sm" })}
                        >
                          {isVi ? "Mở Kế hoạch" : "Open Planner"} <ArrowRight className="size-3" />
                        </Link>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>

              <FocusQueueCard />
              <BreakTimerCard />

              <Card>
                <CardContent className="pt-5">
                  <div className="flex items-center gap-2">
                    <Wallet className="size-4 text-accent" strokeWidth={1.8} />
                    <p className="text-[12.5px] font-medium">
                      {isVi ? "Quy tắc tính điểm tập trung" : "Focus credit rules"}
                    </p>
                  </div>
                  <p className="mt-2 text-[11.5px] leading-relaxed text-muted">
                    {isVi ? (
                      <>
                        Một phiên được tính điểm khi kéo dài ít nhất{" "}
                        <span className="font-medium text-ink">
                          {formatMinutes(workspace.settings.minValidFocusMinutes)}
                        </span>{" "}
                        theo đồng hồ máy chủ. Cho phép làm quá giờ, nhưng số phút được cộng tối đa bằng{" "}
                        <span className="font-medium text-ink">2× thời lượng dự kiến</span> để tránh
                        quên tắt đồng hồ.
                      </>
                    ) : (
                      <>
                        A session earns credit when it lasts at least{" "}
                        <span className="font-medium text-ink">
                          {formatMinutes(workspace.settings.minValidFocusMinutes)}
                        </span>{" "}
                        on the server clock. Overtime is allowed, and credited focus is capped at{" "}
                        <span className="font-medium text-ink">2× the planned block duration</span> so a
                        forgotten timer neither invalidates your work nor inflates reward time.
                      </>
                    )}
                  </p>
                </CardContent>
              </Card>
            </>
          }
          soundPanel={
            <>
              <AmbientMixerCard />
              <FocusChimePicker />
              <CustomFocusPresetsCard />
            </>
          }
          notesPanel={<SessionNotesCard items={focusNotes} />}
        />
        </MobileDisclosure>
      </div>

      <section className="mt-6">
        <div className="mb-2 flex items-end justify-between gap-3 px-1">
          <div>
            <h2 className="text-[13px] font-semibold">
              {isVi ? "Các phiên hôm nay" : "Today's sessions"}
            </h2>
            <p className="mt-0.5 text-[11px] text-muted">
              {isVi
                ? "Các phiên tập trung trong ngày kèm thời gian thực tế và thời gian hợp lệ được tính."
                : "Focus blocks from today with actual elapsed and verified credited duration."}
            </p>
          </div>
          <span className="text-[11px] text-muted">
            {isVi ? `Hiển thị ${sessions.length}` : `${sessions.length} shown`}
          </span>
        </div>

        {sessions.length === 0 ? (
          <Card>
            <EmptyState
              icon={Timer}
              title={isVi ? "Hôm nay chưa có phiên nào" : "No sessions today"}
              description={
                isVi
                  ? "Bắt đầu phiên đầu tiên ở trên. Chỉ cần 25 phút tập trung thực sự cũng đủ tạo khác biệt."
                  : "Start the first block above. Even 25 honest minutes changes the shape of the day."
              }
              className="border-0 bg-transparent shadow-none"
            />
          </Card>
        ) : (
          <Card className="overflow-hidden">
            <ul>
              {sessions.map((session) => {
                const isRunning = session.status === "running" || session.status === "paused";
                const isCancelled = session.status === "cancelled";
                const isShortSession =
                  session.sessionType === "micro_focus_1m" ||
                  session.sessionType === "quick_focus_2m" ||
                  session.sessionType === "momentum_focus_5m";
                const isCapped =
                  session.status === "completed" &&
                  session.isValid &&
                  session.creditedMinutes < session.actualMinutes;

                return (
                  <li
                    key={session.id}
                    className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-3.5 last:border-b-0 sm:px-6"
                  >
                    <span
                      className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${
                        isRunning
                          ? "bg-accent-soft text-accent"
                          : session.isValid
                            ? "bg-success-soft text-success"
                            : isShortSession && !isCancelled
                              ? "bg-accent-soft text-accent"
                              : "bg-warning-soft text-warning"
                      }`}
                    >
                      <Timer className="size-3.5" strokeWidth={1.9} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12.5px] font-medium">
                        {session.taskTitle ?? (isVi ? "Tập trung tự do" : "Free focus")}
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted tabular-nums">
                        {formatTime(session.startedAt, timezone)} ·{" "}
                        {formatFocusModeLabel(session.mode)} ·{" "}
                        {isRunning
                          ? isVi
                            ? `Dự kiến ${session.plannedMinutes} phút · đang chạy`
                            : `${session.plannedMinutes} min planned · in progress`
                          : isCancelled
                            ? isVi ? "Đã hủy · 0 phút" : "Cancelled · 0 min credited"
                            : formatSessionDurationSummary(session)}
                      </p>
                    </div>
                    {isRunning ? (
                      <Badge tone="accent">{isVi ? "Đang chạy" : "In progress"}</Badge>
                    ) : isCancelled ? (
                      <Badge tone="neutral">{isVi ? "Đã hủy" : "Cancelled"}</Badge>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        {isCapped ? (
                          <Badge tone="neutral">
                            {isVi ? "Áp dụng trần 2×" : "2× cap applied"}
                          </Badge>
                        ) : null}
                        <Badge
                          tone={
                            session.isValid
                              ? "success"
                              : isShortSession
                                ? "accent"
                                : "warning"
                          }
                        >
                          {session.isValid
                            ? isVi ? "Hợp lệ" : "Verified"
                            : isShortSession
                              ? isVi ? "Tập trung ngắn" : "Short focus"
                              : isVi ? "Dưới tối thiểu" : "Below minimum"}
                        </Badge>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </Card>
        )}
      </section>
    </div>
  );
}
