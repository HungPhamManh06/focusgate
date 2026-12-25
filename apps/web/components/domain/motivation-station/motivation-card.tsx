"use client";

import { Archive, ExternalLink, Loader2, Pin, PinOff, Play } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  buildMotivationEmbedSrc,
  formatLastViewed,
  formatViewCount,
  kindLabel,
  motivationEmbedIsVertical,
  motivationThumbnail,
  providerLabel,
  type MotivationItem,
} from "@/lib/domain/motivation-station";
import { cn } from "@/lib/utils";

/**
 * One motivation card. Videos play inline in the card (YouTube, TikTok,
 * Facebook, Instagram), one iframe at a time and only after a click so the page
 * stays light; direct image links open a lightbox; uploaded images are resolved
 * to a signed URL from the private bucket on demand. Plain links open the source.
 *
 * Embeds can still be refused by the source (private post, tracking protection),
 * so every playable card keeps a "open source" fallback next to the player.
 */
export function MotivationCardTile({
  item,
  isVi,
  busy = false,
  onPin,
  onArchive,
  onViewed,
}: {
  item: MotivationItem;
  isVi: boolean;
  busy?: boolean;
  onPin?: (item: MotivationItem) => void;
  onArchive?: (item: MotivationItem) => void;
  onViewed?: (item: MotivationItem) => void;
}) {
  const [playing, setPlaying] = useState(false);
  const [lightbox, setLightbox] = useState(false);
  const [uploadUrl, setUploadUrl] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState(false);
  const [thumbBroken, setThumbBroken] = useState(false);
  const viewed = useRef(false);

  const embedSrc = buildMotivationEmbedSrc(item);
  const vertical = motivationEmbedIsVertical(item);
  const thumbnail = motivationThumbnail(item);

  const loadUploadUrl = useCallback(async () => {
    if (!item.storagePath || uploadUrl) return;
    try {
      const response = await fetch("/api/agent/motivation/file", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: item.storagePath }),
      });
      const data = (await response.json()) as { url?: string };
      if (!response.ok || !data.url) throw new Error("no-url");
      setUploadUrl(data.url);
    } catch {
      setUploadError(true);
    }
  }, [item.storagePath, uploadUrl]);

  useEffect(() => {
    if (item.storagePath) void loadUploadUrl();
  }, [item.storagePath, loadUploadUrl]);

  useEffect(() => {
    if (!lightbox) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setLightbox(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lightbox]);

  /** Counts one real open per card (not every play/pause toggle). */
  const countView = useCallback(() => {
    if (viewed.current) return;
    viewed.current = true;
    onViewed?.(item);
  }, [item, onViewed]);

  const open = useCallback(() => {
    if (embedSrc) {
      setPlaying((value) => {
        if (!value) countView();
        return !value;
      });
      return;
    }
    if (item.kind === "image" && (item.url || item.storagePath)) {
      void loadUploadUrl();
      setLightbox(true);
      countView();
      return;
    }
    if (item.url) {
      window.open(item.url, "_blank", "noopener,noreferrer");
      countView();
    }
  }, [countView, embedSrc, item, loadUploadUrl]);

  const imageSrc = item.storagePath ? uploadUrl : thumbnail;

  return (
    <article
      className={cn(
        "group flex flex-col overflow-hidden rounded-xl border bg-surface-2/60 transition-colors",
        item.pinned ? "border-accent/50" : "border-line hover:border-accent/35",
      )}
    >
      <div
        className={cn(
          "relative w-full overflow-hidden bg-[#080b14]",
          vertical ? "h-[420px] max-h-[62vh]" : "aspect-video",
        )}
      >
        {playing && embedSrc ? (
          <iframe
            src={embedSrc}
            title={item.title}
            className="absolute inset-0 h-full w-full border-0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
            loading="lazy"
          />
        ) : (
          <button
            type="button"
            onClick={open}
            className="absolute inset-0 flex items-center justify-center"
            aria-label={isVi ? `Mở ${item.title}` : `Open ${item.title}`}
          >
            {imageSrc && !thumbBroken ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={imageSrc}
                alt={item.title}
                loading="lazy"
                referrerPolicy="no-referrer"
                onError={() => setThumbBroken(true)}
                className="h-full w-full object-cover opacity-90 transition-opacity group-hover:opacity-100"
              />
            ) : (
              <span className="flex flex-col items-center gap-1 text-muted">
                <span className="text-[26px] leading-none">
                  {item.kind === "video" ? "🎬" : item.kind === "image" ? "🖼️" : "🔗"}
                </span>
                <span className="text-[10.5px] font-semibold">{providerLabel(item.provider, isVi)}</span>
              </span>
            )}
            {embedSrc ? (
              <span className="absolute inset-0 flex items-center justify-center bg-black/25 opacity-0 transition-opacity group-hover:opacity-100">
                <span className="flex size-10 items-center justify-center rounded-full bg-accent text-accent-ink">
                  <Play className="size-4" />
                </span>
              </span>
            ) : null}
          </button>
        )}
        {item.pinned ? (
          <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-accent px-1.5 py-0.5 text-[9.5px] font-bold text-accent-ink">
            <Pin className="size-2.5" />
            {isVi ? "Ghim" : "Pinned"}
          </span>
        ) : null}
        {item.storagePath && !uploadUrl && !uploadError ? (
          <span className="absolute inset-0 flex items-center justify-center bg-black/40 text-[10.5px] text-white/80">
            <Loader2 className="mr-1 size-3 animate-spin" />
            {isVi ? "Đang tải ảnh…" : "Loading image…"}
          </span>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col gap-1.5 p-2.5">
        <h4 className="line-clamp-2 text-[12.5px] font-semibold leading-snug text-ink">{item.title}</h4>
        {item.note ? (
          <p className="line-clamp-2 text-[11px] leading-relaxed text-ink-soft">{item.note}</p>
        ) : null}
        <div className="flex flex-wrap items-center gap-1 text-[10px] text-muted">
          <span className="rounded-full border border-line bg-surface px-1.5 py-0.5 font-semibold">
            {providerLabel(item.provider, isVi)}
          </span>
          <span className="rounded-full border border-line bg-surface px-1.5 py-0.5">
            {kindLabel(item.kind, isVi)}
          </span>
          {item.tags.slice(0, 3).map((tag) => (
            <span key={tag} className="rounded-full bg-accent/10 px-1.5 py-0.5 font-medium text-accent">
              #{tag}
            </span>
          ))}
        </div>
        <p className="text-[10px] text-muted">
          {formatViewCount(item.viewCount, isVi)} · {formatLastViewed(item.lastViewedAtMs, Date.now(), isVi)}
        </p>

        {playing && embedSrc && item.provider !== "youtube" ? (
          <p className="text-[10px] leading-relaxed text-muted">
            {isVi ? "Không phát được? " : "Player blocked? "}
            <a
              href={item.url ?? "#"}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-accent underline decoration-dotted"
            >
              {isVi ? "Mở trên " : "Open on "}
              {providerLabel(item.provider, isVi)}
            </a>
          </p>
        ) : null}

        <div className="mt-auto flex items-center gap-1 pt-1">
          <button
            type="button"
            onClick={open}
            className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-accent/40 bg-accent/15 px-2 py-1 text-[11px] font-semibold text-accent transition-colors hover:bg-accent/25"
          >
            {embedSrc
              ? playing
                ? isVi
                  ? "Dừng"
                  : "Stop"
                : isVi
                  ? "Phát"
                  : "Play"
              : item.kind === "image"
                ? isVi
                  ? "Xem ảnh"
                  : "View image"
                : isVi
                  ? "Mở"
                  : "Open"}
          </button>
          {onPin ? (
            <button
              type="button"
              onClick={() => onPin(item)}
              disabled={busy}
              title={item.pinned ? (isVi ? "Bỏ ghim" : "Unpin") : isVi ? "Ghim" : "Pin"}
              className="inline-flex size-7 items-center justify-center rounded-lg border border-line bg-surface text-ink-soft transition-colors hover:border-accent/40 hover:text-accent disabled:opacity-50"
            >
              {item.pinned ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}
            </button>
          ) : null}
          {item.url ? (
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              title={isVi ? "Mở link gốc" : "Open source"}
              className="inline-flex size-7 items-center justify-center rounded-lg border border-line bg-surface text-ink-soft transition-colors hover:border-accent/40 hover:text-accent"
            >
              <ExternalLink className="size-3.5" />
            </a>
          ) : null}
          {onArchive ? (
            <button
              type="button"
              onClick={() => onArchive(item)}
              disabled={busy}
              title={isVi ? "Ẩn thẻ" : "Hide card"}
              className="inline-flex size-7 items-center justify-center rounded-lg border border-line bg-surface text-ink-soft transition-colors hover:border-danger/40 hover:text-danger disabled:opacity-50"
            >
              <Archive className="size-3.5" />
            </button>
          ) : null}
        </div>
      </div>

      {lightbox ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={item.title}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/85 p-4"
          onClick={() => setLightbox(false)}
        >
          <div className="max-h-full max-w-3xl overflow-auto" onClick={(event) => event.stopPropagation()}>
            {imageSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={imageSrc} alt={item.title} className="max-h-[80dvh] w-auto rounded-xl object-contain" />
            ) : (
              <p className="text-[12.5px] text-white/80">
                {isVi ? "Không tải được ảnh — thử mở link gốc." : "Image failed to load — try the source link."}
              </p>
            )}
            <p className="mt-2 text-center text-[11px] text-white/70">
              {isVi ? "Bấm ra ngoài để đóng" : "Tap outside to close"}
            </p>
          </div>
        </div>
      ) : null}
    </article>
  );
}
