"use client";

import { Dices, Flame, Loader2, Plus, Search, Sparkles } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  motivationArchiveAction,
  motivationLoadAction,
  motivationPinAction,
  motivationRandomAction,
  motivationViewedAction,
} from "@/lib/actions/motivation";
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
 * Full library at `/motivation`: search, filters, the whole grid, and the same
 * cards as the room tab (so a video opened here plays inline too).
 */
export function MotivationLibraryClient({
  isVi,
  initial,
}: {
  isVi: boolean;
  initial: MotivationSnapshot | null;
}) {
  const [snapshot, setSnapshot] = useState<MotivationSnapshot | null>(initial);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [kindFilter, setKindFilter] = useState<MotivationKind | null>(null);
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [randomItem, setRandomItem] = useState<MotivationItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const firstRun = useRef(true);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  const load = useCallback(async () => {
    setLoading(true);
    const result = await motivationLoadAction({
      kind: kindFilter,
      tag: tagFilter,
      query: debounced || null,
    });
    if (result.ok) {
      setSnapshot(result.snapshot);
      setError(null);
    } else {
      setError(result.error);
    }
    setLoading(false);
  }, [kindFilter, tagFilter, debounced]);

  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    void load();
  }, [load]);

  const items = snapshot?.items ?? [];
  const stats = snapshot?.stats;
  const tags = stats?.tags.slice(0, 14) ?? [];

  async function pin(item: MotivationItem) {
    setBusyId(item.id);
    try {
      const result = await motivationPinAction(item.id, !item.pinned);
      if (result.ok && result.snapshot) setSnapshot(result.snapshot);
    } finally {
      setBusyId(null);
    }
  }

  async function archive(item: MotivationItem) {
    setBusyId(item.id);
    try {
      const result = await motivationArchiveAction(item.id, true);
      if (result.ok && result.snapshot) setSnapshot(result.snapshot);
    } finally {
      setBusyId(null);
    }
  }

  async function viewed(item: MotivationItem) {
    const result = await motivationViewedAction(item.id);
    if (result.ok && result.snapshot) setSnapshot(result.snapshot);
  }

  async function draw() {
    const result = await motivationRandomAction(kindFilter);
    if (result.ok) setRandomItem(result.item);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface-2/50 px-4 py-3">
        <div>
          <p className="inline-flex items-center gap-1.5 text-[13px] font-bold text-ink">
            <Flame className="size-4 text-accent" />
            {isVi ? "Bảng cảm hứng của bạn" : "Your inspiration board"}
          </p>
          <p className="mt-0.5 text-[11px] text-muted">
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
            onClick={() => void draw()}
            className="inline-flex items-center gap-1 rounded-full border border-amber-400/50 bg-amber-500/15 px-3 py-1.5 text-[11px] font-bold text-amber-300 transition-colors hover:bg-amber-500/25"
          >
            <Dices className="size-3.5" />
            {isVi ? "Liều động lực" : "Draw a card"}
          </button>
          <button
            type="button"
            onClick={() => setFormOpen((value) => !value)}
            className="inline-flex items-center gap-1 rounded-full bg-accent px-3 py-1.5 text-[11px] font-bold text-accent-ink transition-opacity hover:opacity-95 active:scale-95"
          >
            <Plus className="size-3.5" />
            {isVi ? "Thêm thẻ" : "Add card"}
          </button>
        </div>
      </div>

      {formOpen ? (
        <MotivationAddForm
          isVi={isVi}
          onSaved={(next) => {
            setSnapshot(next);
            setFormOpen(false);
          }}
          onCancel={() => setFormOpen(false)}
        />
      ) : null}

      <div className="flex flex-wrap items-center gap-1.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={isVi ? "Tìm tiêu đề hoặc ghi chú…" : "Search titles or notes…"}
            className="w-52 rounded-lg border border-line bg-surface py-1.5 pl-7 pr-2 text-[11.5px] text-ink outline-none placeholder:text-muted/70 focus:border-accent/60 sm:w-64"
          />
        </div>
        <button
          type="button"
          onClick={() => {
            setKindFilter(null);
            setTagFilter(null);
          }}
          className={cn(
            "rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors",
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
              "rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors",
              kindFilter === kind
                ? "border-accent bg-accent text-accent-ink"
                : "border-line bg-surface text-ink-soft hover:border-accent/40",
            )}
          >
            {kindLabel(kind, isVi)}
          </button>
        ))}
        {tags.map((tag) => (
          <button
            key={tag}
            type="button"
            onClick={() => setTagFilter((current) => (current === tag ? null : tag))}
            className={cn(
              "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
              tagFilter === tag
                ? "border-accent bg-accent/20 text-accent"
                : "border-line/70 bg-surface/60 text-muted hover:text-ink-soft",
            )}
          >
            #{tag}
          </button>
        ))}
        {loading ? <Loader2 className="size-3.5 animate-spin text-muted" /> : null}
      </div>

      {error ? <p className="text-[11.5px] font-medium text-danger">{error}</p> : null}

      {randomItem ? (
        <div className="rounded-2xl border border-amber-400/40 bg-amber-500/10 p-3">
          <p className="mb-2 inline-flex items-center gap-1 text-[10.5px] font-bold uppercase tracking-wide text-amber-300">
            <Sparkles className="size-3" />
            {isVi ? "Thẻ bốc được" : "Card drawn"}
          </p>
          <div className="max-w-sm">
            <MotivationCardTile item={randomItem} isVi={isVi} onViewed={(entry) => void viewed(entry)} />
          </div>
        </div>
      ) : null}

      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-surface-2/40 px-5 py-10 text-center">
          <p className="text-[28px] leading-none">🔥</p>
          <p className="mt-2 text-[13px] font-semibold text-ink">
            {isVi ? "Chưa có thẻ động lực nào" : "No motivation cards yet"}
          </p>
          <p className="mx-auto mt-1 max-w-sm text-[11.5px] leading-relaxed text-muted">
            {isVi
              ? "Dán link YouTube, TikTok, Facebook, Instagram hoặc ảnh truyền cảm hứng — kèm một câu vì sao nó quan trọng với bạn."
              : "Paste a YouTube, TikTok, Facebook, Instagram or image link — plus one line about why it matters to you."}
          </p>
        </div>
      ) : (
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {items.map((item) => (
            <MotivationCardTile
              key={item.id}
              item={item}
              isVi={isVi}
              busy={busyId === item.id}
              onPin={(entry) => void pin(entry)}
              onArchive={(entry) => void archive(entry)}
              onViewed={(entry) => void viewed(entry)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
