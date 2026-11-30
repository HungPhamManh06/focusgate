"use client";

import { TrendingDown, TrendingUp } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

export interface LedgerDisplayItem {
  id: string;
  deltaMinutes: number;
  reasonLabel: string;
  formattedDate: string;
  note: string | null;
  formattedMinutes: string;
}

export function WalletLedgerList({
  items,
  isVi,
}: {
  items: LedgerDisplayItem[];
  isVi: boolean;
}) {
  const [filter, setFilter] = useState<"all" | "earned" | "spent">("all");

  const filtered = items.filter((entry) => {
    if (filter === "earned") return entry.deltaMinutes > 0;
    if (filter === "spent") return entry.deltaMinutes < 0;
    return true;
  });

  const tabs: Array<{ id: "all" | "earned" | "spent"; label: string }> = [
    { id: "all", label: isVi ? `Tất cả (${items.length})` : `All (${items.length})` },
    {
      id: "earned",
      label: isVi
        ? `+ Đã kiếm (${items.filter((i) => i.deltaMinutes > 0).length})`
        : `+ Earned (${items.filter((i) => i.deltaMinutes > 0).length})`,
    },
    {
      id: "spent",
      label: isVi
        ? `− Đã dùng (${items.filter((i) => i.deltaMinutes < 0).length})`
        : `− Spent (${items.filter((i) => i.deltaMinutes < 0).length})`,
    },
  ];

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setFilter(t.id)}
            className={cn(
              "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
              filter === t.id
                ? "border-accent/40 bg-accent-soft text-accent"
                : "border-line bg-surface-2/60 text-muted hover:text-ink",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <p className="py-6 text-center text-[12px] text-muted">
          {isVi ? "Không có giao dịch nào trong mục này." : "No transactions in this filter."}
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {filtered.map((entry) => {
            const positive = entry.deltaMinutes > 0;
            return (
              <li key={entry.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                <span
                  className={cn(
                    "flex size-8 shrink-0 items-center justify-center rounded-lg",
                    positive ? "bg-success-soft text-success" : "bg-surface-2 text-muted",
                  )}
                >
                  {positive ? (
                    <TrendingUp className="size-3.5" />
                  ) : (
                    <TrendingDown className="size-3.5" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] font-medium">{entry.reasonLabel}</p>
                  <p className="mt-0.5 text-[10.5px] text-muted">
                    {entry.formattedDate}
                    {entry.note ? ` · ${entry.note}` : ""}
                  </p>
                </div>
                <span
                  className={cn(
                    "text-[12px] font-semibold tabular-nums",
                    positive ? "text-success" : "text-ink-soft",
                  )}
                >
                  {positive ? "+" : "−"}
                  {entry.formattedMinutes}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
