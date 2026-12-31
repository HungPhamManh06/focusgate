"use client";

import { CalendarClock, CalendarRange, Layers, Wand2 } from "lucide-react";
import { useListReturn } from "@/components/domain/use-list-return";
import { useEffect, useState, type ReactNode } from "react";
import { useLocale } from "@/components/i18n/language-provider";
import { handleTabListKeyDown } from "@/components/ui/tab-keys";
import { cn } from "@/lib/utils";

type PlannerTabKey = "upcoming" | "timeline" | "templates" | "tools";

export function PlannerTabsShell({
  upcomingPanel,
  timelinePanel,
  templatesPanel,
  toolsPanel,
}: {
  upcomingPanel: ReactNode;
  timelinePanel: ReactNode;
  templatesPanel: ReactNode;
  toolsPanel: ReactNode;
}) {
  const isVi = useLocale() === "vi";
  const [tab, setTab] = useState<PlannerTabKey>("upcoming");

  const [ready, setReady] = useState(false);
  useListReturn(ready);

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem("focusgate:planner-tab");
      if (saved === "upcoming" || saved === "timeline" || saved === "templates" || saved === "tools") setTab(saved);
    } catch {
      // Keep the default tab.
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      sessionStorage.setItem("focusgate:planner-tab", tab);
    } catch {
      // Session storage is optional.
    }
  }, [tab, ready]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "1") setTab("upcoming");
      else if (e.key === "2") setTab("timeline");
      else if (e.key === "3") setTab("templates");
      else if (e.key === "4") setTab("tools");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const tabs: Array<{ key: PlannerTabKey; label: string; icon: typeof CalendarClock }> = [
    {
      key: "upcoming",
      label: isVi ? "Sắp tới (Lên lịch trước)" : "Upcoming (Schedule ahead)",
      icon: CalendarRange,
    },
    {
      key: "timeline",
      label: isVi ? "Trục thời gian & Mục tiêu" : "Timeline & Goals",
      icon: CalendarClock,
    },
    {
      key: "templates",
      label: isVi ? "Mẫu & Lặp lại" : "Templates & Recurring",
      icon: Layers,
    },
    {
      key: "tools",
      label: isVi ? "Chia nhỏ & Chuyển việc" : "Breakdown & Rollover",
      icon: Wand2,
    },
  ];

  return (
    <section className="mt-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label={isVi ? "Công cụ lập kế hoạch" : "Planner tools"}
          className="inline-flex flex-wrap gap-1 rounded-2xl border border-line bg-surface p-1 shadow-xs"
        >
          {tabs.map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                id={`planner-tab-${item.key}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={`planner-panel-${item.key}`}
                tabIndex={active ? 0 : -1}
                onClick={() => setTab(item.key)}
                onKeyDown={handleTabListKeyDown}
                className={cn(
                  "inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3.5 py-2 text-[12.5px] font-semibold transition-all duration-150 active:scale-[0.98]",
                  active
                    ? "bg-ink text-canvas shadow-xs"
                    : "text-muted hover:bg-surface-2 hover:text-ink",
                )}
              >
                <Icon className="size-3.5" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      <div
        key={tab}
        id={`planner-panel-${tab}`}
        role="tabpanel"
        aria-labelledby={`planner-tab-${tab}`}
        className="fg-animate-panel"
      >
        {tab === "upcoming" && upcomingPanel}
        {tab === "timeline" && timelinePanel}
        {tab === "templates" && templatesPanel}
        {tab === "tools" && toolsPanel}
      </div>
    </section>
  );
}
