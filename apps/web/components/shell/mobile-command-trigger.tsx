"use client";

import { Search } from "lucide-react";

export function MobileCommandTrigger({ isVi }: { isVi: boolean }) {
  const label = isVi ? "Mở bảng lệnh nhanh" : "Open quick command";
  return (
    <button
      type="button"
      onClick={() => {
        window.dispatchEvent(new CustomEvent("focusgate:open-command-palette"));
      }}
      title={label}
      aria-label={label}
      className="flex size-8 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-ink-soft transition-colors hover:border-accent/40 hover:text-ink active:scale-95"
    >
      <Search className="size-3.5" strokeWidth={2.1} />
    </button>
  );
}
