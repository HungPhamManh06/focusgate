"use client";

import type { RankEquippedFrame, RankTier } from "@focusgate/shared-contracts";
import { Award, Check, Flame, Lock, ShieldCheck, Sparkles, Swords, Timer } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { equipRankFrameAction } from "@/app/(app)/rank/actions";
import { formatDate } from "@/lib/data/format";
import type { RankSeasonRecap } from "@/lib/data/rank-recap-local";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { AvatarWithRankFrame } from "./avatar-with-rank-frame";
import { rankDomainLabel, rankTierLabel, rankTierWithDivisionLabel } from "./rank-labels";
import { RankMedal, rankTierVisual } from "./rank-visuals";

export function RankSeasonRecapSection({
  seasons,
  initialEquippedFrame,
  displayName,
  avatarUrl,
  isVi,
}: {
  seasons: RankSeasonRecap[];
  initialEquippedFrame: RankEquippedFrame | null;
  displayName: string;
  avatarUrl: string | null;
  isVi: boolean;
}) {
  const router = useRouter();
  const [equippedFrame, setEquippedFrame] = useState<RankEquippedFrame | null>(
    initialEquippedFrame,
  );
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  if (seasons.length === 0) return null;

  const locale = isVi ? "vi-VN" : "en-US";
  const completedSeasons = seasons.filter((s) => s.status === "completed");
  const activeSeason = seasons.find((s) => s.status === "active") ?? null;

  function handleEquip(seasonId: string | null) {
    setError(null);
    startTransition(async () => {
      const res = await equipRankFrameAction(seasonId);
      if (!res.ok) {
        setError(
          res.error ??
            (isVi ? "Không thể cập nhật khung Rank." : "Could not update Rank frame."),
        );
        return;
      }
      setEquippedFrame(
        res.frame
          ? { tier: res.frame.tier as RankTier, seasonNumber: res.frame.seasonNumber }
          : null,
      );
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader className="flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Award className="size-4 text-accent" aria-hidden />
            {isVi ? "Tổng kết mùa giải & Khung Rank" : "Season Recap & Rank Frames"}
          </CardTitle>
          <p className="mt-1 text-[12px] text-muted">
            {isVi
              ? "Hoàn thành mỗi mùa giải để mở khoá Khung Rank vĩnh viễn bao quanh ảnh đại diện của bạn ở Sidebar."
              : "Finish each season to unlock its permanent Rank Frame around your Sidebar avatar."}
          </p>
        </div>
        {completedSeasons.length > 0 && !equippedFrame ? (
          <span className="rounded-full border border-line bg-surface-2 px-2.5 py-0.5 text-[11px] font-medium text-muted tabular-nums">
            {isVi
              ? `${completedSeasons.length} khung đã mở`
              : `${completedSeasons.length} frame${completedSeasons.length === 1 ? "" : "s"} unlocked`}
          </span>
        ) : null}
        {equippedFrame ? (
          <div className="flex items-center gap-2">
            <span className="rounded-full border border-accent/40 bg-accent/10 px-2.5 py-0.5 text-[11px] font-medium text-accent">
              {isVi
                ? `Đang đeo: Khung ${rankTierLabel(equippedFrame.tier, true)} (Mùa ${equippedFrame.seasonNumber})`
                : `Equipped: ${rankTierLabel(equippedFrame.tier, false)} (S${equippedFrame.seasonNumber})`}
            </span>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={isPending}
              onClick={() => handleEquip(null)}
            >
              {isVi ? "Gỡ khung" : "Unequip"}
            </Button>
          </div>
        ) : null}
      </CardHeader>

      <CardContent className="space-y-4 pt-4">
        {error ? (
          <p className="rounded-xl border border-danger/30 bg-danger-soft/40 px-3.5 py-2 text-[12px] text-danger">
            {error}
          </p>
        ) : null}

        {/* Completed Seasons (Equippable Rank Frames) */}
        {completedSeasons.length > 0 ? (
          <div className="grid gap-3 md:grid-cols-2">
            {completedSeasons.map((season) => {
              const visual = rankTierVisual(season.tier);
              const isEquipped =
                equippedFrame?.tier === season.tier &&
                equippedFrame?.seasonNumber === season.seasonNumber;
              const rankText = rankTierWithDivisionLabel(season.tier, season.division, isVi);

              return (
                <div
                  key={season.seasonId}
                  className={cn(
                    "rounded-2xl border p-4 transition-colors",
                    isEquipped
                      ? cn(visual.border, visual.soft)
                      : "border-line bg-surface-2/40",
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <AvatarWithRankFrame
                        displayName={displayName}
                        avatarUrl={avatarUrl}
                        frameTier={season.tier}
                        seasonNumber={season.seasonNumber}
                        size="md"
                        showSeasonTag
                      />
                      <div>
                        <p className="text-[11px] font-medium text-muted">
                          {isVi ? `Tổng kết Mùa ${season.seasonNumber}` : `Season ${season.seasonNumber} Recap`}
                        </p>
                        <p className={cn("font-display text-[20px] leading-tight", visual.text)}>
                          {rankText}
                        </p>
                        <p className="mt-0.5 text-[10.5px] text-muted tabular-nums">
                          {season.seasonXp.toLocaleString(locale)} XP ·{" "}
                          {formatDate(
                            season.completedAt ?? season.endsAt,
                            { day: "numeric", month: "short", year: "numeric" },
                            season.timezone,
                            isVi ? "vi" : "en",
                          )}
                        </p>
                      </div>
                    </div>
                    <RankMedal tier={season.tier} size={40} state="reached" />
                  </div>

                  <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl border border-line/60 bg-surface/65 p-2.5 text-center text-[11px]">
                    <div>
                      <p className="font-semibold text-ink tabular-nums">
                        {season.tasksCompleted.toLocaleString(locale)}
                      </p>
                      <p className="text-[10px] text-muted">{isVi ? "Nhiệm vụ" : "Tasks"}</p>
                    </div>
                    <div>
                      <p className="font-semibold text-ink tabular-nums">
                        {season.focusMinutes.toLocaleString(locale)}p
                      </p>
                      <p className="text-[10px] text-muted">{isVi ? "Tập trung" : "Focus"}</p>
                    </div>
                    <div>
                      <p className="truncate font-semibold text-ink">
                        {season.topDomain ? rankDomainLabel(season.topDomain, isVi) : "—"}
                      </p>
                      <p className="text-[10px] text-muted">{isVi ? "Mạnh nhất" : "Top domain"}</p>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-[11px] text-muted">
                      {season.bossDefeated ? (
                        <>
                          <ShieldCheck className="size-3.5 text-success" aria-hidden />
                          <span className="text-success">
                            {isVi ? "Đã hạ Trùm mùa" : "Season Boss defeated"}
                          </span>
                        </>
                      ) : (
                        <>
                          <Swords className="size-3.5" aria-hidden />
                          <span>{isVi ? "Trùm mùa chưa hạ" : "Boss undefeated"}</span>
                        </>
                      )}
                    </span>

                    <Button
                      type="button"
                      size="sm"
                      variant={isEquipped ? "outline" : "primary"}
                      disabled={isPending}
                      className="active:scale-95"
                      onClick={() => handleEquip(isEquipped ? null : season.seasonId)}
                    >
                      {isEquipped ? (
                        <>
                          <Check className="size-3.5" />
                          {isVi ? "Đang trang bị" : "Equipped"}
                        </>
                      ) : (
                        <>
                          <Sparkles className="size-3.5" />
                          {isVi
                            ? `Trang bị khung ${rankTierLabel(season.tier, true)}`
                            : `Equip ${rankTierLabel(season.tier, false)} frame`}
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}

        {/* Active Season Live Preview Card */}
        {activeSeason ? (
          <div className="rounded-2xl border border-dashed border-line bg-surface-2/35 p-4">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3.5">
                <AvatarWithRankFrame
                  displayName={displayName}
                  avatarUrl={avatarUrl}
                  frameTier={activeSeason.tier}
                  seasonNumber={activeSeason.seasonNumber}
                  size="lg"
                  showSeasonTag
                />
                <div>
                  <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2 py-0.5 text-[10px] font-medium text-muted">
                    <Lock className="size-2.5" aria-hidden />
                    {isVi
                      ? `Xem trước Tổng kết Mùa ${activeSeason.seasonNumber}`
                      : `Season ${activeSeason.seasonNumber} Live Recap Preview`}
                  </span>
                  <p
                    className={cn(
                      "mt-1 font-display text-[22px] leading-tight",
                      rankTierVisual(activeSeason.tier).text,
                    )}
                  >
                    {isVi ? "Khung dự kiến: " : "Projected frame: "}
                    {rankTierWithDivisionLabel(activeSeason.tier, activeSeason.division, isVi)}
                  </p>
                  <p className="mt-0.5 text-[11.5px] text-muted">
                    {isVi
                      ? `Khi Mùa ${activeSeason.seasonNumber} khép lại, bạn sẽ mở khoá khung hạng tương ứng với bậc cuối mùa.`
                      : `When Season ${activeSeason.seasonNumber} concludes, you will unlock the avatar frame for your final tier.`}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 text-[11px] tabular-nums">
                <span className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface px-2.5 py-1.5 text-ink-soft">
                  <Flame className="size-3.5 text-accent" aria-hidden />
                  {activeSeason.seasonXp.toLocaleString(locale)} XP
                </span>
                <span className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface px-2.5 py-1.5 text-ink-soft">
                  <Timer className="size-3.5 text-accent" aria-hidden />
                  {activeSeason.focusMinutes.toLocaleString(locale)} {isVi ? "phút" : "min"}
                </span>
                <span className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface px-2.5 py-1.5 text-ink-soft">
                  <Check className="size-3.5 text-success" aria-hidden />
                  {activeSeason.tasksCompleted.toLocaleString(locale)} {isVi ? "việc" : "tasks"}
                </span>
              </div>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
