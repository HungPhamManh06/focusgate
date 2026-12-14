import type { RankOverview } from "@focusgate/shared-contracts";
import { Infinity as InfinityIcon, RotateCcw } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate } from "@/lib/data/format";

/**
 * Season XP vs lifetime XP, kept visually separate because they answer
 * different questions: the ladder resets with the season, the lifetime total
 * never does. Only season XP feeds the rank.
 */
export function RankXpSplitCard({
  seasonXp,
  lifetimeXp,
  updatedAt,
  timezone,
  isVi,
}: {
  seasonXp: number;
  lifetimeXp: number;
  updatedAt: RankOverview["updatedAt"];
  timezone: string;
  isVi: boolean;
}) {
  const locale = isVi ? "vi" : "en";

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>{isVi ? "XP mùa và XP trọn đời" : "Season vs lifetime XP"}</CardTitle>
          <p className="mt-1 text-[12px] text-muted">
            {isVi
              ? "Rank chỉ tính XP mùa. XP trọn đời không bao giờ reset."
              : "Rank uses season XP only. Lifetime XP never resets."}
          </p>
        </div>
      </CardHeader>
      <CardContent className="pt-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-accent/25 bg-accent-soft/50 px-3.5 py-3">
            <p className="label-xs flex items-center gap-1 text-accent">
              <RotateCcw className="size-3" aria-hidden />
              {isVi ? "XP mùa" : "Season XP"}
            </p>
            <p className="mt-2 font-display text-[30px] leading-none tabular-nums">
              {seasonXp.toLocaleString(isVi ? "vi-VN" : "en-US")}
            </p>
            <p className="mt-1.5 text-[10.5px] text-muted">
              {isVi ? "Dùng để tính hạng" : "Drives your rank"}
            </p>
          </div>
          <div className="rounded-xl border border-line bg-surface-2/50 px-3.5 py-3">
            <p className="label-xs flex items-center gap-1 text-muted">
              <InfinityIcon className="size-3" aria-hidden />
              {isVi ? "XP trọn đời" : "Lifetime XP"}
            </p>
            <p className="mt-2 font-display text-[30px] leading-none tabular-nums">
              {lifetimeXp.toLocaleString(isVi ? "vi-VN" : "en-US")}
            </p>
            <p className="mt-1.5 text-[10.5px] text-muted">
              {isVi ? "Tích lũy qua mọi mùa" : "Across every season"}
            </p>
          </div>
        </div>

        {lifetimeXp > 0 ? (
          <div className="mt-3">
            <div className="mb-1 flex items-center justify-between text-[10.5px] tabular-nums text-muted">
              <span>{isVi ? "Tỷ trọng mùa này / trọn đời" : "Season share of lifetime"}</span>
              <span className="font-semibold text-accent">
                {Math.min(100, Math.round((seasonXp / lifetimeXp) * 100))}%
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
              <div
                className="h-full rounded-full bg-accent transition-all duration-500"
                style={{ width: `${Math.min(100, Math.round((seasonXp / lifetimeXp) * 100))}%` }}
              />
            </div>
          </div>
        ) : null}

        <p className="mt-3 text-[10.5px] leading-relaxed text-muted">
          {isVi
            ? "Khi mùa mới bắt đầu, XP mùa về 0 nhưng XP trọn đời giữ nguyên."
            : "When a new season starts, season XP returns to zero while the lifetime total stays."}
        </p>
        <p className="mt-2 text-[10.5px] text-muted">
          {lifetimeXp > 0
            ? isVi
              ? "XP gần nhất: "
              : "Last XP: "
            : isVi
              ? "Mùa bắt đầu: "
              : "Season started: "}
          {formatDate(
            updatedAt,
            { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" },
            timezone,
            locale,
          )}
        </p>
      </CardContent>
    </Card>
  );
}
