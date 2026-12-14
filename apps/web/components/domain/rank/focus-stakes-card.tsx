import type { RankChallengeOverview } from "@focusgate/shared-contracts";
import { ArrowUpRight, Flame, Swords, Target } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { Progress } from "@/components/ui/progress";
import { challengePercent } from "./rank-challenge-format";
import { rankChallengeTitle, rankDomainLabel, rankMetricUnit } from "./rank-labels";

/**
 * Live Focus Stakes banner on `/focus`.
 * Shows what the user's upcoming verified focus session will damage/advance:
 * Season Boss HP (with 1.5x weakness hint), active focus quests, and daily XP cap.
 */
export function FocusStakesCard({
  challenges,
  isVi,
}: {
  challenges: RankChallengeOverview;
  isVi: boolean;
}) {
  const boss = challenges.boss?.status === "active" ? challenges.boss : null;
  const focusQuests = [...challenges.daily, ...challenges.weekly]
    .filter(
      (q) =>
        q.status === "active" &&
        (q.metric === "focus_minutes" || q.metric === "sessions"),
    )
    .sort((a, b) => challengePercent(b.progress, b.target) - challengePercent(a.progress, a.target))
    .slice(0, 2);

  const isUnlimitedCap = challenges.dailyCap <= 0;
  const remainingCap = isUnlimitedCap ? 0 : Math.max(0, challenges.dailyCap - challenges.dailyXp);
  const bossRemaining = boss ? Math.max(0, boss.target - boss.progress) : 0;
  const bossPercent = boss ? challengePercent(boss.progress, boss.target) : 0;

  if (!boss && focusQuests.length === 0) return null;

  return (
    <section
      aria-label={isVi ? "Phần thưởng & sát thương phiên tập trung" : "Focus session stakes"}
      className="mb-5 rounded-2xl border border-line bg-surface/90 p-4 backdrop-blur-md"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="label-xs flex items-center gap-1.5 text-muted">
          <Swords className="size-3.5 text-danger" aria-hidden />
          {isVi ? "Tác động của phiên tập trung này" : "What this focus session advances"}
        </p>
        <div className="flex items-center gap-2 text-[10.5px]">
          <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2 py-0.5 font-medium text-ink-soft tabular-nums">
            <Flame className="size-3 text-accent" aria-hidden />
            {isUnlimitedCap
              ? isVi
                ? `Hôm nay +${challenges.dailyXp} XP`
                : `Today +${challenges.dailyXp} XP`
              : remainingCap > 0
                ? isVi
                  ? `Còn +${remainingCap} XP hôm nay`
                  : `+${remainingCap} XP earnable today`
                : isVi
                  ? "Đã đủ trần XP ngày"
                  : "Daily XP cap met"}
          </span>
          <Link
            href="/rank"
            className="inline-flex items-center gap-0.5 font-medium text-accent hover:underline"
          >
            {isVi ? "Xếp hạng" : "Rank"}
            <ArrowUpRight className="size-3" aria-hidden />
          </Link>
        </div>
      </div>

      <div className="mt-3 grid gap-3 md:grid-cols-2">
        {boss ? (
          <div className="flex items-center gap-3 rounded-xl border border-danger/25 bg-danger/[0.04] px-3 py-2.5">
            <div className="relative size-11 shrink-0 overflow-hidden rounded-full border border-danger/35 bg-surface">
              <Image
                src="/rank/boss.jpg"
                alt={rankChallengeTitle(boss.title, boss.titleVi, isVi)}
                fill
                sizes="44px"
                unoptimized
                draggable={false}
                className="object-cover object-[68%_38%] select-none"
              />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-[12px] font-semibold text-ink">
                  {rankChallengeTitle(boss.title, boss.titleVi, isVi)}
                </p>
                <span className="shrink-0 text-[10.5px] font-medium text-danger tabular-nums">
                  {isVi
                    ? `Còn ${bossRemaining}p (~${Math.max(1, Math.ceil(bossRemaining / 25))} phiên)`
                    : `${bossRemaining}m HP (~${Math.max(1, Math.ceil(bossRemaining / 25))} sprints)`}
                </span>
              </div>
              <Progress
                value={bossPercent}
                tone="accent"
                label={isVi ? "Tiến độ hạ Trùm mùa" : "Boss damage progress"}
                className="mt-1.5 h-1.5"
              />
              <p className="mt-1 text-[10.5px] text-muted">
                {isVi
                  ? `Mọi phiên hợp lệ gây 1× · Chọn việc ${rankDomainLabel(boss.domain, true)} gây ×1.5 sát thương.`
                  : `Any valid session deals 1× · ${rankDomainLabel(boss.domain, false)} tasks deal 1.5×.`}
              </p>
            </div>
          </div>
        ) : null}

        {focusQuests.length > 0 ? (
          <div className="space-y-2 rounded-xl border border-line/80 bg-surface-2/40 px-3 py-2.5">
            {focusQuests.map((quest) => {
              const pct = challengePercent(quest.progress, quest.target);
              const unit = rankMetricUnit(quest.metric, isVi);
              return (
                <div key={quest.id} className="min-w-0">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="flex min-w-0 items-center gap-1.5 truncate font-medium text-ink">
                      <Target className="size-3 shrink-0 text-accent" aria-hidden />
                      <span className="truncate">
                        {rankChallengeTitle(quest.title, quest.titleVi, isVi)}
                      </span>
                    </span>
                    <span className="shrink-0 text-[10px] tabular-nums text-muted">
                      {quest.progress}/{quest.target} {unit} · +{quest.xpReward} XP
                    </span>
                  </div>
                  <Progress
                    value={pct}
                    tone="accent"
                    label={rankChallengeTitle(quest.title, quest.titleVi, isVi)}
                    className="mt-1 h-1"
                  />
                </div>
              );
            })}
          </div>
        ) : null}
      </div>
    </section>
  );
}
