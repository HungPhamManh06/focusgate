import { todayIso } from "@/lib/data/format";
import { AccountabilityCard } from "@/components/domain/accountability-card";
import { AiCoachCard } from "@/components/domain/ai-coach-card";
import { GuardIntegrityCard } from "@/components/domain/guard-integrity-card";
import { DashboardActivityTabs } from "@/components/domain/dashboard-activity-tabs";
import { DashboardBentoCustomizer } from "@/components/domain/dashboard-bento-customizer";
import { DayPulseTabs } from "@/components/domain/day-pulse-tabs";
import { RetryButton } from "@/components/ui/retry-button";
import { DayTimelineRibbon } from "@/components/domain/day-timeline-ribbon";
import { EnergyCheckinPill } from "@/components/domain/energy-checkin-pill";
import { EveningClutchLauncher } from "@/components/domain/evening-clutch-launcher";
import { FocusFootprintBar } from "@/components/domain/focus-footprint-bar";
import { FocusGhostCard } from "@/components/domain/focus-ghost-card";
import { GameLoopHub } from "@/components/domain/game-loop-hub";
import { GettingStartedStrip } from "@/components/domain/getting-started-strip";
import { MorningRitualBanner } from "@/components/domain/morning-ritual-banner";
import { MottoCarouselStrip } from "@/components/domain/motto-carousel-strip";
import { RewardWalletCard } from "@/components/domain/reward-wallet-card";
import { DashboardRankPulseCard } from "@/components/domain/rank/dashboard-rank-pulse-card";
import { TodaysWinsStrip } from "@/components/domain/todays-wins-strip";
import { WeeklyPeekStrip } from "@/components/domain/weekly-peek-strip";
import { getNextMoveCandidate, getUpcomingTasks } from "@/lib/data/dashboard";
import { getActiveSession, getRecentSessions, getTodayFocusSummary } from "@/lib/data/focus";
import { getHealthSummary } from "@/lib/data/health";
import { getTodayPlan } from "@/lib/data/planner";
import { getRankOverview } from "@/lib/data/rank";
import { getRankChallengeOverview } from "@/lib/data/rank-challenges";
import { getWallet } from "@/lib/data/rewards";
import { getStatistics } from "@/lib/data/stats";
import { getTaskCounts, listTasks } from "@/lib/data/tasks";
import { getV2Settings } from "@/lib/data/v2-settings";
import { listPlanSchedules } from "@/lib/data/v3-features";
import { getPartnerOverview, getStalledTasks } from "@/lib/data/v4-ecosystem";
import { getGuardOverview } from "@/lib/data/guard-integrity";
import { getFocusGhostSnapshot } from "@/lib/data/focus-ghost";
import { fetchTodayCalendarEvents } from "@/lib/data/v5-ecosystem";
import { getWorkspace } from "@/lib/data/workspace";
import {
  filterDueSoonTasks,
} from "@/lib/domain/dashboard-state";
import { generateWeeklyCoachInsights } from "@/lib/domain/focus-coach";
import {
  buildLoadDiagnosticEntry,
  classifyLoadError,
  createDiagnosticReference,
  getSafeErrorMessage,
} from "@/lib/domain/load-error";
import type { FocusSession } from "@/lib/data/types";
import type { Task } from "@/lib/data/types";

export const dynamic = "force-dynamic";

type ActiveSessionState =
  | { status: "loaded"; session: FocusSession }
  | { status: "empty" }
  | { status: "error"; error: unknown };

function logLoadError(route: string, step: string, error: unknown) {
  try {
    console.error(JSON.stringify(buildLoadDiagnosticEntry({ tag: "focusgate.dashboard.error", route, step, error })));
  } catch {
    // Never let diagnostics break rendering.
  }
}

export default async function DiscoverDetailsPage() {
  let workspace!: Awaited<ReturnType<typeof getWorkspace>>;
  let plan!: Awaited<ReturnType<typeof getTodayPlan>>;
  let focus!: Awaited<ReturnType<typeof getTodayFocusSummary>>;

  let wallet: Awaited<ReturnType<typeof getWallet>> | null = null;
  let upcomingRaw: Awaited<ReturnType<typeof getUpcomingTasks>> = [];
  let sessions: Awaited<ReturnType<typeof getRecentSessions>> = [];
  let counts: Awaited<ReturnType<typeof getTaskCounts>> | null = null;
  let activeSessionState: ActiveSessionState = { status: "empty" };
  let v2Settings: Awaited<ReturnType<typeof getV2Settings>> | null = null;
  let stalledTasks: Awaited<ReturnType<typeof getStalledTasks>> = [];
  let openTasksRaw: Awaited<ReturnType<typeof listTasks>> = [];
  let guardOverview: Awaited<ReturnType<typeof getGuardOverview>> | null = null;
  let focusGhostSnapshot: Awaited<ReturnType<typeof getFocusGhostSnapshot>> | null = null;
  let partnerOverview: Awaited<ReturnType<typeof getPartnerOverview>> = {
    pendingInviteCode: null,
    partners: [],
  };
  const unavailable: string[] = [];
  let upcomingLoadFailed = false;
  let sessionsLoadFailed = false;
  let countsLoadFailed = false;
  let stalledLoadFailed = false;
  let openTasksLoadFailed = false;

  let dashboardErrorRaw: unknown = null;
  let dashboardReference: string | null = null;

  // Required core data.
  try {
    [workspace, plan, focus] = await Promise.all([
      getWorkspace(),
      getTodayPlan(),
      getTodayFocusSummary(),
    ]);
  } catch (error) {
    const classification = classifyLoadError(error);
    if (classification.category === "authentication") throw error;
    dashboardErrorRaw = error;
    dashboardReference = createDiagnosticReference(error);
    logLoadError("/", "core", error);
  }

  if (dashboardErrorRaw) {
    const settings = await getV2Settings().catch(() => null);
    const isVi = settings?.language === "vi";
    const locale = isVi ? "vi" : "en";
    return (
      <div className="mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-8 sm:py-8">
        <div className="rounded-2xl border border-danger/30 bg-danger-soft px-5 py-6">
          <h1 className="text-[16px] font-semibold text-danger">
            {isVi ? "Không thể tải bảng điều khiển" : "Could not load dashboard"}
          </h1>
          <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">
            {getSafeErrorMessage(dashboardErrorRaw, locale)}
          </p>
          {dashboardReference ? (
            <p className="mt-1 text-[11.5px] text-muted">Reference: {dashboardReference}</p>
          ) : null}
          <div className="mt-4">
            <RetryButton label={isVi ? "Thử lại" : "Retry"} />
          </div>
        </div>
      </div>
    );
  }

  // Important but recoverable data.
  const recoverable = await Promise.all([
    getWallet()
      .then((value) => ({ ok: true as const, value }))
      .catch((error) => {
        if (classifyLoadError(error).category === "authentication") throw error;
        logLoadError("/", "getWallet", error);
        unavailable.push("wallet");
        return { ok: false as const, error };
      }),
    getUpcomingTasks(5)
      .then((value) => ({ ok: true as const, value }))
      .catch((error) => {
        if (classifyLoadError(error).category === "authentication") throw error;
        logLoadError("/", "getUpcomingTasks", error);
        unavailable.push("upcoming");
        return { ok: false as const, error };
      }),
    getRecentSessions(5)
      .then((value) => ({ ok: true as const, value }))
      .catch((error) => {
        if (classifyLoadError(error).category === "authentication") throw error;
        logLoadError("/", "getRecentSessions", error);
        unavailable.push("sessions");
        return { ok: false as const, error };
      }),
    getTaskCounts()
      .then((value) => ({ ok: true as const, value }))
      .catch((error) => {
        if (classifyLoadError(error).category === "authentication") throw error;
        logLoadError("/", "getTaskCounts", error);
        unavailable.push("counts");
        return { ok: false as const, error };
      }),
    getV2Settings()
      .then((value) => ({ ok: true as const, value }))
      .catch((error) => {
        if (classifyLoadError(error).category === "authentication") throw error;
        logLoadError("/", "getV2Settings", error);
        return { ok: false as const, error };
      }),
    getStalledTasks()
      .then((value) => ({ ok: true as const, value }))
      .catch((error) => {
        if (classifyLoadError(error).category === "authentication") throw error;
        logLoadError("/", "getStalledTasks", error);
        unavailable.push("stalled");
        return { ok: false as const, error };
      }),
    listTasks({ view: "open" })
      .then((value) => ({ ok: true as const, value }))
      .catch((error) => {
        if (classifyLoadError(error).category === "authentication") throw error;
        logLoadError("/", "listTasks", error);
        unavailable.push("openTasks");
        return { ok: false as const, error };
      }),
    getGuardOverview()
      .then((value) => ({ ok: true as const, value }))
      .catch((error) => {
        if (classifyLoadError(error).category === "authentication") throw error;
        logLoadError("/", "getGuardOverview", error);
        return { ok: false as const, error };
      }),
    getPartnerOverview()
      .then((value) => ({ ok: true as const, value }))
      .catch((error) => {
        if (classifyLoadError(error).category === "authentication") throw error;
        logLoadError("/", "getPartnerOverview", error);
        return { ok: false as const, error };
      }),
    ]);

  const [
    walletR,
    upcomingR,
    sessionsR,
    countsR,
    v2R,
    stalledR,
    openTasksR,
    guardR,
    partnerR,
  ] = recoverable;

  if (walletR.ok) wallet = walletR.value;
  else {
    if (classifyLoadError(walletR.error).category === "authentication") throw walletR.error;
  }

  if (upcomingR.ok) upcomingRaw = upcomingR.value;
  else upcomingLoadFailed = true;

  if (sessionsR.ok) sessions = sessionsR.value;
  else sessionsLoadFailed = true;

  if (countsR.ok) counts = countsR.value;
  else countsLoadFailed = true;

  if (v2R.ok) v2Settings = v2R.value;

  if (stalledR.ok) stalledTasks = stalledR.value;
  else stalledLoadFailed = true;

  if (openTasksR.ok) openTasksRaw = openTasksR.value;
  else openTasksLoadFailed = true;

  if (guardR.ok) guardOverview = guardR.value;

  if (partnerR.ok) partnerOverview = partnerR.value;

  // Active session: explicit state, never null-on-error.
  try {
    const session = await getActiveSession();
    activeSessionState = session ? { status: "loaded", session } : { status: "empty" };
  } catch (error) {
    if (classifyLoadError(error).category === "authentication") throw error;
    logLoadError("/", "getActiveSession", error);
    unavailable.push("activeSession");
    activeSessionState = { status: "error", error };
  }

  // Optional decoration and widgets.
  const [nextMove, schedules, busyEvents, weeklyStats, weeklyHealth, rankOverview, rankChallenges, focusGhostSnapshotR] =
    await Promise.all([
            getNextMoveCandidate(plan)
        .catch((error) => {
          if (classifyLoadError(error).category === "authentication") throw error;
          logLoadError("/", "getNextMoveCandidate", error);
          return null;
        }),
      listPlanSchedules(plan?.id ?? null).catch((error) => {
        if (classifyLoadError(error).category === "authentication") throw error;
        logLoadError("/", "listPlanSchedules", error);
        return [];
      }),
      fetchTodayCalendarEvents(v2Settings?.calendarIcsUrl, todayIso(workspace.profile.timezone)).catch((error) => {
        if (classifyLoadError(error).category === "authentication") throw error;
        logLoadError("/", "fetchTodayCalendarEvents", error);
        return [];
      }),
      getStatistics(7, v2Settings?.language ?? "en").catch((error) => {
        if (classifyLoadError(error).category === "authentication") throw error;
        logLoadError("/", "getStatistics", error);
        return null;
      }),
      getHealthSummary(7, workspace.profile.timezone).catch((error) => {
        if (classifyLoadError(error).category === "authentication") throw error;
        logLoadError("/", "getHealthSummary", error);
        return null;
      }),
      getRankOverview().catch((error) => {
        if (classifyLoadError(error).category === "authentication") throw error;
        logLoadError("/", "getRankOverview", error);
        return null;
      }),
      getRankChallengeOverview().catch((error) => {
        if (classifyLoadError(error).category === "authentication") throw error;
        logLoadError("/", "getRankChallengeOverview", error);
        return null;
      }),
      getFocusGhostSnapshot(v2Settings?.language === "vi" ? "vi" : "en").catch((error) => {
        if (classifyLoadError(error).category === "authentication") throw error;
        logLoadError("/", "getFocusGhostSnapshot", error);
        return null;
            }),
    ]);

  if (focusGhostSnapshotR) focusGhostSnapshot = focusGhostSnapshotR;

  const coachInsights = weeklyStats
    ? generateWeeklyCoachInsights({
        days: weeklyStats.days,
        healthDays: weeklyHealth?.days ?? [],
        hourlyFocus: weeklyStats.hourlyBreakdown ?? [],
        blockedAttempts: weeklyStats.blockedAttempts ?? 0,
        completionRate: weeklyStats.completionRate,
      })
    : [];

  const dueSoonTasks = filterDueSoonTasks(upcomingRaw, nextMove?.task.id, 5);
  const clutchTasks = openTasksRaw.slice(0, 16).map((task: Task) => ({
    id: task.id,
    title: task.title,
    kind: task.kind,
    status: task.status,
    inTodayPlan: (plan?.tasks ?? []).some((planTask) => planTask.taskId === task.id),
  }));
  const locale = v2Settings?.language ?? "en";
  const isVi = locale === "vi";
  const activeSession = activeSessionState.status === "loaded" ? activeSessionState.session : null;

  return (
    <div className="mx-auto w-full max-w-[1280px] overflow-x-hidden px-4 py-6 sm:px-8 sm:py-8 lg:px-10">
      {unavailable.length > 0 ? (
        <div className="mb-4 rounded-2xl border border-warning/30 bg-warning-soft px-4 py-3 text-[12.5px] text-ink-soft">
          {isVi
            ? "Một số phần dữ liệu hiện không khả dụng. Vui lòng thử lại."
            : "Some data sections are currently unavailable. Please try again."}
          <span className="ml-2">
            <RetryButton label={isVi ? "Thử lại" : "Retry"} />
          </span>
        </div>
      ) : null}

      {activeSessionState.status === "error" ? (
        <div className="mb-4 rounded-2xl border border-warning/30 bg-warning-soft px-4 py-3 text-[12.5px] text-ink-soft">
          {isVi
            ? "Không thể xác minh phiên tập trung đang hoạt động. Một số thao tác bị tắt."
            : "Could not verify the active focus session. Some actions are disabled."}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-ink">{isVi ? "Khám phá hôm nay" : "Explore today"}</h1>
        <DashboardBentoCustomizer />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        {wallet && <RewardWalletCard wallet={wallet} timezone={workspace.profile.timezone} locale={locale} />}
        {focusGhostSnapshot && <FocusGhostCard snapshot={focusGhostSnapshot} locale={locale} />}
      </div>
      {/* 2. Guard Shield + Accountability Partner (secondary — hidden in compact view) */}
      <section className="mt-4 grid gap-4 lg:grid-cols-2" data-zen-hide="true">
        <GuardIntegrityCard overview={guardOverview} isVi={isVi} />
        <AccountabilityCard
          pendingInviteCode={partnerOverview.pendingInviteCode}
          partners={partnerOverview.partners}
        />
      </section>

      {/* 2. Game Loop Hub (Daily Chest, Zero-Friction 5m Quick Play, Combo & Rested XP) */}
      <div data-zen-hide="true">
        <GameLoopHub
          todayIso={todayIso(workspace.profile.timezone)}
          nextTaskId={nextMove?.task.id ?? null}
          nextTaskTitle={nextMove?.task.title ?? null}
        />
      </div>

      {/* 2b. Mood Recovery 2.0 — Random Restart entry card */}
      <div className="mt-4" data-bento-id="mood-recovery" data-zen-hide="true">
        <EveningClutchLauncher
          variant="card"
          todayIso={todayIso(workspace.profile.timezone)}
          remainingTasks={clutchTasks}
          source="dashboard_card"
          tasksAvailable={!openTasksLoadFailed}
        />
      </div>

      {/* 3. Rank pulse + onboarding nudge (secondary — hidden in compact view) */}
      <div data-zen-hide="true">
        {rankOverview ? (
          <DashboardRankPulseCard
            overview={rankOverview}
            challenges={rankChallenges}
            isVi={isVi}
          />
        ) : null}
        <GettingStartedStrip
          hasTasks={counts ? counts.total > 0 : false}
          tasksAvailable={!countsLoadFailed}
          hasPlan={Boolean(plan)}
          hasSessions={sessions.length > 0 || focus.seconds > 0}
        />
        {!plan ? (
          <div data-bento-id="ritual" className="mt-4">
            <MorningRitualBanner suggestedTasks={upcomingRaw} />
          </div>
        ) : null}
      </div>
      {/* 3. Unified Tabbed Day Pulse Bento (Timeline · Focus Footprint · 7-Day Peek · Wins & Energy) */}
      <div data-zen-hide="true">
        <DayPulseTabs
          locale={locale}
          timelineSlot={
            <div data-bento-id="timeline">
              <DayTimelineRibbon
                schedules={schedules}
                busyEvents={busyEvents}
                activeSession={activeSession}
                activeSessionStatus={activeSessionState.status}
                locale={locale}
              />
            </div>
          }
          footprintSlot={
            <FocusFootprintBar
              sessions={sessions.map((s) => ({
                id: s.id,
                startedAt: s.startedAt,
                creditedMinutes: s.creditedMinutes,
                isValid: s.isValid,
                taskTitle: s.taskTitle,
              }))}
              totalMinutes={focus.minutes}
            />
          }
          weeklySlot={
            weeklyStats ? (
              <div data-bento-id="weekly">
                <WeeklyPeekStrip days={weeklyStats.days} locale={locale} />
              </div>
            ) : null
          }
          energySlot={
            <div className="space-y-3">
              <div data-bento-id="wins">
                <TodaysWinsStrip
                  completedTitles={(plan?.tasks ?? []).filter((t) => Boolean(t.completedAt)).map((t) => t.title)}
                  locale={locale}
                />
              </div>
              <EnergyCheckinPill />
              <MottoCarouselStrip />
            </div>
          }
        />
      </div>

      {/* 4. Compact 2-Column Bottom Row — Tabbed Activity (Due Soon / Sessions) + AI Focus Coach */}
      <section
        className="mt-5 grid gap-5 lg:grid-cols-2 lg:items-start"
        aria-label={isVi ? "Hoạt động và trợ lý tập trung" : "Activity and focus coach"}
        data-zen-hide="true"
      >
        {sessionsLoadFailed || upcomingLoadFailed || stalledLoadFailed ? (
          <div className="lg:col-span-2 rounded-2xl border border-warning/30 bg-warning-soft px-4 py-3 text-[12.5px] text-ink-soft">
            {sessionsLoadFailed ? (isVi ? "Lịch sử phiên không khả dụng. " : "Session history unavailable. ") : ""}
            {upcomingLoadFailed ? (isVi ? "Việc sắp tới không khả dụng. " : "Upcoming tasks unavailable. ") : ""}
            {stalledLoadFailed ? (isVi ? "Gợi ý AI không khả dụng. " : "AI coach data unavailable. ") : ""}
          </div>
        ) : null}
        <DashboardActivityTabs
          dueSoonTasks={dueSoonTasks}
          recentSessions={sessions}
          timezone={workspace.profile.timezone}
          minValidFocusMinutes={workspace.settings.minValidFocusMinutes}
          locale={locale}
          dueSoonAvailable={!upcomingLoadFailed}
          sessionsAvailable={!sessionsLoadFailed}
        />
        <AiCoachCard stalledTasks={stalledTasks} insights={coachInsights} />
      </section>

    </div>
  );
}
