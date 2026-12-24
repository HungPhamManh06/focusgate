import Link from "next/link";
import {
  BarChart3,
  CalendarDays,
  CheckCircle2,
  Clapperboard,
  Flame,
  Sparkles,
  Timer,
  TrendingDown,
} from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Progress } from "@/components/ui/progress";
import { StatCard } from "@/components/ui/stat-card";
import { AnalyticsStudioCharts } from "@/components/domain/analytics-studio-charts";
import { CircadianFocusHeatmap } from "@/components/domain/circadian-focus-heatmap";
import { DisciplineHeatmapCard } from "@/components/domain/discipline-heatmap-card";
import { DisciplineScoreRing } from "@/components/domain/discipline-score-ring";
import { DailyReceiptCard } from "@/components/domain/daily-receipt-card";
import { FocusGardenAndLetter } from "@/components/domain/focus-garden-letter";
import { MonthlyTargetAndTriggers } from "@/components/domain/monthly-target-triggers";
import { WeeklyComparisonChart } from "@/components/domain/weekly-comparison-chart";
import { DistractionSleepCard } from "@/components/domain/distraction-sleep-card";
import { FocusPassportCard } from "@/components/domain/focus-passport-card";
import { FocusQuestsAndGateCard } from "@/components/domain/focus-quests-card";
import { HallOfFameCard } from "@/components/domain/hall-of-fame-card";
import { ReflectionHistoryCard } from "@/components/domain/reflection-history-card";
import { StreakMilestonesCard } from "@/components/domain/streak-milestones-card";
import { WeeklyAiDigestCard } from "@/components/domain/weekly-ai-digest-card";
import { WeeklyReviewCard } from "@/components/domain/weekly-review-modal";
import { YearlyDisciplineGrid } from "@/components/domain/yearly-discipline-grid";
import { buildDailySeals } from "@/lib/domain/focus-passport";
import { getWeeklyReviewContext } from "@/lib/data/v4-ecosystem";
import { listFocusQuests } from "@/lib/data/v5-ecosystem";
import { BarChart } from "@/components/charts/bar-chart";
import { formatDate, formatMinutes, todayIso } from "@/lib/data/format";
import { getHealthSummary } from "@/lib/data/health";
import { getStatistics } from "@/lib/data/stats";
import { getV2Settings } from "@/lib/data/v2-settings";
import { getWorkspace } from "@/lib/data/workspace";
import { cn } from "@/lib/utils";
import { HealthLogCard } from "./health-log-card";
import { StatisticsTabsShell } from "./statistics-tabs-shell";

export const dynamic = "force-dynamic";

const periods = [
  { value: 7, label: "7 days", labelVi: "7 ngày" },
  { value: 30, label: "30 days", labelVi: "30 ngày" },
  { value: 90, label: "90 days", labelVi: "90 ngày" },
  { value: 365, label: "365 days", labelVi: "365 ngày" },
] as const;

export default async function StatisticsPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string }>;
}) {
  const params = await searchParams;
  const requested = Number(params.period);
  const period = periods.some((option) => option.value === requested) ? requested : 7;

  const [workspace, v2Settings] = await Promise.all([
    getWorkspace(),
    getV2Settings().catch(() => null),
  ]);
  const locale = v2Settings?.language ?? "en";
  const isVi = locale === "vi";
  const stats = await getStatistics(period, locale);
  const { timezone } = workspace.profile;
  const health = await getHealthSummary(period, timezone);
  const [weeklyReview, focusQuests] = await Promise.all([
    getWeeklyReviewContext().catch(() => null),
    listFocusQuests().catch(() => []),
  ]);
  const passportSummary = buildDailySeals(stats.days, health.days);

  const activeDays = stats.days.filter((day) => day.focusMinutes > 0).length;
  const averageFocus = Math.round(stats.focusMinutes / stats.periodDays);
  const hasActivity =
    stats.focusMinutes > 0 || stats.tasksCompleted > 0 || stats.entertainmentMinutes > 0;
  const bestLabel = stats.bestDay
    ? formatDate(`${stats.bestDay.date}T12:00:00Z`, { weekday: "short", day: "numeric", month: "short" }, "UTC", locale)
    : null;

  return (
    <div className="mx-auto w-full max-w-[1280px] px-5 py-8 sm:px-8 sm:py-10">
      <PageHeader
        eyebrow={isVi ? "Thống kê" : "Statistics"}
        title={isVi ? "Số liệu thực tế, không cảm tính." : "Proof, not vibes."}
        description={
          isVi
            ? "Điều gì thực sự đã diễn ra với sự tập trung của bạn — phiên hợp lệ, việc đã xong và thời gian giải trí đã dùng."
            : "What actually happened to your attention — verified focus, finished work, and the entertainment you paid for."
        }
        actions={
          <>
            <Link
              href="/discover/replay"
              className={buttonVariants({ variant: "subtle", size: "md" })}
            >
              <Clapperboard className="size-4" />
              {isVi ? "Xem Thước phim" : "View Replay"}
            </Link>
            <Link href="/focus" className={buttonVariants({ variant: "outline", size: "md" })}>
              <Timer className="size-4" /> {isVi ? "Bắt đầu phiên" : "Start a session"}
            </Link>
            <Link href="/wallet" className={buttonVariants({ variant: "ghost", size: "md" })}>
              {isVi ? "Ví thưởng" : "Wallet"}
            </Link>
          </>
        }
      />

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label={isVi ? "Chọn khoảng thời gian" : "Choose reporting period"}
          className="inline-flex flex-wrap items-center gap-1 rounded-2xl border border-line/90 bg-surface p-1 shadow-xs sm:w-fit"
        >
          {periods.map((option) => (
            <Link
              key={option.value}
              href={`/statistics?period=${option.value}`}
              aria-current={period === option.value ? "true" : undefined}
              className={cn(
                "inline-flex h-9 items-center rounded-xl px-3.5 text-[12px] font-semibold transition-all",
                period === option.value
                  ? "bg-ink text-canvas shadow-xs"
                  : "text-muted hover:bg-surface-2 hover:text-ink",
              )}
            >
              {isVi ? option.labelVi : option.label}
            </Link>
          ))}
        </div>

        {typeof stats.peakFocusHour === "number" ? (
          <div className="inline-flex items-center gap-2 rounded-full border border-accent/25 bg-accent-soft/70 px-3.5 py-1.5 text-[11.5px] font-medium text-accent">
            <Sparkles className="size-3.5" />
            <span>
              {isVi ? "Khung giờ vàng:" : "Peak focus hour:"}{" "}
              <strong className="font-mono font-semibold tabular-nums">
                {String(stats.peakFocusHour).padStart(2, "0")}:00 –{" "}
                {String((stats.peakFocusHour + 1) % 24).padStart(2, "0")}:00
              </strong>
            </span>
          </div>
        ) : null}
      </div>

      <DisciplineScoreRing
        activeDays={activeDays}
        periodDays={stats.periodDays}
        focusMinutes={stats.focusMinutes}
        completionRate={stats.completionRate}
        locale={locale}
      />

      <StatisticsTabsShell
        overviewPanel={
          <>
            <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard
                label={isVi ? "Tập trung hợp lệ" : "Verified focus"}
                value={formatMinutes(stats.focusMinutes)}
                hint={
                  isVi
                    ? `${stats.sessionCount} phiên · TB ${formatMinutes(averageFocus)}/ngày`
                    : `${stats.sessionCount} sessions · avg ${formatMinutes(averageFocus)}/day`
                }
                icon={Timer}
                tone="accent"
              />
              <StatCard
                label={isVi ? "Nhiệm vụ hoàn thành" : "Tasks completed"}
                value={String(stats.tasksCompleted)}
                hint={
                  stats.tasksCompleted + stats.openTasks > 0
                    ? isVi
                      ? `${stats.openTasks} đang mở · hoàn thành ${stats.completionRate}%`
                      : `${stats.openTasks} open · ${stats.completionRate}% completion`
                    : isVi
                      ? "Chưa có nhiệm vụ nào trong kỳ này"
                      : "No tasks logged in this period"
                }
                icon={CheckCircle2}
                tone={stats.tasksCompleted > 0 ? "success" : "default"}
              />
              <StatCard
                label={isVi ? "Giải trí" : "Entertainment"}
                value={formatMinutes(stats.entertainmentMinutes)}
                hint={
                  (stats.blockedAttempts ?? 0) > 0
                    ? isVi
                      ? `${stats.blockedAttempts} lần bị chặn`
                      : `${stats.blockedAttempts} blocked attempt${stats.blockedAttempts === 1 ? "" : "s"}`
                    : isVi
                      ? "Đổi bằng phút thưởng đã kiếm"
                      : "Paid for with earned minutes"
                }
                icon={TrendingDown}
                tone="warning"
              />
              <StatCard
                label={isVi ? "Phiên hợp lệ" : "Valid sessions"}
                value={stats.sessionCount > 0 ? `${stats.validRate}%` : "—"}
                hint={
                  stats.sessionCount > 0
                    ? isVi
                      ? `${stats.sessionCount - Math.round((stats.sessionCount * stats.validRate) / 100)} phiên dưới ngưỡng tối thiểu`
                      : `${stats.sessionCount - Math.round((stats.sessionCount * stats.validRate) / 100)} below the minimum`
                    : isVi
                      ? "Chưa có phiên nào trong kỳ này"
                      : "No completed sessions in this period"
                }
                icon={Flame}
              />
            </section>

            <WeeklyAiDigestCard
              focusMinutes={stats.focusMinutes}
              periodDays={stats.periodDays}
              completionRate={stats.completionRate}
              peakFocusHour={stats.peakFocusHour}
              currentStreak={passportSummary.currentStreak}
              avgSleepMinutes={health.avgSleepMinutes}
              blockedAttempts={stats.blockedAttempts ?? 0}
              locale={locale}
            />

            <AnalyticsStudioCharts
              days={stats.days}
              categoryBreakdown={stats.categoryBreakdown ?? []}
              completionRate={stats.completionRate}
              avgSleepMinutes={health.avgSleepMinutes}
              avgSteps={health.avgSteps}
              currentStreak={passportSummary.currentStreak}
              locale={locale}
            />

            <MonthlyTargetAndTriggers focusMinutes={stats.focusMinutes} locale={locale} />

            {!hasActivity ? (
              <Card>
                <EmptyState
                  icon={BarChart3}
                  title={isVi ? "Chưa có hoạt động trong kỳ này" : "No activity in this period"}
                  description={
                    isVi
                      ? "Các phiên tập trung và nhiệm vụ hoàn thành sẽ tạo nên nhịp độ của bạn tại đây."
                      : "Focus sessions and completed tasks will create your rhythm here. The first block starts on the Focus screen."
                  }
                  action={
                    <Link href="/focus" className={buttonVariants({ variant: "accent", size: "sm" })}>
                      {isVi ? "Bắt đầu tập trung" : "Start focusing"}
                    </Link>
                  }
                  className="border-0 bg-transparent shadow-none"
                />
              </Card>
            ) : (
              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>{isVi ? "Chi tiết theo ngày" : "Daily breakdown"}</CardTitle>
                    <p className="mt-1 text-[12px] text-muted">
                      {isVi
                        ? "Tập trung, nhiệm vụ hoàn thành và giải trí đã dùng."
                        : "Focus, finished tasks and paid entertainment."}
                    </p>
                  </div>
                  <BarChart3 className="size-4 text-muted" strokeWidth={1.8} />
                </CardHeader>
                <CardContent className="pt-3">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[420px] text-left text-[11.5px]">
                      <thead>
                        <tr className="border-b border-line text-[10px] uppercase tracking-[0.08em] text-muted">
                          <th className="py-2 pr-3 font-medium">{isVi ? "Ngày" : "Day"}</th>
                          <th className="py-2 pr-3 text-right font-medium">{isVi ? "Tập trung" : "Focus"}</th>
                          <th className="py-2 pr-3 text-right font-medium">{isVi ? "Nhiệm vụ" : "Tasks"}</th>
                          <th className="py-2 text-right font-medium">{isVi ? "Giải trí" : "Entertainment"}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[...stats.days].reverse().map((day) => (
                          <tr key={day.date} className="border-b border-line/70 last:border-0">
                            <td className="py-2.5 pr-3 text-ink-soft">
                              {formatDate(`${day.date}T12:00:00Z`, { weekday: "short", day: "numeric", month: "short" }, "UTC", locale)}
                            </td>
                            <td className="py-2.5 pr-3 text-right font-medium">
                              {day.focusMinutes > 0 ? formatMinutes(day.focusMinutes) : "—"}
                            </td>
                            <td className="py-2.5 pr-3 text-right">{day.tasksCompleted || "—"}</td>
                            <td className="py-2.5 text-right">
                              {day.entertainmentMinutes > 0 ? formatMinutes(day.entertainmentMinutes) : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            )}
          </>
        }
        rhythmPanel={
          <>
            <DisciplineHeatmapCard days={stats.days} isVi={isVi} />
            <CircadianFocusHeatmap
              days={stats.days.map((d) => ({
                date: d.date,
                focusMinutes: d.focusMinutes,
                tasksCompleted: d.tasksCompleted,
              }))}
              locale={locale}
            />
            <WeeklyComparisonChart
              days={stats.days.map((d) => ({ date: d.date, focusMinutes: d.focusMinutes }))}
              locale={locale}
            />
            {hasActivity ? (
              <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
                <Card>
                  <CardHeader>
                    <div>
                      <CardTitle>{isVi ? "Nhịp độ tập trung" : "Focus rhythm"}</CardTitle>
                      <p className="mt-1 text-[12px] text-muted">
                        {isVi
                          ? `Số phút tập trung hợp lệ mỗi ngày trong ${stats.periodDays} ngày qua.`
                          : `Verified focus minutes per day over the last ${stats.periodDays} days.`}
                      </p>
                    </div>
                    <span className="font-display text-[26px] leading-none">
                      {formatMinutes(stats.focusMinutes)}
                    </span>
                  </CardHeader>
                  <CardContent className="pt-5">
                    <BarChart
                      data={stats.days.map((day) => ({ label: day.label, value: day.focusMinutes }))}
                      tone="accent"
                      height={192}
                    />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <div>
                      <CardTitle>{isVi ? "Sự đều đặn" : "Consistency"}</CardTitle>
                      <p className="mt-1 text-[12px] text-muted">
                        {isVi ? "Những phiên nhỏ, lặp lại đều đặn." : "Small blocks, repeated."}
                      </p>
                    </div>
                    <CalendarDays className="size-4 text-muted" strokeWidth={1.8} />
                  </CardHeader>
                  <CardContent className="space-y-5 pt-5">
                    <div>
                      <div className="flex items-baseline justify-between">
                        <p className="text-[11.5px] text-muted">
                          {isVi ? "Số ngày hoạt động" : "Active days"}
                        </p>
                        <p className="text-[12.5px] font-medium">
                          {activeDays}/{stats.periodDays}
                        </p>
                      </div>
                      <Progress
                        value={(activeDays / stats.periodDays) * 100}
                        tone="accent"
                        className="mt-2"
                      />
                    </div>
                    <div>
                      <div className="flex items-baseline justify-between">
                        <p className="text-[11.5px] text-muted">
                          {isVi ? "Tỉ lệ phiên hợp lệ" : "Valid session rate"}
                        </p>
                        <p className="text-[12.5px] font-medium">{stats.validRate}%</p>
                      </div>
                      <Progress
                        value={stats.validRate}
                        tone={stats.validRate >= 80 ? "success" : "warning"}
                        className="mt-2"
                      />
                    </div>
                    <div>
                      <div className="flex items-baseline justify-between">
                        <p className="text-[11.5px] text-muted">
                          {isVi ? "Hoàn thành nhiệm vụ" : "Task completion"}
                        </p>
                        <p className="text-[12.5px] font-medium">{stats.completionRate}%</p>
                      </div>
                      <Progress value={stats.completionRate} tone="ink" className="mt-2" />
                    </div>
                  </CardContent>
                </Card>
              </div>
            ) : null}
          </>
        }
        passportPanel={
          <>
            <StreakMilestonesCard
              currentStreak={passportSummary.currentStreak}
              activeDays={activeDays}
              isVi={isVi}
            />
            <FocusPassportCard
              statsDays={stats.days}
              healthDays={health.days}
              locale={locale}
            />
            <HallOfFameCard
              bestDayMinutes={stats.bestDay?.focusMinutes ?? 0}
              bestDayLabel={bestLabel}
              bestStreak={stats.bestStreak ?? passportSummary.currentStreak}
              totalFocusMinutes={stats.focusMinutes}
              goldSeals={passportSummary.goldCount}
              locale={locale}
            />
            <YearlyDisciplineGrid days={stats.days} locale={locale} />
            <FocusQuestsAndGateCard
              activeTheme={v2Settings?.gateTheme ?? "stone"}
              bestStreak={stats.bestStreak ?? stats.currentStreak ?? 0}
              weeklyFocusMinutes={stats.focusMinutes}
              quests={focusQuests}
            />
            <DailyReceiptCard
              displayName={workspace.profile.displayName}
              periodDays={stats.periodDays}
              focusMinutes={stats.focusMinutes}
              tasksCompleted={stats.tasksCompleted}
              goldSeals={passportSummary.goldCount}
              currentStreak={passportSummary.currentStreak}
              avgSleepMinutes={health.avgSleepMinutes}
              avgSteps={health.avgSteps}
              locale={locale}
              recentDays={stats.days.map((d) => ({
                date: d.date,
                focusMinutes: d.focusMinutes,
                tasksCompleted: d.tasksCompleted,
              }))}
            />
            <FocusGardenAndLetter
              displayName={workspace.profile.displayName}
              periodDays={stats.periodDays}
              focusMinutes={stats.focusMinutes}
              tasksCompleted={stats.tasksCompleted}
              currentStreak={passportSummary.currentStreak}
              bestDayLabel={bestLabel}
              bestDayMinutes={stats.bestDay?.focusMinutes ?? 0}
              locale={locale}
            />
            <ReflectionHistoryCard />
            {weeklyReview && (
              <WeeklyReviewCard
                weekStart={weeklyReview.weekStart}
                latestReview={weeklyReview.latestReview}
                completedThisWeek={weeklyReview.completedThisWeek}
                staleBacklog={weeklyReview.staleBacklog}
              />
            )}
          </>
        }
        healthPanel={
          <>
            <HealthLogCard
              health={health}
              todayDate={todayIso(timezone)}
              focusDays={stats.days.map((d) => ({ date: d.date, focusMinutes: d.focusMinutes }))}
            />
            <DistractionSleepCard
              days={stats.days}
              healthDays={health.days}
              hourlyFocus={stats.hourlyBreakdown ?? []}
              blockedAttempts={stats.blockedAttempts ?? 0}
            />
          </>
        }
      />

      <p className="mt-6 text-[10.5px] text-muted">
        {isVi
          ? `Múi giờ: ${timezone} · các kỳ bao gồm hôm nay. “Hợp lệ” nghĩa là máy chủ đã xác thực phiên.`
          : `Time zone: ${timezone} · periods include today. “Valid” means the backend verified the session.`}
      </p>
    </div>
  );
}
