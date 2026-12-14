import type { RankBoss } from "@focusgate/shared-contracts";
import { Flame, ShieldCheck, Swords, Timer } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Progress, ProgressRing } from "@/components/ui/progress";
import { formatDate } from "@/lib/data/format";
import { cn } from "@/lib/utils";
import { challengePercent, describeQuestReward, formatChallengeRemaining } from "./rank-challenge-format";
import { RankBossTargetEditor } from "./rank-boss-target-editor";
import { rankChallengeTitle, rankDomainLabel } from "./rank-labels";

/**
 * The personal season boss. One per user per season, in one domain, damaged only
 * by verified credited focus minutes. "Remaining HP" is the server's target
 * minus verified progress — the component never computes damage itself.
 */
export function RankBossCard({
  boss,
  isVi,
  timezone,
}: {
  boss: RankBoss;
  isVi: boolean;
  timezone: string;
}) {
  const defeated = boss.status === "defeated";
  const expired = boss.status === "expired";
  const percent = challengePercent(boss.progress, boss.target);
  const remaining = Math.max(0, boss.target - boss.progress);
  const reward = describeQuestReward(boss, isVi);

  return (
    <section
      className={cn(
        "surface-card relative overflow-hidden p-5 sm:p-6",
        defeated ? "border-success/35" : expired ? "opacity-85" : "",
      )}
      aria-labelledby="rank-boss-title"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: defeated
            ? "radial-gradient(105% 130% at 85% 0%, rgba(16,185,129,0.20), transparent 60%)"
            : "radial-gradient(105% 130% at 85% 0%, rgba(220,38,38,0.18), transparent 60%)",
        }}
      />

      <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          <ProgressRing
            value={percent}
            size={104}
            stroke={6}
            label={isVi ? "Máu còn lại của trùm" : "Boss remaining health"}
          >
            <div className="relative size-[84px] overflow-hidden rounded-full border border-danger/30 bg-surface-2">
              <Image
                src="/rank/boss.jpg"
                alt={rankChallengeTitle(boss.title, boss.titleVi, isVi)}
                fill
                sizes="84px"
                unoptimized
                draggable={false}
                className={cn(
                  "object-cover object-[68%_38%] select-none transition-all",
                  defeated && "opacity-45 grayscale",
                  expired && "opacity-55 grayscale",
                )}
              />
              {defeated ? (
                <div className="absolute inset-0 flex items-center justify-center bg-success/25">
                  <ShieldCheck className="size-7 text-success drop-shadow" aria-hidden />
                </div>
              ) : null}
              <span className="absolute right-0 bottom-0 left-0 bg-black/65 py-0.5 text-center text-[10px] font-semibold text-white tabular-nums backdrop-blur-[1px]">
                {percent}%
              </span>
            </div>
          </ProgressRing>

          <div className="min-w-0">
            <p className="label-xs flex items-center gap-1.5 text-muted">
              <Swords className="size-3" aria-hidden />
              {isVi ? "Trùm mùa này" : "Season boss"}
            </p>
            <h2
              id="rank-boss-title"
              className="mt-1 font-display text-[26px] leading-tight tracking-[-0.01em] sm:text-[30px]"
            >
              {rankChallengeTitle(boss.title, boss.titleVi, isVi)}
            </h2>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-muted">
              <span className="inline-flex items-center gap-1 rounded-full border border-danger/30 bg-danger/10 px-2 py-0.5 text-[10px] font-medium text-danger">
                <Flame className="size-3" aria-hidden />
                {isVi
                  ? `Khắc hệ: ${rankDomainLabel(boss.domain, true)} ×1.5`
                  : `Weakness: ${rankDomainLabel(boss.domain, false)} ×1.5`}
              </span>
              {!defeated && !expired && remaining > 0 ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[10px] font-medium tabular-nums text-ink-soft">
                  <Timer className="size-3 text-accent" aria-hidden />
                  {isVi
                    ? `≈ ${Math.max(1, Math.ceil(remaining / 25))} phiên 25p`
                    : `≈ ${Math.max(1, Math.ceil(remaining / 25))} × 25m sprints`}
                </span>
              ) : null}
              <span>
                {defeated
                  ? isVi
                    ? "Đã bị hạ gục"
                    : "Defeated"
                  : expired
                    ? isVi
                      ? "Hết hạn theo mùa"
                      : "Expired with the season"
                    : isVi
                      ? "Đang hoạt động"
                      : "Active"}
              </span>
            </div>
            {boss.description ? (
              <p className="mt-2 max-w-md text-[11.5px] leading-relaxed text-ink-soft">
                {rankChallengeTitle(boss.description, boss.descriptionVi, isVi)}
              </p>
            ) : null}
          </div>
        </div>

        <div className="w-full shrink-0 sm:max-w-[260px]">
          <div className="flex items-end justify-between gap-2">
            <div>
              <p className="label-xs text-muted">
                {isVi ? "Máu còn lại" : "Remaining HP"}
              </p>
              <p className="mt-1 font-display text-[32px] leading-none tabular-nums">
                {remaining.toLocaleString(isVi ? "vi-VN" : "en-US")}
                <span className="ml-1 text-[12px] font-normal text-muted">
                  {isVi ? "phút" : "min"}
                </span>
              </p>
            </div>
            <span
              className={cn(
                "shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium tabular-nums",
                reward.tone === "reward"
                  ? "border-success/40 bg-success/10 text-success"
                  : reward.tone === "capped"
                    ? "border-warning/40 bg-warning/10 text-warning"
                    : "border-line bg-surface-2 text-ink-soft",
              )}
            >
              {reward.label}
            </span>
          </div>

          <div className="mt-2.5">
            <Progress
              value={percent}
              tone={defeated ? "success" : "accent"}
              label={isVi ? "Sát thương đã gây lên trùm" : "Boss damage dealt"}
              className="h-2"
            />
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[10.5px] tabular-nums text-muted">
              {boss.progress.toLocaleString(isVi ? "vi-VN" : "en-US")} /{" "}
              {boss.target.toLocaleString(isVi ? "vi-VN" : "en-US")}{" "}
              {isVi ? "phút tập trung hợp lệ" : "verified focus minutes"}
            </p>
            {!defeated && !expired ? (
              <RankBossTargetEditor
                currentTarget={boss.target}
                currentProgress={boss.progress}
                isVi={isVi}
              />
            ) : null}
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[10px] text-muted">
              {defeated && boss.defeatedAt
                ? `${isVi ? "Hạ gục lúc" : "Defeated"} ${formatDate(
                    boss.defeatedAt,
                    { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" },
                    timezone,
                    isVi ? "vi" : "en",
                  )}`
                : expired
                  ? isVi
                    ? "Mùa đã kết thúc"
                    : "Season ended"
                  : `${isVi ? "Còn" : "Ends in"} ${formatChallengeRemaining(boss.endsAt, isVi)}`}
            </p>
            {!defeated && !expired ? (
              <Link href="/focus" className={buttonVariants({ variant: "subtle", size: "sm" })}>
                <Timer className="size-3" aria-hidden />
                {isVi ? "Đánh Boss ngay" : "Attack Boss"}
              </Link>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
