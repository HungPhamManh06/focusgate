import type { RankAchievementEntry } from "@focusgate/shared-contracts";
import { Check, Lock, Sparkles } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import {
  achievementDescription,
  achievementTitle,
  describeAchievementReward,
} from "./rank-achievement-format";
import { rankAchievementCategoryLabel, rankUnlockRarityLabel } from "./rank-labels";
import { RankAchievementDetail } from "./rank-achievement-detail";

const RARITY_STYLE: Record<
  NonNullable<RankAchievementEntry["unlock"]>["rarity"],
  { hex: string; pill: string }
> = {
  common: {
    hex: "#64748B",
    pill: "border-slate-500/25 bg-slate-500/10 text-slate-600 dark:text-slate-300",
  },
  rare: {
    hex: "#0EA5E9",
    pill: "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  },
  epic: {
    hex: "#A855F7",
    pill: "border-purple-500/30 bg-purple-500/10 text-purple-700 dark:text-purple-300",
  },
  legendary: {
    hex: "#F59E0B",
    pill: "border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-300",
  },
};

/**
 * One achievement tile.
 *
 * Locked achievements never show a progress bar: the server does not store
 * progress for something that has not been earned, and inventing a percentage
 * would be a lie. Unlocked achievements show the verified progress at unlock
 * time and the XP that was actually paid.
 */
export function RankAchievementCard({
  entry,
  isVi,
}: {
  entry: RankAchievementEntry;
  isVi: boolean;
}) {
  const { definition, progress, unlock } = entry;
  const unlocked = progress.status === "unlocked";
  const reward = describeAchievementReward(entry, isVi);
  const rarity = unlock ? RARITY_STYLE[unlock.rarity] : null;
  const glowHex = unlock?.color || rarity?.hex || "#10B981";
  // Unlocked season achievements keep a visible record; unlocked lifetime ones
  // are permanent. The bar is always the unlock-time snapshot.
  const percent = unlocked && progress.progress !== null
    ? Math.min(100, Math.max(0, Math.floor((progress.progress / definition.target) * 100)))
    : 0;

  return (
    <article
      className={cn(
        "relative flex h-full flex-col overflow-hidden rounded-[16px] border bg-surface/90 p-4 backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:shadow-sm active:scale-[0.99]",
        unlocked
          ? "border-success/35 bg-success-soft/15"
          : "border-line hover:border-accent/30",
      )}
      style={
        unlocked
          ? {
              backgroundImage: `radial-gradient(90% 110% at 100% 0%, color-mix(in srgb, ${glowHex} 14%, transparent), transparent 65%)`,
              borderColor: `color-mix(in srgb, ${glowHex} 34%, transparent)`,
            }
          : undefined
      }
    >
      <div className="flex items-start gap-3">
        <span
          className={cn(
            "flex size-10 shrink-0 items-center justify-center rounded-xl border text-[17px]",
            unlocked ? "border-success/35 bg-surface shadow-xs" : "border-line bg-surface-2/60",
          )}
          style={
            unlocked && unlock
              ? {
                  color: unlock.color,
                  borderColor: `color-mix(in srgb, ${glowHex} 38%, transparent)`,
                }
              : undefined
          }
          aria-hidden
        >
          {unlock ? unlock.icon : unlocked ? <Sparkles className="size-4" /> : <Lock className="size-4 text-muted" />}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h3
              className={cn(
                "text-[13.5px] font-semibold leading-tight",
                unlocked ? "text-ink" : "text-ink-soft",
              )}
            >
              {achievementTitle(definition, isVi)}
            </h3>
            {unlocked ? (
              <span className="flex shrink-0 items-center gap-1 rounded-full border border-success/40 bg-success/10 px-2 py-0.5 text-[11px] font-medium text-success">
                <Check className="size-3" aria-hidden />
                {isVi ? "Đã mở" : "Unlocked"}
              </span>
            ) : (
              <span className="shrink-0 rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-muted">
                {isVi ? "Chưa mở" : "Locked"}
              </span>
            )}
          </div>

          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="font-medium uppercase tracking-wide text-muted">
              {rankAchievementCategoryLabel(definition.category, isVi)}
            </span>
            {unlock && rarity ? (
              <span className={cn("rounded-full border px-1.5 py-px font-medium", rarity.pill)}>
                {rankUnlockRarityLabel(unlock.rarity, isVi)}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      <p className="mt-2.5 text-[11.5px] leading-relaxed text-muted">
        {achievementDescription(definition, isVi)}
      </p>

      {unlocked ? (
        <div className="mt-3">
          <div className="flex items-baseline justify-between gap-2 text-[11px] tabular-nums text-muted">
            <span>
              {progress.progress?.toLocaleString(isVi ? "vi-VN" : "en-US") ?? "—"} /{" "}
              {definition.target.toLocaleString(isVi ? "vi-VN" : "en-US")}
            </span>
            <span>{percent}%</span>
          </div>
          <Progress
            value={percent}
            tone="success"
            label={isVi ? `Tiến độ ${achievementTitle(definition, true)}` : `${definition.title} progress`}
            className="mt-1.5 h-1.5"
          />
        </div>
      ) : null}

      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-2 gap-y-1 pt-3">
        <span
          className={cn(
            "rounded-full border px-2 py-0.5 text-[11px] font-medium tabular-nums",
            reward.tone === "earned"
              ? "border-success/40 bg-success/10 text-success"
              : reward.tone === "capped"
                ? "border-warning/40 bg-warning/10 text-warning"
                : "border-line bg-surface-2 text-ink-soft",
          )}
        >
          {reward.label}
        </span>
        {unlock ? (
          <span className="truncate text-[11px] text-muted">
            {unlock.type === "badge"
              ? isVi
                ? "Huy hiệu"
                : "Badge"
              : isVi
                ? "Danh hiệu"
                : "Title"}
            {": "}
            {isVi && unlock.titleVi ? unlock.titleVi : unlock.title}
          </span>
        ) : null}
      </div>

      <RankAchievementDetail entry={entry} isVi={isVi} />
    </article>
  );
}
