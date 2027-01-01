"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

import { THEME_PRESETS as PRESETS, applyThemePreset, readCurrentThemePreset } from "@/lib/theme-presets";

export function LoginAmbientBar() {
  const [clock, setClock] = useState("");
  const [active, setActive] = useState("crimson");

  useEffect(() => {
    const update = () => {
      const now = new Date();
      setClock(
        `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`,
      );
    };
    update();
    const id = window.setInterval(update, 15_000);
    setActive(readCurrentThemePreset());
    return () => window.clearInterval(id);
  }, []);

  function pick(p: (typeof PRESETS)[number]) {
    setActive(p.id);
    applyThemePreset(p.id);
  }

  return (
    <div className="fg-glass flex flex-wrap items-center justify-between gap-1 rounded-full border border-line bg-surface px-3.5 py-1.5 text-[11.5px]">
      <span className="font-mono font-semibold text-ink-soft tabular-nums">
        {clock || "—:—"}
      </span>
      <div className="flex items-center gap-1.5">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            title={p.label}
            aria-label={p.label}
            aria-pressed={active === p.id}
            onClick={() => pick(p)}
            className={cn(
              "size-4 rounded-full border border-white/40 transition-transform hover:scale-125",
              active === p.id && "ring-2 ring-accent ring-offset-1 ring-offset-surface",
            )}
            style={{ backgroundColor: p.accent }}
          />
        ))}
      </div>
    </div>
  );
}
