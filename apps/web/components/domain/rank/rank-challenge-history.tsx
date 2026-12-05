import type { RankQuest } from "@focusgate/shared-contracts";
import { History } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDate } from "@/lib/data/format";
import { cn } from "@/lib/utils";
import {
  rankChallengeTitle,
  rankDomainLabel,
  rankQuestPeriodLabel,
} from "./rank-labels";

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
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle className="flex items-center gap-2">
            <History className="size-4 text-muted" aria-hidden />
            {isVi ? "Lịch sử thử thách" : "Challenge history"}
          </CardTitle>
          <p className="mt-1 text-[12px] text-muted">
            {isVi
              ? "Các nhiệm vụ đã kết thúc, kèm XP thực tế máy chủ đã cấp."
              : "Finished quests, with the XP the server actually granted."}
          </p>
        </div>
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
        ) : (
          <ul className="space-y-2">
            {history.map((quest) => {
              const completed = quest.status === "completed";
              return (
                <li
                  key={quest.id}
                  className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border border-line bg-surface-2/35 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[12.5px] font-medium">
                      {rankChallengeTitle(quest.title, quest.titleVi, isVi)}
                    </p>
                    <p className="mt-0.5 text-[10.5px] text-muted">
                      {rankDomainLabel(quest.domain, isVi)} ·{" "}
                      {rankQuestPeriodLabel(quest.period, isVi)}
                      {quest.completedAt
                        ? ` · ${formatDate(
                            quest.completedAt,
                            { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" },
                            timezone,
                            isVi ? "vi" : "en",
                          )}`
                        : ""}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium tabular-nums",
                      completed && quest.xpGranted > 0
                        ? "border-success/40 bg-success/10 text-success"
                        : "border-line bg-surface text-muted",
                    )}
                  >
                    {completed
                      ? quest.xpGranted > 0
                        ? `+${quest.xpGranted} XP`
                        : isVi
                          ? "0 XP (giới hạn ngày)"
                          : "0 XP (capped)"
                      : isVi
                        ? "Hết hạn"
                        : "Expired"}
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
