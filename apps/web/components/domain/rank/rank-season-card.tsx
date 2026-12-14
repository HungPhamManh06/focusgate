import type { RankSeasonProgress } from "@focusgate/shared-contracts";
import { Globe2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Progress } from "@/components/ui/progress";
import { formatDate } from "@/lib/data/format";
import { cn } from "@/lib/utils";

/**
 * Season window card. Dates are formatted in the season's own IANA zone (the
 * window was created in that zone), not in the browser's zone, and day counts
 * come from the engine's local-calendar calculation.
 */
export function RankSeasonCard({
  season,
  seasonXp,
  isVi,
}: {
  season: RankSeasonProgress | null;
  seasonXp: number;
  isVi: boolean;
}) {
  const locale = isVi ? "vi" : "en";

  if (!season) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{isVi ? "Mùa giải" : "Season"}</CardTitle>
        </CardHeader>
        <CardContent className="pt-4">
          <EmptyState
            icon={Globe2}
            title={isVi ? "Chưa có mùa nào đang mở" : "No season is open"}
            description={
              isVi
                ? "Mùa cạnh tranh được tạo ở máy chủ khi bạn bắt đầu tích XP. Chưa có dữ liệu mùa để hiển thị."
                : "The competitive window is created by the server when you start earning XP. There is no season data to show yet."
            }
            className="px-5 py-7"
          />
        </CardContent>
      </Card>
    );
  }

  const timezone = season.timezone ?? "UTC";
  const seasonName = season.seasonNumber
    ? isVi
      ? `Mùa ${season.seasonNumber}`
      : `Season ${season.seasonNumber}`
    : season.label;

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>{isVi ? "Mùa giải" : "Season"}</CardTitle>
          <p className="mt-1 text-[12px] text-muted">{season.label}</p>
        </div>
        <Badge tone={season.isActive ? "success" : season.isComplete ? "neutral" : "warning"}>
          {season.isActive
            ? isVi
              ? "Đang diễn ra"
              : "Active"
            : season.isComplete
              ? isVi
                ? "Đã kết thúc"
                : "Completed"
              : isVi
                ? "Sắp bắt đầu"
                : "Upcoming"}
        </Badge>
      </CardHeader>
      <CardContent className="pt-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <p className="text-[13px] font-semibold">{seasonName}</p>
            {seasonXp > 0 && season.elapsedDays > 0 ? (
              <p className="mt-0.5 text-[10.5px] tabular-nums text-muted">
                {isVi
                  ? `Nhịp trung bình ~${Math.round(seasonXp / Math.max(1, season.elapsedDays))} XP/ngày`
                  : `Avg pace ~${Math.round(seasonXp / Math.max(1, season.elapsedDays))} XP/day`}
              </p>
            ) : null}
          </div>
          <p className="font-display text-[26px] leading-none tabular-nums">
            {seasonXp.toLocaleString(isVi ? "vi-VN" : "en-US")}
            <span className="ml-1 font-sans text-[10.5px] font-normal text-muted">
              {isVi ? "XP mùa" : "season XP"}
            </span>
          </p>
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-3 text-[11.5px]">
          <div className="rounded-xl border border-line bg-surface-2/40 px-3 py-2">
            <dt className="label-xs text-muted">{isVi ? "Bắt đầu" : "Starts"}</dt>
            <dd className="mt-1 font-medium tabular-nums">
              {formatDate(season.startsAt, { day: "numeric", month: "short", year: "numeric" }, timezone, locale)}
            </dd>
          </div>
          <div className="rounded-xl border border-line bg-surface-2/40 px-3 py-2">
            <dt className="label-xs text-muted">{isVi ? "Kết thúc" : "Ends"}</dt>
            <dd className="mt-1 font-medium tabular-nums">
              {formatDate(season.endsAt, { day: "numeric", month: "short", year: "numeric" }, timezone, locale)}
            </dd>
          </div>
        </dl>

        <div className="mt-4">
          <div className="flex items-center justify-between gap-2 text-[11px] text-muted">
            <span className="tabular-nums">
              {isVi
                ? `Đã qua ${season.elapsedDays}/${season.totalDays} ngày`
                : `Day ${season.elapsedDays} of ${season.totalDays}`}
            </span>
            <span className="tabular-nums">
              {isVi
                ? `còn ${season.remainingDays} ngày`
                : `${season.remainingDays} day${season.remainingDays === 1 ? "" : "s"} left`}
            </span>
          </div>
          <Progress
            value={season.percentElapsed}
            tone={season.remainingDays <= 3 ? "warning" : "accent"}
            label={isVi ? "Thời gian mùa đã qua" : "Season elapsed"}
            className={cn("mt-2 h-2")}
          />
        </div>

        <p className="mt-3 flex items-center gap-1.5 text-[10.5px] text-muted">
          <Globe2 className="size-3 shrink-0" aria-hidden />
          {isVi
            ? `Múi giờ mùa: ${timezone} · mùa tính theo ngày lịch địa phương`
            : `Season time zone: ${timezone} · days are local calendar dates`}
        </p>
      </CardContent>
    </Card>
  );
}
