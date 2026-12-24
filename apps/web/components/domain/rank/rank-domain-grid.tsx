import type { RankDomain, RankDomainStat } from "@focusgate/shared-contracts";
import {
  BookOpen,
  Briefcase,
  HeartPulse,
  Languages,
  Star,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { RankCrest } from "./rank-crest";
import { rankDomainLabel, rankTierLabel } from "./rank-labels";
import { RankTierProgress } from "./rank-tier-progress";
import { rankTierVisual } from "./rank-visuals";

const DOMAIN_ICONS: Record<RankDomain, LucideIcon> = {
  knowledge: BookOpen,
  english: Languages,
  career: Briefcase,
  health: HeartPulse,
  personal: UserRound,
};

/**
 * All five domains, always. `overview.domains` already contains every canonical
 * domain in order (the SQL aggregate fills the empty ones), so the grid never
 * has to invent a card — and a domain with no XP keeps its own empty progress
 * state instead of borrowing numbers.
 */
export function RankDomainGrid({
  domains,
  isVi,
}: {
  domains: RankDomainStat[];
  isVi: boolean;
}) {
  const topDomainXp = Math.max(0, ...domains.map((d) => d.xp));

  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {domains.map((domain) => {
        const Icon = DOMAIN_ICONS[domain.domain];
        const visual = rankTierVisual(domain.tier);
        const hasXp = domain.xp > 0;
        const isTop = topDomainXp > 0 && domain.xp === topDomainXp;
        const sheen = `radial-gradient(90% 120% at 100% 0%, color-mix(in srgb, ${visual.hex} ${hasXp ? 12 : 5}%, transparent), transparent 68%)`;

        return (
          <Card
            key={domain.domain}
            className="relative overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:border-accent/35 hover:shadow-sm"
            style={{ backgroundImage: sheen }}
          >
            <CardContent className="relative p-4 sm:p-5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={cn(
                      "flex size-8 shrink-0 items-center justify-center rounded-lg",
                      hasXp ? "bg-accent-soft text-accent" : "bg-surface-2 text-muted",
                    )}
                  >
                    <Icon className="size-4" strokeWidth={1.9} aria-hidden />
                  </span>
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 truncate text-[13px] font-semibold">
                      <span className="truncate">{rankDomainLabel(domain.domain, isVi)}</span>
                      {isTop ? (
                        <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-amber-500/15 px-1.5 py-px text-[11px] font-semibold text-amber-500">
                          <Star className="size-3 fill-current" aria-hidden="true" />
                          Top
                        </span>
                      ) : null}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted tabular-nums">
                      {hasXp
                        ? isVi
                          ? `${domain.eventCount} sự kiện · ${domain.sharePercent}% tổng XP`
                          : `${domain.eventCount} event${domain.eventCount === 1 ? "" : "s"} · ${domain.sharePercent}% of XP`
                        : isVi
                          ? "Chưa có XP mùa này"
                          : "No XP this season"}
                    </p>
                  </div>
                </div>
                <span
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1.5 rounded-full border py-0.5 pr-2.5 pl-1.5 text-[11px] font-medium",
                    visual.border,
                    visual.soft,
                    visual.text,
                  )}
                >
                  <span className="relative inline-block size-4 shrink-0" aria-hidden>
                    <RankCrest tier={domain.tier} />
                  </span>
                  {rankTierLabel(domain.tier, isVi)}
                </span>
              </div>

              <div className="mt-4 flex items-end justify-between gap-2">
                <p className="font-display text-[26px] leading-none tabular-nums">
                  {domain.xp.toLocaleString(isVi ? "vi-VN" : "en-US")}
                </p>
                <span className="text-[11px] text-muted">XP</span>
              </div>

              <div className="mt-3">
                {hasXp ? (
                  <RankTierProgress
                    percent={domain.percentToNextTier}
                    xpToNextTier={domain.xpToNextTier}
                    nextTier={domain.nextTier}
                    isVi={isVi}
                    hex={visual.hex}
                    label={isVi ? `Tiến độ ${rankDomainLabel(domain.domain, true)}` : `${rankDomainLabel(domain.domain, false)} progress`}
                  />
                ) : (
                  <div>
                    <Progress value={0} tone="ink" label={isVi ? "Chưa có tiến độ" : "No progress yet"} className="h-2 opacity-60" />
                    <p className="mt-1.5 text-[11px] text-muted">
                      {isVi
                        ? "Hoàn thành một nhiệm vụ thuộc lĩnh vực này để mở tiến độ."
                        : "Finish a task in this area to open its progress."}
                    </p>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
