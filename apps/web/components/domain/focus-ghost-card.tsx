import Link from "next/link";
import { Ghost, Target, Zap } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { computeGhostProgress } from "@/lib/domain/focus-ghost";
import type { FocusGhostSnapshot } from "@/lib/data/focus-ghost";

export function FocusGhostCard({
  snapshot,
  locale = "en",
}: {
  snapshot: FocusGhostSnapshot;
  locale?: "en" | "vi";
}) {
  const isVi = locale === "vi";
  const progress = computeGhostProgress(
    {
      ghostMinutes: snapshot.ghostMinutes,
      goldGhostMinutes: snapshot.goldGhostMinutes,
      personalBestMinutes: snapshot.personalBestMinutes,
      todayCompletedMinutes: snapshot.todayCompletedMinutes,
    },
    snapshot.todayCompletedMinutes,
  );

  const beatenGhost = progress.beatenGhost;
  const beatenGold = progress.beatenGold;
  const isNewPb = progress.isNewPersonalBest;

  const toneClass = beatenGold
    ? "border-amber-400/40 bg-gradient-to-br from-amber-50/60 via-surface to-surface"
    : beatenGhost
      ? "border-success/40 bg-gradient-to-br from-success-soft/50 via-surface to-surface"
      : "border-line/90 bg-surface";

  return (
    <Card className={cn("spotlight-card relative overflow-hidden border shadow-card", toneClass)}>
      <CardContent className="relative p-5">
        <div className="flex items-center justify-between gap-2">
          <p className="label-xs text-muted">
            {isVi ? "Bóng ma hôm nay" : "Today's Ghost"}
          </p>
          <span className="flex size-8 items-center justify-center rounded-xl bg-accent-soft text-accent">
            <Ghost className="size-4" strokeWidth={1.8} />
          </span>
        </div>

        {snapshot.isDefault ? (
          <p className="mt-2 text-[12.5px] text-ink-soft">
            {isVi
              ? "Đặt bóng ma 25′ cho chính mình hôm nay nhé."
              : "Set a 25′ ghost for yourself today."}
          </p>
        ) : null}

        <div className="mt-3">
          <div className="flex items-baseline gap-2">
            <p className="font-display text-[30px] leading-none tracking-tight tabular-nums text-ink">
              {Math.round(progress.currentMinutes)}′
            </p>
            <p className="text-[12.5px] text-ink-soft">
              {isVi ? "hôm nay" : "today"}
            </p>
          </div>
          <p className="mt-1 text-[12px] text-muted">
            {isVi
              ? `Bóng ma ${snapshot.ghostMinutes}′ · Bóng ma vàng ${snapshot.goldGhostMinutes}′`
              : `Ghost ${snapshot.ghostMinutes}′ · Gold ${snapshot.goldGhostMinutes}′`}
          </p>
        </div>

        {/* Progress bar with ghost/gold markers */}
        <div className="mt-3">
          <div className="relative h-2 w-full overflow-hidden rounded-full bg-surface-2">
            <div
              className={cn(
                "h-full rounded-full transition-all duration-500",
                beatenGold
                  ? "bg-amber-400"
                  : beatenGhost
                    ? "bg-success"
                    : "bg-accent",
              )}
              style={{ width: `${Math.round(progress.ghostProgress * 100)}%` }}
            />
            {/* ghost marker */}
            <span
              className="pointer-events-none absolute top-1/2 size-2.5 -translate-y-1/2 rounded-full border-2 border-surface bg-muted/70"
              style={{ left: `calc(${Math.min(100, (snapshot.ghostMinutes / Math.max(1, snapshot.goldGhostMinutes)) * 100)}% - 5px)` }}
              aria-hidden
            />
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px] tabular-nums text-muted">
            <span>
              {beatenGold
                ? isVi
                  ? "Đã hạ Bóng ma vàng!"
                  : "Gold Ghost beaten!"
                : beatenGhost
                  ? isVi
                    ? `Còn ${Math.round(progress.remainingToGold)}′ tới Bóng ma vàng`
                    : `${Math.round(progress.remainingToGold)}′ to Gold Ghost`
                  : isVi
                    ? `Còn ${Math.round(progress.remainingToGhost)}′ để vượt Bóng ma`
                    : `${Math.round(progress.remainingToGhost)}′ to beat Ghost`}
            </span>
            {isNewPb ? (
              <span className="inline-flex items-center gap-1 font-semibold text-amber-500">
                <Zap className="size-3" /> PB
              </span>
            ) : null}
          </div>
        </div>

        {snapshot.personalBestMinutes > 0 ? (
          <p className="mt-2 text-[11px] text-muted">
            {isVi ? "Kỷ lục cá nhân" : "Personal best"}:{" "}
            <span className="font-semibold text-ink">{Math.round(snapshot.personalBestMinutes)}′</span>
          </p>
        ) : null}

        {!beatenGhost ? (
          <div className="mt-3">
            <Link
              href="/focus"
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-accent hover:underline"
            >
              <Target className="size-3.5" /> {isVi ? "Bắt đầu đuổi kịp" : "Start chasing"}{" "}
              <span className="sr-only">focus</span>
            </Link>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}