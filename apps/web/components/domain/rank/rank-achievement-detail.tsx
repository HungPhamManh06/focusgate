import type { RankAchievementEntry } from "@focusgate/shared-contracts";
import { rankDomainLabel, rankUnlockRarityLabel, rankUnlockTypeLabel } from "./rank-labels";
import {
  achievementConditionUnit,
  achievementPercent,
  describeAchievementReward,
} from "./rank-achievement-format";

/**
 * The expanded facts of one achievement: scope, requirement, reward and the
 * cosmetic it grants. Rendered inside the card as a native `<details>` block, so
 * it is keyboard accessible without extra JavaScript.
 */
export function RankAchievementDetail({
  entry,
  isVi,
}: {
  entry: RankAchievementEntry;
  isVi: boolean;
}) {
  const { definition, progress, unlock } = entry;
  const reward = describeAchievementReward(entry, isVi);
  const unit = achievementConditionUnit(definition.conditionType, isVi);
  const percent = achievementPercent(progress.progress, definition.target);

  return (
    <details className="group mt-3 border-t border-line/70 pt-2">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-md py-1 text-[10.5px] font-medium text-muted transition-colors hover:text-ink-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
        {isVi ? "Chi tiết" : "Details"}
        <span aria-hidden className="transition-transform group-open:rotate-180">
          ⌄
        </span>
      </summary>

      <dl className="mt-2 space-y-1.5 text-[10.5px] leading-relaxed">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <dt className="text-muted">{isVi ? "Điều kiện" : "Condition"}</dt>
          <dd className="text-right font-medium tabular-nums">
            {progress.progress !== null
              ? `${progress.progress.toLocaleString(isVi ? "vi-VN" : "en-US")} / `
              : ""}
            {definition.target.toLocaleString(isVi ? "vi-VN" : "en-US")} {unit}
            {percent !== null ? ` · ${percent}%` : ""}
          </dd>
        </div>
        {progress.progress !== null && progress.progress < definition.target ? (
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <dt className="text-muted">{isVi ? "Còn thiếu" : "Remaining"}</dt>
            <dd className="font-medium tabular-nums">
              {(definition.target - progress.progress).toLocaleString(isVi ? "vi-VN" : "en-US")} {unit}
            </dd>
          </div>
        ) : null}
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <dt className="text-muted">{isVi ? "Phạm vi" : "Scope"}</dt>
          <dd className="font-medium">
            {definition.scope === "lifetime"
              ? isVi
                ? "Trọn đời"
                : "Lifetime"
              : isVi
                ? "Mỗi mùa"
                : "Per season"}
          </dd>
        </div>
        {definition.domain ? (
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <dt className="text-muted">{isVi ? "Lĩnh vực" : "Domain"}</dt>
            <dd className="font-medium">{rankDomainLabel(definition.domain, isVi)}</dd>
          </div>
        ) : null}
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <dt className="text-muted">{isVi ? "Thưởng" : "Reward"}</dt>
          <dd className="font-medium tabular-nums">{reward.label}</dd>
        </div>
        {unlock ? (
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <dt className="text-muted">
              {rankUnlockTypeLabel(unlock.type, isVi)} · {rankUnlockRarityLabel(unlock.rarity, isVi)}
            </dt>
            <dd className="flex items-center gap-1.5 font-medium">
              <span aria-hidden style={{ color: unlock.color }}>
                {unlock.icon}
              </span>
              {isVi && unlock.titleVi ? unlock.titleVi : unlock.title}
            </dd>
          </div>
        ) : null}
      </dl>
    </details>
  );
}
