"use client";

import { History, Scale, Ticket } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useLocale } from "@/components/i18n/language-provider";
import { handleTabListKeyDown } from "@/components/ui/tab-keys";
import { cn } from "@/lib/utils";

type WalletTabKey = "pass" | "goals" | "ledger";

export function WalletTabsShell({
  passPanel,
  goalsPanel,
  ledgerPanel,
}: {
  passPanel: ReactNode;
  goalsPanel: ReactNode;
  ledgerPanel: ReactNode;
}) {
  const isVi = useLocale() === "vi";
  const [tab, setTab] = useState<WalletTabKey>("pass");

  const tabs: Array<{ key: WalletTabKey; label: string; icon: typeof Ticket }> = [
    {
      key: "pass",
      label: isVi ? "Vé & Đổi thưởng" : "Leisure Pass & Redeem",
      icon: Ticket,
    },
    {
      key: "goals",
      label: isVi ? "Cân bằng & Mục tiêu" : "Balance & Goals",
      icon: Scale,
    },
    {
      key: "ledger",
      label: isVi ? "Sổ giao dịch" : "Ledger & Usage",
      icon: History,
    },
  ];

  return (
    <section className="mt-6">
      <div
        role="tablist"
        aria-label={isVi ? "Mục ví thưởng" : "Wallet sections"}
        className="inline-flex flex-wrap items-center gap-1 rounded-2xl border border-line/90 bg-surface p-1 shadow-xs"
      >
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              id={`wallet-tab-${item.key}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`wallet-panel-${item.key}`}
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
            </button>
          );
        })}
      </div>

      <div
        key={tab}
        id={`wallet-panel-${tab}`}
        role="tabpanel"
        aria-labelledby={`wallet-tab-${tab}`}
        className="fg-animate-panel mt-4 space-y-4"
      >
        {tab === "pass" && passPanel}
        {tab === "goals" && goalsPanel}
        {tab === "ledger" && ledgerPanel}
      </div>
    </section>
  );
}
