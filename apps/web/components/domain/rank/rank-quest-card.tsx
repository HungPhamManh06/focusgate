import type { RankDomain, RankQuest, RankQuestMetric } from "@focusgate/shared-contracts";
import Link from "next/link";
import {
  ArrowUpRight,
  BookOpen,
  Briefcase,
  CheckCircle2,
  Clock,
  HeartPulse,
  Languages,
  Timer,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import {
  challengePercent,
  describeQuestReward,
  formatChallengeRemaining,
} from "./rank-challenge-format";
import {
  rankChallengeTitle,
  rankDifficultyLabel,
  rankDomainLabel,
  rankMetricUnit,
} from "./rank-labels";

const DOMAIN_ICONS: Record<RankDomain, LucideIcon> = {
  knowledge: BookOpen,
  english: Languages,
  career: Briefcase,
  health: HeartPulse,
  personal: UserRound,
};

const METRIC_ICONS: Record<RankQuestMetric, LucideIcon> = {
  focus_minutes: Timer,
  tasks_completed: CheckCircle2,
  sessions: Clock,
  days: Clock,
};

const DIFFICULTY_TONE: Record<RankQuest["difficulty"], string> = {
  easy: "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  medium: "border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  hard: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  epic: "border-purple-500/30 bg-purple-500/10 text-purple-700 dark:text-purple-300",
};

/**
 * One assigned quest. Progress, target, reward and XP actually granted all come
 * from the server payload; the card only formats them.
 */
export function RankQuestCard({ quest, isVi }: { quest: RankQuest; isVi: boolean }) {
  const Icon = DOMAIN_ICONS[quest.domain] ?? UserRound;
  const MetricIcon = METRIC_ICONS[quest.metric] ?? Clock;
  const completed = quest.status === "completed";
  const expired = quest.status === "expired";
  const percent = challengePercent(quest.progress, quest.target);
  const reward = describeQuestReward(quest, isVi);
  const unit = rankMetricUnit(quest.metric, isVi);
  const remaining = formatChallengeRemaining(quest.expiresAt, isVi);
  const msLeft = Date.parse(quest.expiresAt) - Date.now();
  const urgent = !completed && !expired && Number.isFinite(msLeft) && msLeft > 0 && msLeft < 3 * 3_600_000;

  return (
    <article
      className={cn(
        "relative flex flex-col overflow-hidden rounded-[16px] border bg-surface p-4 transition-all duration-200",
        completed
          ? "border-success/35 bg-success-soft/25"
          : expired
            ? "border-line bg-surface-2/40 opacity-80"
            : "border-line hover:-translate-y-0.5 hover:border-accent/35 hover:shadow-sm",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className={cn(
              "flex size-8 shrink-0 items-center justify-center rounded-lg",
              completed ? "bg-success/15 text-success" : "bg-accent-soft text-accent",
            )}
          >
            <Icon className="size-4" strokeWidth={1.9} aria-hidden />
          </span>
          <div className="min-w-0">
            <h3 className="truncate text-[13px] font-semibold leading-tight">
              {rankChallengeTitle(quest.title, quest.titleVi, isVi)}
            </h3>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
              <span className="text-muted">{rankDomainLabel(quest.domain, isVi)}</span>
              <span
                className={cn(
                  "rounded-full border px-1.5 py-px font-medium",
                  DIFFICULTY_TONE[quest.difficulty],
                )}
              >
                {rankDifficultyLabel(quest.difficulty, isVi)}
              </span>
            </div>
          </div>
        </div>
        {completed ? (
          <span className="flex shrink-0 items-center gap-1 rounded-full border border-success/40 bg-success/10 px-2 py-0.5 text-[9.5px] font-medium text-success">
            <CheckCircle2 className="size-3" aria-hidden />
            {isVi ? "Xong" : "Done"}
          </span>
        ) : expired ? (
          <span className="shrink-0 rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[9.5px] font-medium text-muted">
            {isVi ? "Hết hạn" : "Expired"}
          </span>
        ) : null}
      </div>

      {quest.description ? (
        <p className="mt-2 line-clamp-2 text-[11px] leading-relaxed text-muted">
          {rankChallengeTitle(quest.description, quest.descriptionVi, isVi)}
        </p>
      ) : null}

      <div className="mt-3">
        <div className="flex items-baseline justify-between gap-2">
          <p className="flex items-center gap-1 text-[12px] font-semibold tabular-nums">
            <MetricIcon className="size-3.5 text-muted" aria-hidden />
            {quest.progress.toLocaleString(isVi ? "vi-VN" : "en-US")}
            <span className="text-muted">
              / {quest.target.toLocaleString(isVi ? "vi-VN" : "en-US")} {unit}
            </span>
          </p>
          <span className="text-[10.5px] tabular-nums text-muted">{percent}%</span>
        </div>
        <Progress
          value={percent}
          tone={completed ? "success" : "accent"}
          label={
            isVi
              ? `Tiến độ ${rankChallengeTitle(quest.title, quest.titleVi, true)}`
              : `${quest.title} progress`
          }
          className="mt-2 h-1.5"
        />
      </div>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-2 gap-y-1 pt-3">
        <span
          className={cn(
            "rounded-full border px-2 py-0.5 text-[10px] font-medium tabular-nums",
            reward.tone === "reward"
              ? "border-success/40 bg-success/10 text-success"
              : reward.tone === "capped"
                ? "border-warning/40 bg-warning/10 text-warning"
                : "border-line bg-surface-2 text-ink-soft",
          )}
        >
          {reward.label}
        </span>
        <div className="flex items-center gap-2">
          <span
            className={cn(
              "inline-flex items-center gap-1 text-[10px] tabular-nums",
              urgent ? "font-semibold text-warning" : "text-muted",
            )}
          >
            {completed && quest.completedAt ? (
              isVi ? "Hoàn thành" : "Completed"
            ) : (
              <>
                <Clock className="size-3 opacity-70" aria-hidden />
                {isVi ? `Còn ${remaining}` : `${remaining} left`}
              </>
            )}
          </span>
          {!completed && !expired ? (
            <Link
              href={quest.metric === "tasks_completed" ? "/tasks" : "/focus"}
              className="inline-flex items-center gap-0.5 rounded-full border border-accent/30 bg-accent-soft px-2 py-0.5 text-[10px] font-semibold text-accent transition-all hover:bg-accent hover:text-accent-ink active:scale-95"
            >
              {isVi ? "Làm ngay" : "Go"}
              <ArrowUpRight className="size-2.5" aria-hidden />
            </Link>
          ) : null}
        </div>
      </div>
    </article>
  );
}
