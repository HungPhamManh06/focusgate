import Link from "next/link";
import { ArrowRight, Coins, Receipt, Sparkles } from "lucide-react";
import { getRewardShop } from "@/lib/data/reward-shop";
import { formatCoins, formatVnd } from "@/lib/domain/reward-shop-engine";

/**
 * Wallet summary for the Real-Life Reward Shop.
 *
 * Read-only: the shop itself lives in the GateBuddy room, where the coin wallet
 * animation already runs. Renders nothing if migration 0037 has not been applied
 * yet (or the read fails) so the wallet page never breaks over this card.
 */
export async function RealRewardShopCard({ isVi }: { isVi: boolean }) {
  let snapshot;
  try {
    snapshot = await getRewardShop();
  } catch {
    return null;
  }

  const { balance, stats, openClaims, coinsPerVnd } = snapshot;
  const pending = openClaims.length;
  const monthVnd = stats.coinsThisMonth * coinsPerVnd;

  return (
    <section className="rounded-[18px] border border-accent/30 bg-accent-soft/40 px-5 py-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface text-accent">
            <Coins className="size-4" />
          </span>
          <div>
            <p className="text-[13px] font-semibold text-ink">
              {isVi ? "Đổi xu lấy món ngoài đời" : "Turn coins into real-life treats"}
            </p>
            <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted">
              {isVi
                ? `1 xu = ${coinsPerVnd}đ · ví ${formatCoins(balance)} xu · tháng này đã đổi ${formatCoins(stats.coinsThisMonth)} xu ≈ ${formatVnd(monthVnd)}`
                : `1 coin = ${coinsPerVnd} ₫ · ${formatCoins(balance)} coins · ${formatCoins(stats.coinsThisMonth)} coins redeemed this month ≈ ${formatVnd(monthVnd, false)}`}
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10.5px] text-muted">
              <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2 py-0.5 font-semibold">
                <Sparkles className="size-3 text-accent" />
                {isVi ? `Đã mua ${stats.boughtCount} món` : `${stats.boughtCount} items bought`}
              </span>
              {pending > 0 ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/10 px-2 py-0.5 font-semibold text-amber-400">
                  <Receipt className="size-3" />
                  {isVi ? `${pending} phiếu chờ mua` : `${pending} waiting to buy`}
                </span>
              ) : null}
            </div>
          </div>
        </div>
        <Link
          href="/"
          className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full bg-accent px-3.5 py-1.5 text-[11.5px] font-bold text-accent-ink transition-all hover:opacity-95 active:scale-95 sm:self-center"
        >
          {isVi ? "Mở phòng GateBuddy" : "Open GateBuddy room"}
          <ArrowRight className="size-3.5" />
        </Link>
      </div>
    </section>
  );
}
