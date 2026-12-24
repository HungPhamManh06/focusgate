"use client";

import { Activity, Laptop, ShieldAlert } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useLocale } from "@/components/i18n/language-provider";
import { handleTabListKeyDown } from "@/components/ui/tab-keys";
import { cn } from "@/lib/utils";

type DevicesTabKey = "devices" | "rules" | "activity";

export function DevicesTabsShell({
  devicesPanel,
  rulesPanel,
  activityPanel,
  devicesCount,
  rulesCount,
  activityCount,
}: {
  devicesPanel: ReactNode;
  rulesPanel: ReactNode;
  activityPanel: ReactNode;
  devicesCount: number;
  rulesCount: number;
  activityCount: number;
}) {
  const isVi = useLocale() === "vi";
  const [tab, setTab] = useState<DevicesTabKey>("devices");

  const tabs: Array<{ key: DevicesTabKey; label: string; icon: typeof Laptop; count: number }> = [
    {
      key: "devices",
      label: isVi ? "Thiết bị & Kết nối" : "Devices & Connect",
      icon: Laptop,
      count: devicesCount,
    },
    {
      key: "rules",
      label: isVi ? "Luật chặn & Hồ sơ" : "Block Rules & Profiles",
      icon: ShieldAlert,
      count: rulesCount,
    },
    {
      key: "activity",
      label: isVi ? "Nhật ký sử dụng" : "Activity Log",
      icon: Activity,
      count: activityCount,
    },
  ];

  return (
    <section className="mt-6">
      <div
        role="tablist"
        aria-label={isVi ? "Mục quản lý thiết bị" : "Device management sections"}
        className="inline-flex flex-wrap items-center gap-1 rounded-2xl border border-line/90 bg-surface p-1 shadow-xs"
      >
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              id={`devices-tab-${item.key}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`devices-panel-${item.key}`}
              tabIndex={active ? 0 : -1}
              onClick={() => setTab(item.key)}
              onKeyDown={handleTabListKeyDown}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 text-[12.5px] font-semibold transition-all",
                active
                  ? "bg-ink text-canvas shadow-xs"
                  : "text-muted hover:bg-surface-2 hover:text-ink",
              )}
            >
              <Icon className="size-3.5" />
              {item.label}
              {item.count > 0 ? (
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.25 font-mono text-[10px] font-bold tabular-nums",
                    active ? "bg-canvas/20 text-canvas" : "bg-surface-2 text-muted",
                  )}
                >
                  {item.count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      <div
        key={tab}
        id={`devices-panel-${tab}`}
        role="tabpanel"
        aria-labelledby={`devices-tab-${tab}`}
        className="fg-animate-panel mt-4 space-y-4"
      >
        {tab === "devices" && devicesPanel}
        {tab === "rules" && rulesPanel}
        {tab === "activity" && activityPanel}
      </div>
    </section>
  );
}
