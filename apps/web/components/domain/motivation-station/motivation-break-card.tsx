"use client";

import { ExternalLink, Flame } from "lucide-react";
import { useEffect, useState } from "react";
import { motivationRandomAction, motivationViewedAction } from "@/lib/actions/motivation";
import { providerLabel, type MotivationItem } from "@/lib/domain/motivation-station";

/**
 * Shown after a focus session (inside the debrief modal): one card from the
 * station as the 30-second break, so the reward for finishing is motivation
 * rather than another scroll.
 */
export function MotivationBreakCard({ isVi }: { isVi: boolean }) {
  const [item, setItem] = useState<MotivationItem | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const result = await motivationRandomAction(null);
      if (cancelled) return;
      if (result.ok && result.item) setItem(result.item);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!item) return null;

  return (
    <section className="mt-3 rounded-2xl border border-accent/30 bg-accent-soft/40 p-3 text-left">
      <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-accent">
        <Flame className="size-3.5" />
        {isVi ? "Nghỉ 30 giây với trạm động lực" : "Take 30 seconds in your station"}
      </p>
      <p className="mt-1 line-clamp-2 text-[12.5px] font-semibold text-ink">{item.title}</p>
      <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-ink-soft">
        {item.note ?? providerLabel(item.provider, isVi)}
      </p>
      <a
        href={item.url ?? "/motivation"}
        target={item.url ? "_blank" : undefined}
        rel="noopener noreferrer"
        onClick={() => void motivationViewedAction(item.id)}
        className="mt-2 inline-flex items-center gap-1 rounded-lg border border-accent/40 bg-surface px-2.5 py-1 text-[11px] font-semibold text-accent transition-colors hover:bg-accent/15"
      >
        <ExternalLink className="size-3" />
        {isVi ? "Mở thẻ này" : "Open this card"}
      </a>
    </section>
  );
}
