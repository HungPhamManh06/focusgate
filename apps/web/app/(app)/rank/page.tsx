import { History } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { RankActivityFeed } from "@/components/domain/rank/rank-activity-feed";
import { RankAchievementSummary } from "@/components/domain/rank/rank-achievement-summary";
import { RankBossCard } from "@/components/domain/rank/rank-boss-card";
import { RankChallengeHistory } from "@/components/domain/rank/rank-challenge-history";
import { RankClimbAccelerator } from "@/components/domain/rank/rank-climb-accelerator";
import { RankDomainGrid } from "@/components/domain/rank/rank-domain-grid";
import { RankHeroCard } from "@/components/domain/rank/rank-hero-card";
import { RankLadder } from "@/components/domain/rank/rank-ladder";
import { RankQuestBoard } from "@/components/domain/rank/rank-quest-board";
import { RankSeasonCard } from "@/components/domain/rank/rank-season-card";
import { RankSeasonRecapSection } from "@/components/domain/rank/rank-season-recap-section";
import { RankTierRoadmap } from "@/components/domain/rank/rank-tier-roadmap";
import { RankXpSplitCard } from "@/components/domain/rank/rank-xp-split-card";
import { getRankAchievementOverview } from "@/lib/data/rank-achievements";
import { getRankChallengeOverview } from "@/lib/data/rank-challenges";
import { loadRankWithDiagnostics } from "@/lib/data/rank-diagnostics";
import { getRankSeasonRecaps } from "@/lib/data/rank-recap";
import { getRankOverview } from "@/lib/data/rank";
import { getV2Settings } from "@/lib/data/v2-settings";
import { getWorkspace } from "@/lib/data/workspace";
import { isSupabaseConfigured } from "@/lib/env";

export const dynamic = "force-dynamic";

/**
 * LIFE RANK dashboard (Phase 4).
 *
 * A server component: the browser never fetches rank XP. `getRankOverview()`
 * returns one snapshot built by `rpc_get_rank_overview()` (Supabase) or the
 * same RPC against local PGlite, and every number below is rendered from it.
 * A failed read throws to the route error boundary rather than showing 0 XP.
 */
export default async function RankPage() {
  const backend = isSupabaseConfigured() ? "supabase" : "local";
  const [rankData, recaps, workspace] = await Promise.all([
    loadRankWithDiagnostics("/rank", backend, {
      getRankOverview: () => getRankOverview(),
      getRankChallengeOverview: () => getRankChallengeOverview(),
      getRankAchievementOverview: () => getRankAchievementOverview(),
      getV2Settings: () => getV2Settings(),
    }),
    getRankSeasonRecaps().catch(() => ({ seasons: [], equippedFrame: null })),
    getWorkspace().catch(() => null),
  ]);
  const {
    getRankOverview: overview,
    getRankChallengeOverview: challenges,
    getRankAchievementOverview: achievements,
    getV2Settings: settings,
  } = rankData;
  const isVi = settings.language === "vi";
  const timezone = overview.season?.timezone ?? "UTC";
  const equippedBadge =
    achievements.unlocks.find((item) => item.id === achievements.equipped.badgeId) ?? null;
  const equippedTitle =
    achievements.unlocks.find((item) => item.id === achievements.equipped.titleId) ?? null;

  return (
    <div className="mx-auto w-full max-w-[1180px] px-5 py-8 sm:px-8 sm:py-10">
      <PageHeader
        eyebrow="LIFE RANK"
        title={isVi ? "Leo hạng mỗi ngày." : "Climb the ladder."}
        description={
          isVi
            ? "XP chỉ đến từ công việc đã hoàn thành: nhiệm vụ trong kế hoạch và phiên tập trung hợp lệ. Mùa mới, bảng xếp hạng mới."
            : "XP only comes from finished work: plan tasks and verified focus sessions. A new season means a new climb."
        }
        actions={
          <Link href="/rank/history" className={buttonVariants({ variant: "outline", size: "md" })}>
            <History className="size-4" />
            {isVi ? "Lịch sử XP" : "XP history"}
          </Link>
        }
      />

      <RankHeroCard
        overview={overview}
        isVi={isVi}
        dailyXp={challenges.dailyXp}
        dailyCap={challenges.dailyCap}
        equippedBadge={equippedBadge}
        equippedTitle={equippedTitle}
      />

      <RankTierRoadmap rank={overview.rank} dailyCap={challenges.dailyCap} isVi={isVi} />

      <RankClimbAccelerator rank={overview.rank} challenges={challenges} isVi={isVi} />

      <section className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <RankSeasonCard season={overview.season} seasonXp={overview.seasonXp} isVi={isVi} />
        <RankXpSplitCard
          seasonXp={overview.seasonXp}
          lifetimeXp={overview.lifetimeXp}
          updatedAt={overview.updatedAt}
          timezone={timezone}
          isVi={isVi}
        />
      </section>

      <section className="mt-8" aria-labelledby="rank-challenges">
        <div className="mb-3">
          <h2 id="rank-challenges" className="font-display text-[24px] leading-tight">
            {isVi ? "Thử thách mùa này" : "Season challenges"}
          </h2>
          <p className="mt-1 text-[12px] text-muted">
            {isVi
              ? "Nhiệm vụ ngày, tuần và trùm cá nhân. Tiến độ do máy chủ xác minh — không có nút nhận XP."
              : "Daily, weekly and a personal boss. The server verifies every point of progress — there is no claim button."}
          </p>
        </div>

        <div className="space-y-4">
          <RankQuestBoard overview={challenges} isVi={isVi} />
          {challenges.boss ? (
            <RankBossCard
              boss={challenges.boss}
              isVi={isVi}
              timezone={challenges.timezone}
            />
          ) : null}
        </div>
      </section>

      <section className="mt-8">
        <RankAchievementSummary overview={achievements} isVi={isVi} />
      </section>

      <section className="mt-8" aria-labelledby="rank-domains">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="rank-domains" className="font-display text-[24px] leading-tight">
              {isVi ? "Tinh thông theo lĩnh vực" : "Domain mastery"}
            </h2>
            <p className="mt-1 text-[12px] text-muted">
              {isVi
                ? "Năm lĩnh vực, cùng một thang hạng. XP mỗi lĩnh vực tính trong mùa hiện tại."
                : "Five domains on the same ladder. Each domain counts this season's XP."}
            </p>
          </div>
        </div>
        <RankDomainGrid domains={overview.domains} isVi={isVi} />
      </section>

      <section className="mt-8 grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <RankActivityFeed
          events={overview.recentEvents}
          isVi={isVi}
          timezone={timezone}
          dailyXp={challenges.dailyXp}
          dailyCap={challenges.dailyCap}
        />
        <RankLadder rank={overview.rank} isVi={isVi} />
      </section>

      <section className="mt-8">
        <RankSeasonRecapSection
          seasons={recaps.seasons}
          initialEquippedFrame={recaps.equippedFrame}
          displayName={workspace?.profile.displayName ?? "FocusGate"}
          avatarUrl={workspace?.profile.avatarUrl ?? null}
          isVi={isVi}
        />
      </section>

      <section className="mt-8">
        <RankChallengeHistory
          history={challenges.history}
          isVi={isVi}
          timezone={challenges.timezone}
        />
      </section>
    </div>
  );
}
