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
      aria-haspopup="dialog"
      aria-controls="command-palette-dialog"
      className="flex size-10 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-ink-soft transition-colors hover:border-accent/40 hover:text-ink active:scale-95 pointer-coarse:size-11"
    >
      <Search className="size-4" strokeWidth={2.1} aria-hidden="true" />
    </button>
  );
}
