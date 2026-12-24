"use client";

import {
  BookOpen,
  Dumbbell,
  Eye,
  EyeOff,
  History,
  Link2,
  Moon,
  Music,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Square,
  Star,
  Tag,
  Trash2,
  Volume2,
  VolumeX,
  type LucideIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  CURATED_LOFI_PRESETS,
  type RoomMusicMood,
} from "@/lib/domain/room-music-history";
import { useRoomMusic } from "@/components/shell/room-music-provider";
import { describeYouTubeError } from "@/lib/domain/room-music-embed";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

type HistoryFilter = "all" | "pinned" | RoomMusicMood;

const MOOD_BADGES: Record<RoomMusicMood, { icon: LucideIcon; vi: string; en: string }> = {
  study: { icon: BookOpen, vi: "Học bài", en: "Study" },
  gym: { icon: Dumbbell, vi: "Tập Gym", en: "Gym" },
  chill: { icon: Moon, vi: "Chill", en: "Chill" },
};

export function RoomMusicPlayer({
  visible,
  isVi,
}: {
  visible: boolean;
  isVi: boolean;
}) {
  const toast = useToast();
  const {
    history,
    activeTrack,
    isPlaying,
    buffering,
    playbackError,
    prefs,
    showVideo,
    loadingUrl,
    playFromUrl,
    playTrack,
    togglePlayPause,
    playNext,
    playPrev,
    stop,
    setVolume,
    toggleMute,
    cycleLoopMode,
    toggleShuffle,
    setShowVideo,
    togglePin,
    updateMood,
    removeTrack,
  } = useRoomMusic();

  const [urlInput, setUrlInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [filter, setFilter] = useState<HistoryFilter>("all");

  const filteredHistory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return history.filter((t) => {
      if (filter === "pinned" && !t.pinned) return false;
      if (filter !== "all" && filter !== "pinned" && t.mood !== filter) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        (t.author ?? "").toLowerCase().includes(q) ||
        t.videoId.toLowerCase().includes(q)
      );
    });
  }, [history, searchQuery, filter]);

  if (!visible) return null;

  const filterChips: Array<{ id: HistoryFilter; label: string; icon?: LucideIcon }> = [
    { id: "all", label: isVi ? "Tất cả" : "All" },
    { id: "pinned", label: isVi ? "Ghim" : "Pinned", icon: Star },
    { id: "study", label: isVi ? "Học bài" : "Study", icon: BookOpen },
    { id: "gym", label: isVi ? "Gym" : "Gym", icon: Dumbbell },
    { id: "chill", label: isVi ? "Chill" : "Chill", icon: Moon },
  ];

  async function handleSubmitUrl(e: React.FormEvent) {
    e.preventDefault();
    const res = await playFromUrl(urlInput);
    if (!res.ok) {
      toast.push(
        "error",
        isVi
          ? "Link YouTube chưa hợp lệ. Hãy dán link bài hát hoặc playlist YouTube!"
          : "Invalid YouTube URL. Paste any YouTube video or playlist link!",
      );
      return;
    }
    setUrlInput("");
  }

  function cycleTrackMood(videoId: string, current: RoomMusicMood | undefined) {
    const order: Array<RoomMusicMood | undefined> = ["study", "gym", "chill", undefined];
    const next = order[(order.indexOf(current) + 1) % order.length];
    updateMood(videoId, next);
  }

  return (
    <div className="space-y-3 rounded-2xl border border-line/80 bg-surface-2/45 p-4">
      {/* Paste YouTube URL or Playlist Bar */}
      <form onSubmit={(e) => void handleSubmitUrl(e)} className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Link2 className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted" />
          <input
            type="text"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder={
              isVi
                ? "Dán link bài hát hoặc Playlist YouTube (nhạc phát xuyên mọi trang)..."
                : "Paste any YouTube video or playlist URL (plays across all pages)..."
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

      {/* Spotify-Style Active Player Bar */}
      {activeTrack ? (
        <div className="space-y-3 rounded-xl border border-accent/40 bg-surface/85 p-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activeTrack.thumbnailUrl}
                alt={activeTrack.title}
                className="size-11 shrink-0 rounded-lg border border-line/70 object-cover"
              />
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 truncate text-[12.5px] font-bold text-ink">
                  <Music
                    className={cn(
                      "size-3.5 shrink-0 text-accent",
                      isPlaying && "animate-pulse",
                    )}
                  />
                  <span className="truncate">{activeTrack.title}</span>
                </p>
                <p className="text-[11px] text-muted">
                  {activeTrack.author ? `${activeTrack.author} · ` : ""}
                  {buffering
                    ? isVi
                      ? "Đang tải từ YouTube…"
                      : "Loading from YouTube…"
                    : isPlaying
                      ? isVi
                        ? "Đang phát xuyên trang qua loa 3D"
                        : "Playing globally through 3D speaker"
                      : isVi
                        ? "Đã tạm dừng (giữ nguyên vị trí)"
                        : "Paused (position preserved)"}
                </p>
                {/* A buffer is normal; a refused embed is not. Say which one it is so the
                    music never looks silently "stuck". */}
                {playbackError !== null ? (
                  <p className="mt-0.5 text-[11px] font-semibold text-rose-400">
                    {describeYouTubeError(playbackError, isVi) ??
                      (isVi ? "Trình phát YouTube báo lỗi." : "YouTube player reported an error.")}
                  </p>
                ) : buffering ? (
                  <p className="mt-0.5 text-[11px] font-semibold text-accent">
                    {isVi ? "Đang đệm âm thanh…" : "Buffering audio…"}
                  </p>
                ) : null}
              </div>
            </div>

            {/* Primary Transport Controls: Prev · Pause/Play · Next */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={playPrev}
                title={isVi ? "Bài trước" : "Previous"}
                aria-label="Previous"
                className="flex size-8 items-center justify-center rounded-full border border-line bg-surface-2 text-ink-soft transition-colors hover:border-accent/45 hover:text-ink active:scale-90"
              >
                <SkipBack className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={togglePlayPause}
                title={isPlaying ? (isVi ? "Tạm dừng" : "Pause") : isVi ? "Tiếp tục phát" : "Resume"}
                aria-label={isPlaying ? "Pause" : "Play"}
                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-accent px-3.5 text-[11.5px] font-bold text-accent-ink shadow-sm transition-all hover:opacity-95 active:scale-95"
              >
                {isPlaying ? (
                  <>
                    <Pause className="size-3.5 fill-current" />
                    {isVi ? "Tạm dừng" : "Pause"}
                  </>
                ) : (
                  <>
                    <Play className="size-3.5 fill-current" />
                    {isVi ? "Tiếp tục" : "Resume"}
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={playNext}
                title={isVi ? "Bài tiếp theo" : "Next"}
                aria-label="Next"
                className="flex size-8 items-center justify-center rounded-full border border-line bg-surface-2 text-ink-soft transition-colors hover:border-accent/45 hover:text-ink active:scale-90"
              >
                <SkipForward className="size-3.5" />
              </button>
            </div>
          </div>

          {/* Secondary Row: Volume Slider + Shuffle + Loop Mode + Video Toggle + Stop */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-2.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={prefs.muted ? "Unmute" : "Mute"}
                className="rounded-lg p-1 text-ink-soft hover:bg-surface-2 hover:text-ink"
              >
                {prefs.muted || prefs.volume === 0 ? (
                  <VolumeX className="size-4 text-rose-400" />
                ) : (
                  <Volume2 className="size-4 text-accent" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={100}
                value={prefs.muted ? 0 : prefs.volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                aria-label={isVi ? "Âm lượng nhạc" : "Music volume"}
                className="h-1.5 w-24 cursor-pointer accent-accent sm:w-28"
              />
              <span className="w-8 font-mono text-[11px] font-semibold text-muted tabular-nums">
                {prefs.muted ? "0%" : `${prefs.volume}%`}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={toggleShuffle}
                title={isVi ? "Phát ngẫu nhiên" : "Shuffle"}
                aria-label={isVi ? "Phát ngẫu nhiên" : "Shuffle"}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors",
                  prefs.shuffle
                    ? "border-accent bg-accent-soft/60 text-accent"
                    : "border-line bg-surface-2 text-muted hover:text-ink",
                )}
              >
                <Shuffle className="size-3" aria-hidden="true" />
                {isVi ? "Trộn" : "Shuffle"}
              </button>
              <button
                type="button"
                onClick={cycleLoopMode}
                title={isVi ? "Chế độ lặp" : "Loop mode"}
                aria-label={isVi ? "Chế độ lặp" : "Loop mode"}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors",
                  prefs.loopMode !== "off"
                    ? "border-accent bg-accent-soft/60 text-accent"
                    : "border-line bg-surface-2 text-muted hover:text-ink",
                )}
              >
                {prefs.loopMode === "one" ? (
                  <Repeat1 className="size-3" aria-hidden="true" />
                ) : (
                  <Repeat className="size-3" aria-hidden="true" />
                )}
                {prefs.loopMode === "one"
                  ? isVi
                    ? "Lặp 1 bài"
                    : "Loop 1"
                  : prefs.loopMode === "all"
                    ? isVi
                      ? "Lặp DS"
                      : "Loop All"
                    : isVi
                      ? "Không lặp"
                      : "No Loop"}
              </button>
              <button
                type="button"
                onClick={() => setShowVideo(!showVideo)}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors",
                  showVideo
                    ? "border-accent bg-accent-soft/60 text-accent"
                    : "border-line bg-surface-2 text-ink-soft hover:text-ink",
                )}
              >
                {showVideo ? <EyeOff className="size-3" /> : <Eye className="size-3" />}
                {showVideo ? (isVi ? "Ẩn video" : "Hide") : isVi ? "Video nổi" : "Video"}
              </button>
              <button
                type="button"
                onClick={stop}
                className="inline-flex items-center gap-1 rounded-full border border-rose-400/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/25"
              >
                <Square className="size-2.5 fill-current" />
                {isVi ? "Tắt hẳn" : "Stop"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Listening History + Mood Filter Chips */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 flex items-center gap-1.5 text-[12px] font-bold text-ink">
              <History className="size-3.5 text-accent" />
              {isVi ? `Lịch sử (${history.length})` : `History (${history.length})`}
            </span>
            {filterChips.map((chip) => {
              const ChipIcon = chip.icon;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setFilter(chip.id)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold transition-colors",
                    filter === chip.id
                      ? "border-accent bg-accent text-accent-ink"
                      : "border-line bg-surface text-muted hover:text-ink",
                  )}
                >
                  {ChipIcon ? <ChipIcon className="size-3" aria-hidden="true" /> : null}
                  {chip.label}
                </button>
              );
            })}
          </div>

          {history.length > 2 ? (
            <div className="relative w-full sm:w-48">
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
          <div className="grid max-h-[230px] gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
            {filteredHistory.map((track) => {
              const isCurrent = activeTrack?.videoId === track.videoId;
              const moodMeta = track.mood ? MOOD_BADGES[track.mood] : null;
              const MoodIcon = moodMeta?.icon;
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
                    onClick={() => (isCurrent ? togglePlayPause() : playTrack(track))}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={track.thumbnailUrl}
                      alt={track.title}
                      className="size-9 shrink-0 rounded-lg border border-line/60 object-cover"
                    />
                    <div className="min-w-0">
                      <p className="flex items-center gap-1 truncate text-[11.5px] font-semibold text-ink">
                        {isCurrent && isPlaying ? (
                          <Play className="size-2.5 shrink-0 fill-current text-accent" aria-hidden="true" />
                        ) : null}
                        <span className="truncate">{track.title}</span>
                      </p>
                      <p className="text-[11px] text-muted">
                        {track.author ? `${track.author} · ` : ""}
                        {isVi ? `×${track.playCount}` : `×${track.playCount}`}
                      </p>
                    </div>
                  </button>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => cycleTrackMood(track.videoId, track.mood)}
                      title={isVi ? "Đổi Mood (Học bài / Gym / Chill)" : "Cycle Mood Tag"}
                      aria-label={isVi ? "Đổi nhãn cảm xúc" : "Cycle mood tag"}
                      className="inline-flex items-center justify-center rounded-lg border border-line/70 bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium text-ink-soft hover:border-accent/50"
                    >
                      {MoodIcon ? (
                        <MoodIcon className="size-3.5" aria-hidden="true" />
                      ) : (
                        <Tag className="size-3.5" aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => togglePin(track.videoId)}
                      title={track.pinned ? (isVi ? "Bỏ ghim" : "Unpin") : isVi ? "Ghim yêu thích" : "Pin favorite"}
                      aria-label={track.pinned ? (isVi ? "Bỏ ghim" : "Unpin") : isVi ? "Ghim yêu thích" : "Pin favorite"}
                      className={cn(
                        "rounded-lg p-1 transition-colors",
                        track.pinned ? "text-amber-400" : "text-muted hover:text-amber-300",
                      )}
                    >
                      <Star className={cn("size-3.5", track.pinned && "fill-current")} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeTrack(track.videoId)}
                      title={isVi ? "Xoá khỏi lịch sử" : "Remove from history"}
                      aria-label={isVi ? "Xoá khỏi lịch sử" : "Remove from history"}
                      className="rounded-lg p-1 text-muted transition-colors hover:text-rose-400"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-[11.5px] text-muted">
            {searchQuery.trim() || filter !== "all"
              ? isVi
                ? "Không có bài nào khớp bộ lọc hiện tại."
                : "No tracks match the current filter."
              : isVi
                ? "Chưa có bài nào trong lịch sử. Dán link YouTube ở trên hoặc chọn nhanh 1 đài Lofi bên dưới!"
                : "No history yet. Paste a YouTube link above or pick a quick Lofi station below!"}
          </p>
        )}
      </div>

      {/* Quick Curated Lofi Starters */}
      <div className="flex flex-wrap items-center gap-1.5 border-t border-line/60 pt-2.5">
        <span className="text-[11px] font-semibold text-muted">
          {isVi ? "Nghe nhanh:" : "Quick Lofi:"}
        </span>
        {CURATED_LOFI_PRESETS.map((preset) => (
          <button
            key={preset.videoId}
            type="button"
            onClick={() => playTrack(preset)}
            className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-ink-soft transition-all hover:border-accent/50 hover:text-ink active:scale-95"
          >
            <Play className="size-2.5 fill-current text-accent" />
            <span className="max-w-[160px] truncate">{preset.title}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
