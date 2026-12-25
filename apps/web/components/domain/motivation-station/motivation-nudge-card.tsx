"use client";

import { ExternalLink, Flame, Loader2, RefreshCw, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { motivationNudgeAction, motivationRandomAction, motivationViewedAction } from "@/lib/actions/motivation";
import {
  dayKeyFor,
  motivationThumbnail,
  providerLabel,
  type MotivationItem,
} from "@/lib/domain/motivation-station";

const DISMISS_KEY = "focusgate:motivation-nudge-dismissed:v1";

/**
 * One card a day when the room opens.
 *
 * The card itself comes from `rpc_motivation_nudge()` (so desktop and phone agree),
 * while "hide today" is a local preference: it must never burn the server's daily
 * card, or the user would lose it for the rest of the day on every device.
 */
export function MotivationNudgeCard({ isVi }: { isVi: boolean }) {
  const [item, setItem] = useState<MotivationItem | null>(null);
  const [dismissed, setDismissed] = useState(true);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const today = dayKeyFor(new Date());
    let hidden = false;
    try {
      hidden = window.localStorage.getItem(DISMISS_KEY) === today;
    } catch {
      hidden = false;
    }
    setDismissed(hidden);
    if (hidden) {
      setLoaded(true);
      return;
    }

    void (async () => {
      const result = await motivationNudgeAction();
      if (cancelled) return;
      if (result.ok && result.nudge.item) setItem(result.nudge.item);
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const hideToday = useCallback(() => {
    try {
      window.localStorage.setItem(DISMISS_KEY, dayKeyFor(new Date()));
    } catch {
      /* storage disabled: just hide for this render */
    }
    setDismissed(true);
  }, []);

  async function anotherCard() {
    setBusy(true);
    try {
      const result = await motivationRandomAction(null);
      if (result.ok && result.item) {
        setItem(result.item);
      } else if (result.ok) {
        setItem(null);
      }
    } finally {
      setBusy(false);
    }
  }

  function openItem(entry: MotivationItem) {
    if (entry.url) window.open(entry.url, "_blank", "noopener,noreferrer");
    void motivationViewedAction(entry.id);
  }

  if (!loaded || dismissed || !item) return null;

  const thumbnail = motivationThumbnail(item);

  return (
    <div className="mb-2.5 flex items-center gap-2.5 rounded-xl border border-accent/35 bg-gradient-to-r from-accent/15 via-accent/8 to-transparent p-2.5">
      {thumbnail ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={thumbnail}
          alt=""
          referrerPolicy="no-referrer"
          className="size-12 shrink-0 rounded-lg object-cover"
        />
      ) : (
        <span className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-surface text-[18px]">
          🔥
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.08em] text-accent">
          <Flame className="size-3" />
          {isVi ? "Thẻ động lực hôm nay" : "Today's motivation card"}
        </p>
        <p className="truncate text-[12px] font-semibold text-ink">{item.title}</p>
        <p className="truncate text-[10.5px] text-muted">
          {providerLabel(item.provider, isVi)}
          {item.note ? ` · ${item.note}` : ""}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={() => openItem(item)}
          className="inline-flex items-center gap-1 rounded-lg bg-accent px-2 py-1 text-[10.5px] font-bold text-accent-ink transition-opacity hover:opacity-95 active:scale-95"
        >
          <ExternalLink className="size-3" />
          {isVi ? "Xem 30 giây" : "Watch 30s"}
        </button>
        <button
          type="button"
          onClick={() => void anotherCard()}
          disabled={busy}
          title={isVi ? "Đổi thẻ" : "Another card"}
          className="inline-flex size-7 items-center justify-center rounded-lg border border-line bg-surface text-ink-soft transition-colors hover:border-accent/40 hover:text-accent disabled:opacity-50"
        >
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
        </button>
        <button
          type="button"
          onClick={hideToday}
          title={isVi ? "Ẩn hôm nay" : "Hide today"}
          className="inline-flex size-7 items-center justify-center rounded-lg border border-line bg-surface text-muted transition-colors hover:text-ink"
        >
          <X className="size-3.5" />
        </button>
      </div>
    </div>
  );
}
