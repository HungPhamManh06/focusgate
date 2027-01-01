"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUp, Plus, Search, Timer } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocale } from "@/components/i18n/language-provider";

const PAGE_TITLES: Record<string, { en: string; vi: string }> = {
  "/": { en: "Dashboard", vi: "Tổng quan" },
  "/tasks": { en: "Tasks", vi: "Nhiệm vụ" },
  "/roadmap": { en: "Roadmap", vi: "Roadmap" },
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

  const back = isVi ? "Lên đầu trang" : "Back to top";
  const command = isVi ? "Lệnh nhanh" : "Command";
  const tasks = isVi ? "Thêm việc" : "Add task";
  const focus = isVi ? "Tập trung" : "Focus";
  const title = isVi ? entry.vi : entry.en;

  return (
    <div className="fg-glass fg-topbar fixed z-30 hidden items-center lg:flex">
      <button
        type="button"
        aria-label={back}
        title={title + " · " + back}
        onClick={() => window.scrollTo({top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"})}
      >
        <ArrowUp size={16} />
        <span className="fg-page-name truncate">{title}</span>
        <span className="tabular-nums text-muted">{scrollPct}%</span>
      </button>
      <span aria-hidden className="mx-1 h-4 w-px bg-line" />
      <button type="button" aria-label={command} title={command + " (Ctrl K)"}
        onClick={() => window.dispatchEvent(new CustomEvent("focusgate:open-command-palette"))}>
        <Search size={16} />
      </button>
      {pathname !== "/tasks" && (
        <Link href="/tasks#quick-add-task" aria-label={tasks} title={tasks}><Plus size={17} /></Link>
      )}
      {pathname !== "/focus" && (
        <Link href="/focus" aria-label={focus} title={focus} className="bg-accent text-accent-ink">
          <Timer size={16} />
        </Link>
      )}
    </div>
  );
}
