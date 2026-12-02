"use client";

import { Palette, Plug, SlidersHorizontal } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useLocale } from "@/components/i18n/language-provider";
import { cn } from "@/lib/utils";

type SettingsTabKey = "appearance" | "goals" | "integrations";

export function SettingsTabsShell({
  appearancePanel,
  goalsPanel,
  integrationsPanel,
}: {
  appearancePanel: ReactNode;
  goalsPanel: ReactNode;
  integrationsPanel: ReactNode;
}) {
  const isVi = useLocale() === "vi";
  const [tab, setTab] = useState<SettingsTabKey>("appearance");

  const tabs: Array<{ key: SettingsTabKey; label: string; icon: typeof Palette }> = [
    {
      key: "appearance",
      label: isVi ? "Giao diện & Chủ đề" : "Theme & Appearance",
      icon: Palette,
    },
    {
      key: "goals",
      label: isVi ? "Mục tiêu & Ngôn ngữ" : "Goals & Language",
      icon: SlidersHorizontal,
    },
    {
      key: "integrations",
      label: isVi ? "Tích hợp ngoài" : "Integrations",
      icon: Plug,
    },
  ];

  return (
    <section className="mt-6">
      <div
        role="tablist"
        aria-label={isVi ? "Mục cài đặt" : "Settings sections"}
        className="inline-flex flex-wrap items-center gap-1 rounded-2xl border border-line/90 bg-surface p-1 shadow-xs"
      >
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.key)}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 text-[12.5px] font-semibold transition-all",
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

      <div key={tab} className="fg-animate-panel mt-4 space-y-4">
        {tab === "appearance" && appearancePanel}
        {tab === "goals" && goalsPanel}
        {tab === "integrations" && integrationsPanel}
      </div>
    </section>
  );
}
