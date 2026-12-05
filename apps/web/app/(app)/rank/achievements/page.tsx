import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import { buttonVariants } from "@/components/ui/button";
import { RankAchievementGrid } from "@/components/domain/rank/rank-achievement-grid";
import { RankCosmeticPicker } from "@/components/domain/rank/rank-cosmetic-picker";
import { RankEquippedIdentity } from "@/components/domain/rank/rank-equipped-identity";
import { RankUnlockInventory } from "@/components/domain/rank/rank-unlock-inventory";
import { getRankAchievementOverview } from "@/lib/data/rank-achievements";
import { loadRankWithDiagnostics } from "@/lib/data/rank-diagnostics";
import { getV2Settings } from "@/lib/data/v2-settings";
import { isSupabaseConfigured } from "@/lib/env";

export const dynamic = "force-dynamic";

/**
 * Achievement and cosmetic screen (Phase 6).
 *
 * A server component: the catalog, the caller's state and the unlock inventory
 * all come from one `rpc_get_rank_achievements()` read, which also reconciles
 * achievements earned before this screen existed. The only client components are
 * the filter chips and the equip buttons.
 */
export default async function RankAchievementsPage() {
  const backend = isSupabaseConfigured() ? "supabase" : "local";
  const {
    getRankAchievementOverview: overview,
    getV2Settings: settings,
  } = await loadRankWithDiagnostics(
    "/rank/achievements",
    backend,
    {
      getRankAchievementOverview: () => getRankAchievementOverview(),
      getV2Settings: () => getV2Settings(),
    },
  );
  const isVi = settings.language === "vi";
  const locale: "en" | "vi" = isVi ? "vi" : "en";
  const badgeCount = overview.unlocks.filter((unlock) => unlock.type === "badge").length;
  const titleCount = overview.unlocks.filter((unlock) => unlock.type === "title").length;

  return (
    <div className="mx-auto w-full max-w-[1180px] px-5 py-8 sm:px-8 sm:py-10">
      <PageHeader
        eyebrow="LIFE RANK"
        title={isVi ? "Thành tựu & danh hiệu." : "Achievements & titles."}
        description={
          isVi
            ? "Mốc trọn đời và mốc theo mùa, tính từ nhiệm vụ đã hoàn thành và phiên tập trung hợp lệ. Mỗi thành tựu mở một huy hiệu hoặc danh hiệu để bạn đeo."
            : "Lifetime and season milestones, counted from completed plan tasks and valid focus sessions. Each achievement unlocks a badge or title you can wear."
        }
        actions={
          <Link href="/rank" className={buttonVariants({ variant: "outline", size: "md" })}>
            <ArrowLeft className="size-4" />
            {isVi ? "Về LIFE RANK" : "Back to LIFE RANK"}
          </Link>
        }
      />

      <section className="mt-6 grid gap-3 sm:grid-cols-3" aria-label={isVi ? "Tổng quan" : "Summary"}>
        <div className="surface-card p-4">
          <p className="label-xs text-muted">{isVi ? "Đã mở" : "Unlocked"}</p>
          <p className="mt-1 font-display text-[28px] leading-none tabular-nums">
            {overview.unlockedCount}
            <span className="text-[15px] text-muted"> / {overview.totalCount}</span>
          </p>
          <p className="mt-1 text-[10.5px] text-muted">{overview.completionPercent}%</p>
        </div>
        <div className="surface-card p-4">
          <p className="label-xs text-muted">{isVi ? "Huy hiệu" : "Badges"}</p>
          <p className="mt-1 font-display text-[28px] leading-none tabular-nums">{badgeCount}</p>
          <p className="mt-1 text-[10.5px] text-muted">
            {isVi ? "đã sở hữu" : "owned"}
          </p>
        </div>
        <div className="surface-card p-4">
          <p className="label-xs text-muted">{isVi ? "Danh hiệu" : "Titles"}</p>
          <p className="mt-1 font-display text-[28px] leading-none tabular-nums">{titleCount}</p>
          <p className="mt-1 text-[10.5px] text-muted">
            {isVi ? "đã sở hữu" : "owned"}
          </p>
        </div>
      </section>

      <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section aria-labelledby="achievement-catalog">
          <div className="mb-3">
            <h2 id="achievement-catalog" className="font-display text-[22px] leading-tight">
              {isVi ? "Danh mục thành tựu" : "Achievement catalog"}
            </h2>
            <p className="mt-1 text-[11.5px] text-muted">
              {isVi
                ? "Tiến độ do máy chủ tính. Thành tựu chưa mở không hiển thị phần trăm."
                : "Progress is server-derived. Locked achievements never show a made-up percentage."}
            </p>
          </div>
          <RankAchievementGrid achievements={overview.achievements} isVi={isVi} />
        </section>

        <aside className="space-y-4" aria-label={isVi ? "Trang bị" : "Cosmetics"}>
          <RankEquippedIdentity unlocks={overview.unlocks} equipped={overview.equipped} isVi={isVi} />

          <section className="surface-card p-4">
            <h2 className="font-display text-[17px] leading-tight">
              {isVi ? "Đang đeo" : "Equip"}
            </h2>
            <p className="mt-1 text-[10.5px] leading-relaxed text-muted">
              {isVi
                ? "Chỉ đeo được vật phẩm bạn đã sở hữu. Mỗi ô một vật phẩm."
                : "Only cosmetics you own can be equipped, one per slot."}
            </p>
            <div className="mt-3">
              <RankCosmeticPicker
                unlocks={overview.unlocks}
                equipped={overview.equipped}
                isVi={isVi}
                locale={locale}
              />
            </div>
          </section>

          <section className="surface-card p-4">
            <h2 className="font-display text-[17px] leading-tight">
              {isVi ? "Bộ sưu tập" : "Inventory"}
            </h2>
            <div className="mt-3">
              <RankUnlockInventory
                unlocks={overview.unlocks}
                equipped={overview.equipped}
                isVi={isVi}
              />
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
