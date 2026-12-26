"use client";

import Link from "next/link";
import { ArrowUpRight, Dices, Flame, Loader2, Plus, Search, Sparkles } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  motivationArchiveAction,
  motivationLoadAction,
  motivationPinAction,
  motivationRandomAction,
  motivationSetNudgeAction,
  motivationViewedAction,
} from "@/lib/actions/motivation";
import { playTabSwitchSfx } from "@/lib/domain/gate-sfx";
import {
  MOTIVATION_KINDS,
  kindLabel,
  summarizeStation,
  type MotivationItem,
  type MotivationKind,
  type MotivationSnapshot,
} from "@/lib/domain/motivation-station";
import { cn } from "@/lib/utils";
import { MotivationAddForm } from "./motivation-add-form";
import { MotivationCardTile } from "./motivation-card";

/**
 * "Trạm động lực" tab inside the GateBuddy room.
 *
 * The panel is deliberately self-contained: it renders only while the tab is
 * open (so room music keeps playing across tab switches) and every mutation goes
 * through the server actions, which re-read the snapshot from the RPC.
 */
export function MotivationStationPanel({ isVi }: { isVi: boolean }) {
  const [snapshot, setSnapshot] = useState<MotivationSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [kindFilter, setKindFilter] = useState<MotivationKind | null>(null);
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [randomItem, setRandomItem] = useState<MotivationItem | null>(null);
  const [randomBusy, setRandomBusy] = useState(false);
  const [nudgeEnabled, setNudgeEnabled] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  const load = useCallback(async () => {
    const current = ++requestId.current;
    setLoading(true);
    const result = await motivationLoadAction({
      kind: kindFilter,
      tag: tagFilter,
      query: debouncedQuery || null,
    });
    if (current !== requestId.current) return;
    if (result.ok) {
      setSnapshot(result.snapshot);
      setError(null);
    } else {
      setError(result.error);
    }
    setLoading(false);
  }, [kindFilter, tagFilter, debouncedQuery]);

  useEffect(() => {
    void load();
  }, [load]);

  const items = snapshot?.items ?? [];
  const stats = snapshot?.stats;
  const availableTags = useMemo(() => stats?.tags.slice(0, 10) ?? [], [stats]);

  async function withBusy(id: string, run: () => Promise<{ ok: boolean; snapshot?: MotivationSnapshot; error?: string }>) {
    setBusyId(id);
    try {
      const result = await run();
      if (result.ok && result.snapshot) {
        setSnapshot(result.snapshot);
        setRandomItem(null);
      } else if (!result.ok) {
        setError(result.error ?? (isVi ? "Không thực hiện được." : "That did not work."));
      }
    } finally {
      setBusyId(null);
    }
  }

  async function rollDice() {
    setRandomBusy(true);
    try {
      const result = await motivationRandomAction(kindFilter);
      if (result.ok) {
        setRandomItem(result.item);
        if (!result.item) {
          setError(
            isVi
              ? "Chưa có thẻ nào để bốc — dán một link trước nhé."
              : "No cards to draw yet — paste a link first.",
          );
        } else {
          setError(null);
        }
      } else {
        setError(result.error);
      }
    } finally {
      setRandomBusy(false);
    }
  }

  async function handleViewed(item: MotivationItem) {
    const result = await motivationViewedAction(item.id);
    if (result.ok && result.snapshot) setSnapshot(result.snapshot);
  }

  async function toggleNudge() {
    const next = !nudgeEnabled;
    setNudgeEnabled(next);
    const result = await motivationSetNudgeAction(next);
    if (!result.ok) {
      setNudgeEnabled(!next);
      setError(result.error);
    } else if (result.snapshot) {
      setSnapshot(result.snapshot);
    }
  }

  return (
    <section className="space-y-3 rounded-xl border border-line/70 bg-surface-2/35 p-3">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-1.5 text-[12.5px] font-bold text-ink">
            <Flame className="size-4 text-accent" />
            {isVi ? "Trạm động lực" : "Motivation station"}
          </p>
          <p className="mt-0.5 text-[10.5px] text-muted">
            {summarizeStation(
              stats ?? {
                total: 0,
                videos: 0,
                images: 0,
                links: 0,
                pinned: 0,
                views: 0,
                lastViewedAtMs: null,
                tags: [],
              },
              isVi,
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              playTabSwitchSfx();
              void rollDice();
            }}
            disabled={randomBusy}
            className="inline-flex items-center gap-1 rounded-full border border-amber-400/50 bg-amber-500/15 px-2.5 py-1 text-[10.5px] font-bold text-amber-300 transition-colors hover:bg-amber-500/25 disabled:opacity-50"
          >
            {randomBusy ? <Loader2 className="size-3 animate-spin" /> : <Dices className="size-3" />}
            {isVi ? "Liều động lực" : "Draw a card"}
          </button>
          <button
            type="button"
            onClick={() => setFormOpen((value) => !value)}
            className="inline-flex items-center gap-1 rounded-full border border-accent/40 bg-accent/15 px-2.5 py-1 text-[10.5px] font-bold text-accent transition-colors hover:bg-accent/25"
          >
            <Plus className="size-3" />
            {isVi ? "Thêm thẻ" : "Add card"}
          </button>
          <Link
            href="/motivation"
            className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-1 text-[10.5px] font-semibold text-ink-soft transition-colors hover:border-accent/40 hover:text-accent"
          >
            {isVi ? "Thư viện" : "Library"}
            <ArrowUpRight className="size-3" />
          </Link>
        </div>
      </header>

      {formOpen ? (
        <MotivationAddForm
          isVi={isVi}
          onSaved={(next) => {
            setSnapshot(next);
            setFormOpen(false);
            setError(null);
          }}
          onCancel={() => setFormOpen(false)}
        />
      ) : null}

      <div className="flex flex-wrap items-center gap-1.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-1/2 size-3 -translate-y-1/2 text-muted" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={isVi ? "Tìm trong trạm…" : "Search the station…"}
            className="w-40 rounded-lg border border-line bg-surface py-1 pl-6 pr-2 text-[11px] text-ink outline-none placeholder:text-muted/70 focus:border-accent/60 sm:w-52"
          />
        </div>
        <button
          type="button"
          onClick={() => {
            setKindFilter(null);
            setTagFilter(null);
          }}
          className={cn(
            "rounded-full border px-2 py-0.5 text-[10.5px] font-semibold transition-colors",
            kindFilter === null && tagFilter === null
              ? "border-accent bg-accent text-accent-ink"
              : "border-line bg-surface text-ink-soft hover:border-accent/40",
          )}
        >
          {isVi ? "Tất cả" : "All"}
        </button>
        {MOTIVATION_KINDS.map((kind) => (
          <button
            key={kind}
            type="button"
            onClick={() => setKindFilter((current) => (current === kind ? null : kind))}
            className={cn(
              "rounded-full border px-2 py-0.5 text-[10.5px] font-semibold transition-colors",
              kindFilter === kind
                ? "border-accent bg-accent text-accent-ink"
                : "border-line bg-surface text-ink-soft hover:border-accent/40",
            )}
          >
            {kindLabel(kind, isVi)}
          </button>
        ))}
        {availableTags.map((tag) => (
          <button
            key={tag}
            type="button"
            onClick={() => setTagFilter((current) => (current === tag ? null : tag))}
            className={cn(
              "rounded-full border px-2 py-0.5 text-[10.5px] font-medium transition-colors",
              tagFilter === tag
                ? "border-accent bg-accent/20 text-accent"
                : "border-line/70 bg-surface/60 text-muted hover:text-ink-soft",
            )}
          >
            #{tag}
          </button>
        ))}
      </div>

      {randomItem ? (
        <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-2.5">
          <p className="mb-1.5 inline-flex items-center gap-1 text-[10.5px] font-bold uppercase tracking-wide text-amber-300">
            <Sparkles className="size-3" />
            {isVi ? "Thẻ hôm nay bốc được" : "Card drawn for you"}
          </p>
          <MotivationCardTile
            item={randomItem}
            isVi={isVi}
            onViewed={(entry) => void handleViewed(entry)}
          />
        </div>
      ) : null}

      {error ? <p className="text-[11px] font-medium text-danger">{error}</p> : null}

      {loading && !snapshot ? (
        <p className="flex items-center gap-1.5 text-[11px] text-muted">
          <Loader2 className="size-3.5 animate-spin" />
          {isVi ? "Đang tải trạm động lực…" : "Loading the station…"}
        </p>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line/80 bg-surface/40 px-3 py-6 text-center">
          <p className="text-[22px] leading-none">🔥</p>
          <p className="mt-2 text-[12px] font-semibold text-ink">
            {isVi ? "Trạm đang trống" : "The station is empty"}
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-muted">
            {isVi
              ? "Dán link video hoặc ảnh truyền cảm hứng đầu tiên — sau này chỉ cần mở đây là thấy lại."
              : "Paste your first inspiring video or image — later just open this tab to see it again."}
          </p>
        </div>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <MotivationCardTile
              key={item.id}
              item={item}
              isVi={isVi}
              busy={busyId === item.id}
              onPin={(entry) =>
                void withBusy(entry.id, () => motivationPinAction(entry.id, !entry.pinned))
              }
              onArchive={(entry) =>
                void withBusy(entry.id, () => motivationArchiveAction(entry.id, true))
              }
              onViewed={(entry) => void handleViewed(entry)}
            />
          ))}
        </div>
      )}

      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-2">
        <label className="inline-flex items-center gap-1.5 text-[10.5px] text-ink-soft">
          <input
            type="checkbox"
            checked={nudgeEnabled}
            onChange={() => void toggleNudge()}
            className="size-3.5 accent-[var(--accent)]"
          />
          {isVi ? "Nhắc 1 thẻ mỗi ngày khi mở phòng" : "One card a day when the room opens"}
        </label>
        <p className="text-[10px] text-muted">
          {isVi ? "Chỉ mình bạn thấy nội dung này." : "Only you can see this station."}
        </p>
      </footer>
    </section>
  );
}
