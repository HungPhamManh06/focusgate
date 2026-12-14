"use client";

import type { RankQuest } from "@focusgate/shared-contracts";
import { CheckCircle2, Clock3, History } from "lucide-react";
import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDate } from "@/lib/data/format";
import { cn } from "@/lib/utils";
import { formatQuestPeriodWindow } from "./rank-challenge-format";
import {
  rankChallengeTitle,
  rankDomainLabel,
  rankMetricUnit,
  rankQuestPeriodLabel,
} from "./rank-labels";

type HistoryFilter = "all" | "completed" | "expired";

/**
 * Recently finished periods, bounded by the read RPC (twelve rows). Quests that
 * are still running today are shown in the boards above, not repeated here.
 */
export function RankChallengeHistory({
  history,
  isVi,
  timezone,
}: {
  history: RankQuest[];
  isVi: boolean;
  timezone: string;
}) {
  const [filter, setFilter] = useState<HistoryFilter>("all");
  const completedCount = history.filter((q) => q.status === "completed").length;
  const expiredCount = history.length - completedCount;
  const winRate = history.length > 0 ? Math.round((completedCount / history.length) * 100) : 0;

  const visible =
    filter === "all"
      ? history
      : history.filter((q) => (filter === "completed" ? q.status === "completed" : q.status !== "completed"));

  const locale = isVi ? "vi-VN" : "en-US";

  return (
    <Card>
      <CardHeader className="flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex flex-wrap items-center gap-2">
            <History className="size-4 text-muted" aria-hidden />
            {isVi ? "Lịch sử thử thách" : "Challenge history"}
            {history.length > 0 ? (
              <span className="rounded-full border border-success/30 bg-success/10 px-2 py-0.5 text-[10px] font-semibold text-success tabular-nums">
                {isVi ? `Đạt ${winRate}%` : `${winRate}% win`}
              </span>
            ) : null}
          </CardTitle>
          <p className="mt-1 text-[12px] text-muted">
            {isVi
              ? "Các nhiệm vụ thuộc kỳ trước đã kết thúc, kèm mốc thời gian và tiến độ thực tế."
              : "Past-period quests that have ended, with their window and actual progress."}
          </p>
        </div>

        {history.length > 0 ? (
          <div
            role="tablist"
            aria-label={isVi ? "Lọc lịch sử thử thách" : "Filter challenge history"}
            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-line bg-surface-2/70 p-0.5 text-[10.5px]"
          >
            {(
              [
                { key: "all", label: isVi ? "Tất cả" : "All", count: history.length },
                { key: "completed", label: isVi ? "Hoàn thành" : "Done", count: completedCount },
                { key: "expired", label: isVi ? "Hết hạn" : "Expired", count: expiredCount },
              ] as const
            ).map((tab) => {
              const active = filter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(tab.key)}
                  className={cn(
                    "rounded-full px-2.5 py-1 font-medium transition-colors tabular-nums",
                    active
                      ? "bg-surface text-ink shadow-xs"
                      : "text-muted hover:text-ink-soft",
                  )}
                >
                  {tab.label} ({tab.count})
                </button>
              );
            })}
          </div>
        ) : null}
      </CardHeader>
      <CardContent className="pt-4">
        {history.length === 0 ? (
          <EmptyState
            icon={History}
            title={isVi ? "Chưa có lịch sử" : "No history yet"}
            description={
              isVi
                ? "Khi một nhiệm vụ hoàn thành hoặc hết hạn, nó sẽ xuất hiện ở đây."
                : "Once a quest is completed or expires, it will appear here."
            }
            className="px-5 py-7"
          />
        ) : visible.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line bg-surface-2/30 px-4 py-6 text-center text-[12px] text-muted">
            {filter === "completed"
              ? isVi
                ? "Chưa có nhiệm vụ nào hoàn thành trong các kỳ gần đây."
                : "No completed quests in recent periods yet."
              : isVi
                ? "Không có nhiệm vụ nào hết hạn trong các kỳ gần đây."
                : "No expired quests in recent periods."}
          </p>
        ) : (
          <ul className="space-y-2">
            {visible.map((quest) => {
              const completed = quest.status === "completed";
              const periodWindow = formatQuestPeriodWindow(quest, timezone, isVi);
              const unit = rankMetricUnit(quest.metric, isVi);
              const progressText = `${quest.progress.toLocaleString(locale)}/${quest.target.toLocaleString(locale)} ${unit}`;
              const untouched = !completed && quest.progress === 0;

              return (
                <li
                  key={quest.id}
                  className={cn(
                    "flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-xl border border-line border-l-2 bg-surface-2/35 px-3.5 py-2.5",
                    completed ? "border-l-success/65" : "border-l-line",
                  )}
                >
                  <div className="min-w-0">
                    <p className="truncate text-[12.5px] font-medium">
                      {rankChallengeTitle(quest.title, quest.titleVi, isVi)}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10.5px] text-muted tabular-nums">
                      <span>{rankDomainLabel(quest.domain, isVi)}</span>
                      <span aria-hidden>·</span>
                      <span>{rankQuestPeriodLabel(quest.period, isVi)}</span>
                      {quest.completedAt ? (
                        <>
                          <span aria-hidden>·</span>
                          <span>
                            {formatDate(
                              quest.completedAt,
                              { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" },
                              timezone,
                              isVi ? "vi" : "en",
                            )}
                          </span>
                        </>
                      ) : periodWindow ? (
                        <>
                          <span aria-hidden>·</span>
                          <span>
                            {isVi ? `Kỳ ${periodWindow}` : periodWindow}
                          </span>
                        </>
                      ) : null}
                      <span aria-hidden>·</span>
                      <span className={cn(!completed && quest.progress > 0 && "text-ink-soft")}>
                        {progressText}
                      </span>
                    </p>
                  </div>
                  <span
                    className={cn(
                      "inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-medium tabular-nums",
                      completed && quest.xpGranted > 0
                        ? "border-success/40 bg-success/10 text-success"
                        : completed
                          ? "border-warning/40 bg-warning/10 text-warning"
                          : "border-line bg-surface text-muted",
                    )}
                  >
                    {completed ? (
                      <CheckCircle2 className="size-3" aria-hidden />
                    ) : (
                      <Clock3 className="size-3 opacity-70" aria-hidden />
                    )}
                    {completed
                      ? quest.xpGranted > 0
                        ? `+${quest.xpGranted} XP`
                        : isVi
                          ? "0 XP (giới hạn ngày)"
                          : "0 XP (capped)"
                      : untouched
                        ? isVi
                          ? "Hết hạn · Chưa làm"
                          : "Expired · 0%"
                        : isVi
                          ? "Hết hạn · Chưa xong"
                          : "Expired · Incomplete"}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
