"use client";

import { Activity, BarChart3, Crown, Flame } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { useLocale } from "@/components/i18n/language-provider";
import { handleTabListKeyDown } from "@/components/ui/tab-keys";
import { cn } from "@/lib/utils";

type StatsTabKey = "overview" | "rhythm" | "passport" | "health";

export function StatisticsTabsShell({
  overviewPanel,
  rhythmPanel,
  passportPanel,
  healthPanel,
}: {
  overviewPanel: ReactNode;
  rhythmPanel: ReactNode;
  passportPanel: ReactNode;
  healthPanel: ReactNode;
}) {
  const isVi = useLocale() === "vi";
  const [tab, setTab] = useState<StatsTabKey>("overview");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "1") setTab("overview");
      else if (e.key === "2") setTab("rhythm");
      else if (e.key === "3") setTab("passport");
      else if (e.key === "4") setTab("health");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const tabs: Array<{ key: StatsTabKey; label: string; icon: typeof BarChart3 }> = [
    {
      key: "overview",
      label: isVi ? "Tổng quan" : "Overview",
      icon: BarChart3,
    },
    {
      key: "rhythm",
      label: isVi ? "Nhịp độ & Giờ vàng" : "Rhythm & Peak Hours",
      icon: Flame,
    },
    {
      key: "passport",
      label: isVi ? "Hộ chiếu & Huy hiệu" : "Passport & Badges",
      icon: Crown,
    },
    {
      key: "health",
      label: isVi ? "Sức khỏe" : "Health",
      icon: Activity,
    },
  ];

  return (
    <section className="mt-5">
      <div
        role="tablist"
        aria-label={isVi ? "Phân tích thống kê" : "Statistics views"}
        className="inline-flex flex-wrap gap-1 rounded-2xl border border-line bg-surface p-1 shadow-xs"
      >
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              id={`statistics-tab-${item.key}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`statistics-panel-${item.key}`}
              tabIndex={active ? 0 : -1}
              onClick={() => setTab(item.key)}
              onKeyDown={handleTabListKeyDown}
              className={cn(
                "inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-[12.5px] font-semibold transition-all duration-150 active:scale-[0.98]",
                active
                  ? "bg-ink text-canvas shadow-xs"
                  : "text-muted hover:bg-surface-2 hover:text-ink",
              )}
            >
              <Icon className="size-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      <div
        key={tab}
        id={`statistics-panel-${tab}`}
        role="tabpanel"
        aria-labelledby={`statistics-tab-${tab}`}
        className="fg-animate-panel mt-4 space-y-4"
      >
        {tab === "overview" && overviewPanel}
        {tab === "rhythm" && rhythmPanel}
        {tab === "passport" && passportPanel}
        {tab === "health" && healthPanel}
      </div>
    </section>
  );
}
