"use client";

import { Headphones, NotebookPen, ShieldCheck } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useLocale } from "@/components/i18n/language-provider";
import { handleTabListKeyDown } from "@/components/ui/tab-keys";
import { cn } from "@/lib/utils";

type FocusAsideTab = "gate" | "sound" | "notes";

export function FocusAsideTabs({
  gatePanel,
  soundPanel,
  notesPanel,
  notesCount = 0,
}: {
  gatePanel: ReactNode;
  soundPanel: ReactNode;
  notesPanel: ReactNode;
  notesCount?: number;
}) {
  const isVi = useLocale() === "vi";
  const [tab, setTab] = useState<FocusAsideTab>("gate");

  const tabs: Array<{ key: FocusAsideTab; label: string; icon: typeof ShieldCheck; badge?: number }> = [
    { key: "gate", label: isVi ? "Cổng & Hàng đợi" : "Gate & Queue", icon: ShieldCheck },
    { key: "sound", label: isVi ? "Âm thanh" : "Audio", icon: Headphones },
    { key: "notes", label: isVi ? "Ghi chú" : "Notes", icon: NotebookPen, badge: notesCount },
  ];

  return (
    <aside className="min-w-0 space-y-3">
      <div
        role="tablist"
        aria-label={isVi ? "Công cụ tập trung" : "Focus tools"}
        className="grid grid-cols-3 gap-1 rounded-2xl border border-line/90 bg-surface p-1 shadow-xs"
      >
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              id={`focus-aside-tab-${item.key}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`focus-aside-panel-${item.key}`}
              tabIndex={active ? 0 : -1}
              onClick={() => setTab(item.key)}
              onKeyDown={handleTabListKeyDown}
              className={cn(
                "inline-flex min-h-11 min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-xl px-1 text-[12px] font-semibold transition-colors",
                active
                  ? "bg-ink text-canvas shadow-xs"
                  : "text-muted hover:bg-surface-2 hover:text-ink",
              )}
            >
              <Icon className="size-3.5 shrink-0" />
              <span className="truncate">{item.label}</span>
              {item.badge && item.badge > 0 ? (
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.25 font-mono text-[11px] font-bold tabular-nums",
                    active ? "bg-canvas/20 text-canvas" : "bg-surface-2 text-muted",
                  )}
                >
                  {item.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      <div
        key={tab}
        id={`focus-aside-panel-${tab}`}
        role="tabpanel"
        aria-labelledby={`focus-aside-tab-${tab}`}
        className="fg-animate-panel space-y-4"
      >
        {tab === "gate" && gatePanel}
        {tab === "sound" && soundPanel}
        {tab === "notes" && notesPanel}
      </div>
    </aside>
  );
}
