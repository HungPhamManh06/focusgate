"use client";

import {
  Eye,
  EyeOff,
  History,
  Link2,
  Music,
  Play,
  Repeat,
  Search,
  Square,
  Star,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  CURATED_LOFI_PRESETS,
  emitRoomMusicState,
  loadRoomMusicHistory,
  parseYouTubeUrl,
  removeTrackFromHistory,
  saveRoomMusicHistory,
  togglePinTrack,
  upsertTrackHistory,
  type RoomMusicTrack,
} from "@/lib/domain/room-music-history";
import { playTabSwitchSfx } from "@/lib/domain/gate-sfx";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

async function fetchYouTubeOembedMeta(
  normalizedUrl: string,
): Promise<{ title?: string; author?: string }> {
  try {
    const endpoint = `https://www.youtube.com/oembed?url=${encodeURIComponent(normalizedUrl)}&format=json`;
    const res = await fetch(endpoint);
    if (!res.ok) return {};
    const data = (await res.json()) as { title?: string; author_name?: string };
    return {
      title: typeof data.title === "string" ? data.title.trim() : undefined,
      author: typeof data.author_name === "string" ? data.author_name.trim() : undefined,
    };
  } catch {
    return {};
  }
}

export function RoomMusicPlayer({
  visible,
  isVi,
}: {
  visible: boolean;
  isVi: boolean;
}) {
  const toast = useToast();
  const [urlInput, setUrlInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [history, setHistory] = useState<RoomMusicTrack[]>([]);
  const [activeTrack, setActiveTrack] = useState<RoomMusicTrack | null>(null);
  const [loopEnabled, setLoopEnabled] = useState(true);
  const [showVideo, setShowVideo] = useState(false);
  const [loadingUrl, setLoadingUrl] = useState(false);

  useEffect(() => {
    setHistory(loadRoomMusicHistory());
  }, []);

  useEffect(() => {
    emitRoomMusicState({
      playing: Boolean(activeTrack),
      title: activeTrack?.title ?? null,
    });
  }, [activeTrack]);

  const filteredHistory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return history;
    return history.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        (t.author ?? "").toLowerCase().includes(q) ||
        t.videoId.toLowerCase().includes(q),
    );
  }, [history, searchQuery]);

  async function playFromUrlInput(e: React.FormEvent) {
    e.preventDefault();
    const parsed = parseYouTubeUrl(urlInput);
    if (!parsed) {
      toast.push(
        "error",
        isVi
          ? "Link YouTube chưa hợp lệ. Hãy dán link dạng youtube.com/watch?v=... hoặc youtu.be/..."
          : "Invalid YouTube link. Paste a youtube.com/watch?v=... or youtu.be/... URL.",
      );
      return;
    }

    setLoadingUrl(true);
    playTabSwitchSfx();
    const existing = history.find((t) => t.videoId === parsed.videoId);
    const meta = existing?.title ? { title: existing.title, author: existing.author } : await fetchYouTubeOembedMeta(parsed.normalizedUrl);
    const nextHistory = upsertTrackHistory(history, {
      videoId: parsed.videoId,
      title: meta.title || `YouTube (${parsed.videoId})`,
      author: meta.author,
      thumbnailUrl: parsed.thumbnailUrl,
      url: parsed.normalizedUrl,
    });
    saveRoomMusicHistory(nextHistory);
    setHistory(nextHistory);
    const playing = nextHistory.find((t) => t.videoId === parsed.videoId) ?? null;
    setActiveTrack(playing);
    setUrlInput("");
    setLoadingUrl(false);
  }

  function playTrack(track: Omit<RoomMusicTrack, "lastPlayedAtMs" | "playCount">) {
    playTabSwitchSfx();
    const nextHistory = upsertTrackHistory(history, track);
    saveRoomMusicHistory(nextHistory);
    setHistory(nextHistory);
    const playing = nextHistory.find((t) => t.videoId === track.videoId) ?? null;
    setActiveTrack(playing);
  }

  function handleTogglePin(videoId: string) {
    playTabSwitchSfx();
    const next = togglePinTrack(history, videoId);
    saveRoomMusicHistory(next);
    setHistory(next);
  }

  function handleDelete(videoId: string) {
    playTabSwitchSfx();
    const next = removeTrackFromHistory(history, videoId);
    saveRoomMusicHistory(next);
    setHistory(next);
  }

  const embedSrc = activeTrack
    ? `https://www.youtube.com/embed/${activeTrack.videoId}?autoplay=1&rel=0&modestbranding=1${
        loopEnabled ? `&loop=1&playlist=${activeTrack.videoId}` : ""
      }`
    : null;

  return (
    <div className={cn("space-y-3 rounded-2xl border border-line/80 bg-surface-2/45 p-4", !visible && "hidden")}>
      {/* Paste YouTube URL Bar */}
      <form onSubmit={(e) => void playFromUrlInput(e)} className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Link2 className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted" />
          <input
            type="text"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder={
              isVi
                ? "Dán link nhạc YouTube (youtube.com, youtu.be, music.youtube.com)..."
                : "Paste any YouTube music URL (youtube.com, youtu.be, music.youtube.com)..."
            }
            className="w-full rounded-xl border border-line bg-surface py-2 pr-3 pl-9 text-[12px] text-ink placeholder:text-muted focus:border-accent focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={loadingUrl || !urlInput.trim()}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-[12px] font-bold text-accent-ink transition-all hover:opacity-95 active:scale-95 disabled:opacity-50"
        >
          <Play className="size-3.5 fill-current" />
          {loadingUrl ? (isVi ? "Đang tải..." : "Loading...") : isVi ? "Phát nhạc" : "Play"}
        </button>
      </form>

      {/* Active Now-Playing Bar + Collapsible Embedded YouTube Player */}
      {activeTrack && embedSrc ? (
        <div className="space-y-2 rounded-xl border border-accent/40 bg-surface/85 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activeTrack.thumbnailUrl}
                alt={activeTrack.title}
                className="size-10 shrink-0 rounded-lg border border-line/70 object-cover"
              />
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 truncate text-[12.5px] font-bold text-ink">
                  <Music className="size-3.5 shrink-0 animate-pulse text-accent" />
                  <span className="truncate">{activeTrack.title}</span>
                </p>
                <p className="text-[10.5px] text-muted">
                  {activeTrack.author
                    ? `${activeTrack.author} · `
                    : ""}
                  {isVi ? "Đang phát qua loa 3D trong phòng" : "Playing through 3D room speaker"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setLoopEnabled((v) => !v)}
                title={isVi ? "Lặp lại bài này" : "Loop track"}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors",
                  loopEnabled
                    ? "border-accent bg-accent-soft/60 text-accent"
                    : "border-line bg-surface-2 text-muted hover:text-ink",
                )}
              >
                <Repeat className="size-3" />
                {isVi ? "Lặp" : "Loop"}
              </button>
              <button
                type="button"
                onClick={() => setShowVideo((v) => !v)}
                className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[11px] font-semibold text-ink-soft hover:text-ink"
              >
                {showVideo ? <EyeOff className="size-3" /> : <Eye className="size-3" />}
                {showVideo ? (isVi ? "Ẩn video" : "Hide video") : isVi ? "Hiện video" : "Video"}
              </button>
              <button
                type="button"
                onClick={() => setActiveTrack(null)}
                className="inline-flex items-center gap-1 rounded-full border border-rose-400/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/25"
              >
                <Square className="size-3 fill-current" />
                {isVi ? "Dừng" : "Stop"}
              </button>
            </div>
          </div>

          {/* Keep iframe mounted even when video is hidden so audio continues smoothly! */}
          <div
            className={cn(
              "overflow-hidden rounded-xl border border-line/70 transition-all",
              showVideo ? "h-[210px] w-full" : "h-0 w-0 border-0 opacity-0",
            )}
          >
            <iframe
              key={`${activeTrack.videoId}-${loopEnabled ? "loop" : "once"}`}
              src={embedSrc}
              title={activeTrack.title}
              allow="autoplay; encrypted-media; picture-in-picture"
              allowFullScreen
              className="h-full w-full"
            />
          </div>
        </div>
      ) : null}

      {/* Listening History Section */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-[12px] font-bold text-ink">
            <History className="size-3.5 text-accent" />
            {isVi
              ? `Lịch sử bài đã nghe (${history.length})`
              : `Listening History (${history.length})`}
          </p>
          {history.length > 3 ? (
            <div className="relative w-full sm:w-52">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3 -translate-y-1/2 text-muted" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isVi ? "Tìm trong lịch sử..." : "Search history..."}
                className="w-full rounded-full border border-line bg-surface py-1 pr-3 pl-7 text-[11px] text-ink placeholder:text-muted focus:border-accent focus:outline-none"
              />
            </div>
          ) : null}
        </div>

        {filteredHistory.length > 0 ? (
          <div className="grid max-h-[220px] gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
            {filteredHistory.map((track) => {
              const isCurrent = activeTrack?.videoId === track.videoId;
              return (
                <div
                  key={track.videoId}
                  className={cn(
                    "group flex items-center justify-between gap-2 rounded-xl border p-2 transition-all",
                    isCurrent
                      ? "border-accent bg-accent-soft/50"
                      : "border-line/75 bg-surface/80 hover:border-accent/45",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => playTrack(track)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={track.thumbnailUrl}
                      alt={track.title}
                      className="size-9 shrink-0 rounded-lg border border-line/60 object-cover"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-[11.5px] font-semibold text-ink">
                        {track.title}
                      </p>
                      <p className="text-[10px] text-muted">
                        {track.author ? `${track.author} · ` : ""}
                        {isVi ? `Đã nghe ×${track.playCount}` : `Played ×${track.playCount}`}
                      </p>
                    </div>
                  </button>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleTogglePin(track.videoId)}
                      title={track.pinned ? (isVi ? "Bỏ ghim" : "Unpin") : isVi ? "Ghim yêu thích" : "Pin favorite"}
                      className={cn(
                        "rounded-lg p-1 transition-colors",
                        track.pinned ? "text-amber-400" : "text-muted hover:text-amber-300",
                      )}
                    >
                      <Star className={cn("size-3.5", track.pinned && "fill-current")} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(track.videoId)}
                      title={isVi ? "Xoá khỏi lịch sử" : "Remove from history"}
                      className="rounded-lg p-1 text-muted transition-colors hover:text-rose-400"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-[11.5px] text-muted">
            {searchQuery.trim()
              ? isVi
                ? "Không tìm thấy bài nào khớp từ khoá."
                : "No matching tracks in history."
              : isVi
                ? "Chưa có bài nào trong lịch sử. Dán link YouTube ở trên hoặc chọn nhanh 1 đài Lofi bên dưới!"
                : "No history yet. Paste a YouTube link above or pick a quick Lofi station below!"}
          </p>
        )}
      </div>

      {/* Quick Curated Lofi Starters */}
      <div className="flex flex-wrap items-center gap-1.5 border-t border-line/60 pt-2.5">
        <span className="text-[10.5px] font-semibold text-muted">
          {isVi ? "Nghe nhanh:" : "Quick Lofi:"}
        </span>
        {CURATED_LOFI_PRESETS.map((preset) => (
          <button
            key={preset.videoId}
            type="button"
            onClick={() => playTrack(preset)}
            className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-1 text-[10.5px] font-medium text-ink-soft transition-all hover:border-accent/50 hover:text-ink active:scale-95"
          >
            <Play className="size-2.5 fill-current text-accent" />
            <span className="max-w-[160px] truncate">{preset.title}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
