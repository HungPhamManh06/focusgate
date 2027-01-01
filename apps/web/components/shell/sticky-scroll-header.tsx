"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUp, Plus, Search, Timer } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocale } from "@/components/i18n/language-provider";

const PAGE_TITLES: Record<string, { en: string; vi: string }> = {
  "/": { en: "Dashboard", vi: "Tổng quan" },
  "/tasks": { en: "Tasks", vi: "Nhiệm vụ" },
  "/planner": { en: "Today's Plan", vi: "Kế hoạch hôm nay" },
  "/focus": { en: "Focus Studio", vi: "Phòng Tập trung" },
  "/wallet": { en: "Reward Wallet", vi: "Ví thưởng" },
  "/rank": { en: "Life Rank", vi: "Xếp hạng" },
  "/rank/achievements": { en: "Achievements", vi: "Thành tựu" },
  "/rank/history": { en: "XP History", vi: "Lịch sử XP" },
  "/discover": { en: "Discover", vi: "Khám phá" },
  "/discover/replay": { en: "7-Day Replay", vi: "Thước phim 7 ngày" },
  "/discover/letters": { en: "Letters to the Future", vi: "Lá thư tương lai" },
  "/discover/jar": { en: "Victory Jar", vi: "Hũ Chiến Thắng" },
  "/relax": { en: "Chill Lounge", vi: "Trạm xả hơi" },
  "/statistics": { en: "Statistics", vi: "Thống kê" },
  "/devices": { en: "Devices & Rules", vi: "Thiết bị & Chặn" },
  "/settings": { en: "Settings", vi: "Cài đặt" },
};

export function StickyScrollHeader() {
  const pathname = usePathname();
  const isVi = useLocale() === "vi";
  const [visible, setVisible] = useState(false);
  const [scrollPct, setScrollPct] = useState(0);

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      setVisible(y > 220);
      const docH = document.documentElement.scrollHeight - window.innerHeight;
      setScrollPct(docH > 0 ? Math.min(100, Math.round((y / docH) * 100)) : 0);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [pathname]);

  if (!visible) return null;

  const entry = PAGE_TITLES[pathname] ?? { en: "FocusGate", vi: "FocusGate" };

  return (
    <div className="fg-glass fg-topbar fixed left-0 right-0 top-0 z-30 hidden border-b border-line/80 bg-surface/82 shadow-xs backdrop-blur-xl lg:left-[var(--sidebar-w,250px)] lg:block">
      <div className="mx-auto flex max-w-[1280px] items-center justify-between px-8 py-2">
        <div className="flex items-center gap-2">
          <span className="text-[12.5px] font-semibold text-ink">
            {isVi ? entry.vi : entry.en}
          </span>
          <span className="rounded-full bg-surface-2 px-2 py-0.5 font-mono text-[11px] font-semibold text-muted tabular-nums">
            {scrollPct}%
          </span>
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
            title={isVi ? "Lên đầu trang" : "Back to top"}
            aria-label={isVi ? "Lên đầu trang" : "Back to top"}
            className="inline-flex size-7 items-center justify-center rounded-lg border border-line/80 bg-surface-2/80 text-muted transition-colors hover:border-accent/40 hover:text-ink active:scale-95"
          >
            <ArrowUp className="size-3.5" />
          </button>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent("focusgate:open-command-palette"))}
            className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-line bg-surface-2/80 px-2.5 text-[11.5px] font-medium text-ink-soft transition-colors hover:border-accent/40 hover:text-ink"
          >
            <Search className="size-3.5 text-muted" />
            <span>{isVi ? "Lệnh nhanh" : "Command"}</span>
            <kbd className="rounded bg-surface px-1 py-0.5 font-mono text-[11px] text-muted">
              Ctrl K
            </kbd>
          </button>
          <Link
            href="/tasks"
            className="inline-flex h-8 items-center gap-1 rounded-xl border border-line bg-surface-2/80 px-3 text-[11.5px] font-medium text-ink-soft transition-colors hover:border-accent/40 hover:text-ink"
          >
            <Plus className="size-3.5" />
            {isVi ? "Thêm việc" : "Add task"}
          </Link>
          <Link
            href="/focus"
            className="inline-flex h-8 items-center gap-1 rounded-xl bg-accent px-3 text-[11.5px] font-semibold text-accent-ink shadow-xs transition-opacity hover:opacity-95"
          >
            <Timer className="size-3.5" />
            {isVi ? "Tập trung" : "Focus"}
          </Link>
        </div>
      </div>
    </div>
  );
}
