import type { RankChallengeOverview } from "@focusgate/shared-contracts";
import { CalendarRange, Check, Flame, Target } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { RankChallengeEmptyState } from "./rank-challenge-empty-state";
import { RankQuestCard } from "./rank-quest-card";

/**
 * Daily and weekly assignments, rendered from `getRankChallengeOverview()`.
 * Nothing here can complete a quest or claim XP: completion is decided by the
 * database from verified events, and the card shows what the server paid.
 */
export function RankQuestBoard({
  overview,
  isVi,
}: {
  overview: Pick<RankChallengeOverview, "daily" | "weekly" | "dailyXp" | "dailyCap">;
  isVi: boolean;
}) {
  const dailyDone = overview.daily.filter((quest) => quest.status === "completed").length;
  const weeklyDone = overview.weekly.filter((quest) => quest.status === "completed").length;
  const allDailyDone = overview.daily.length > 0 && dailyDone >= overview.daily.length;
  const allWeeklyDone = overview.weekly.length > 0 && weeklyDone >= overview.weekly.length;
  const weeklyPercent =
    overview.weekly.length > 0 ? Math.round((weeklyDone / overview.weekly.length) * 100) : 0;
  const capPercent =
    overview.dailyCap <= 0
      ? 0
      : Math.min(100, Math.floor((overview.dailyXp / overview.dailyCap) * 100));

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex-col items-start gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle className="flex flex-wrap items-center gap-2">
              <Flame className="size-4 text-accent" aria-hidden />
              {isVi ? "Nhiệm vụ hằng ngày" : "Daily quests"}
              <span
                className={
                  allDailyDone
                    ? "inline-flex items-center gap-1 rounded-full border border-success/35 bg-success/10 px-2 py-0.5 text-[11px] font-semibold text-success tabular-nums"
                    : "rounded-full border border-line bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium text-muted tabular-nums"
                }
              >
                {allDailyDone ? (
                  <>
                    <Check className="size-3" aria-hidden="true" />
                    {dailyDone}/{overview.daily.length}
                  </>
                ) : (
                  `${dailyDone}/${overview.daily.length}`
                )}
              </span>
            </CardTitle>
            <p className="mt-1 text-[12px] text-muted">
              {isVi
                ? "Giao theo ngày lịch địa phương của bạn. Tiến độ chỉ đến từ nhiệm vụ và phiên tập trung đã xác minh."
                : "Assigned on your local calendar day. Progress only comes from verified plan tasks and focus sessions."}
            </p>
          </div>
          <span
            className="shrink-0 rounded-full border border-line bg-surface-2 px-2 py-1 text-[11px] font-medium text-muted tabular-nums"
            title={
              overview.dailyCap > 0
                ? isVi
                  ? "Giới hạn XP dương mỗi ngày, dùng chung với XP nhiệm vụ và trùm"
                  : "Daily positive XP cap, shared with quest and boss rewards"
                : isVi
                  ? "Tổng XP dương đã kiếm hôm nay (không giới hạn)"
                  : "Total positive XP earned today (unlimited)"
            }
          >
            {overview.dailyCap > 0
              ? `${isVi ? "Hôm nay" : "Today"} ${overview.dailyXp}/${overview.dailyCap} XP`
              : `${isVi ? "Hôm nay" : "Today"} +${overview.dailyXp} XP`}
          </span>
        </CardHeader>
        <CardContent className="pt-4">
          {overview.dailyCap > 0 ? (
            <div className="mb-3 h-1 overflow-hidden rounded-full bg-line/70">
              <div
                className="h-full rounded-full bg-accent/70 transition-[width] duration-500 ease-out"
                style={{ width: `${capPercent}%` }}
              />
            </div>
          ) : null}
          {overview.daily.length === 0 ? (
            <RankChallengeEmptyState period="daily" isVi={isVi} />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {overview.daily.map((quest) => (
                <RankQuestCard key={quest.id} quest={quest} isVi={isVi} />
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-col items-start gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle className="flex flex-wrap items-center gap-2">
              <Target className="size-4 text-accent" aria-hidden />
              {isVi ? "Thử thách hằng tuần" : "Weekly quests"}
              <span
                className={
                  allWeeklyDone
                    ? "inline-flex items-center gap-1 rounded-full border border-success/35 bg-success/10 px-2 py-0.5 text-[11px] font-semibold text-success tabular-nums"
                    : "rounded-full border border-line bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium text-muted tabular-nums"
                }
              >
                {allWeeklyDone ? (
                  <>
                    <Check className="size-3" aria-hidden="true" />
                    {weeklyDone}/{overview.weekly.length}
                  </>
                ) : (
                  `${weeklyDone}/${overview.weekly.length}`
                )}
              </span>
            </CardTitle>
            <p className="mt-1 flex items-center gap-1 text-[12px] text-muted">
              <CalendarRange className="size-3" aria-hidden />
              {isVi
                ? "Bắt đầu từ thứ Hai theo múi giờ của bạn, giữ nguyên khi đổi múi giờ giữa tuần."
                : "Weeks start Monday in your timezone and stay fixed if you change it mid-week."}
            </p>
          </div>
        </CardHeader>
        <CardContent className="pt-4">
          {overview.weekly.length > 0 ? (
            <div className="mb-3 h-1 overflow-hidden rounded-full bg-line/70">
              <div
                className={
                  allWeeklyDone
                    ? "h-full rounded-full bg-success transition-[width] duration-500 ease-out"
                    : "h-full rounded-full bg-accent/70 transition-[width] duration-500 ease-out"
                }
                style={{ width: `${weeklyPercent}%` }}
              />
            </div>
          ) : null}
          {overview.weekly.length === 0 ? (
            <RankChallengeEmptyState period="weekly" isVi={isVi} />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {overview.weekly.map((quest) => (
                <RankQuestCard key={quest.id} quest={quest} isVi={isVi} />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
