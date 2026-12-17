"use client";

import { EyeOff, Pause, Play, SkipBack, SkipForward, X } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  DEFAULT_ROOM_MUSIC_PREFS,
  emitRoomMusicState,
  loadRoomMusicHistory,
  loadRoomMusicPrefs,
  parseYouTubeUrl,
  pickNextTrack,
  pickPrevTrack,
  removeTrackFromHistory,
  saveRoomMusicHistory,
  saveRoomMusicPrefs,
  setTrackMood,
  togglePinTrack,
  upsertTrackHistory,
  type RoomMusicLoopMode,
  type RoomMusicMood,
  type RoomMusicPrefs,
  type RoomMusicTrack,
} from "@/lib/domain/room-music-history";
import { playTabSwitchSfx } from "@/lib/domain/gate-sfx";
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

export interface RoomMusicContextValue {
  history: RoomMusicTrack[];
  activeTrack: RoomMusicTrack | null;
  isPlaying: boolean;
  prefs: RoomMusicPrefs;
  showVideo: boolean;
  loadingUrl: boolean;
  playFromUrl: (rawUrl: string) => Promise<{ ok: boolean }>;
  playTrack: (track: Omit<RoomMusicTrack, "lastPlayedAtMs" | "playCount">) => void;
  togglePlayPause: () => void;
  playNext: () => void;
  playPrev: () => void;
  stop: () => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  cycleLoopMode: () => void;
  toggleShuffle: () => void;
  setShowVideo: (show: boolean) => void;
  togglePin: (videoId: string) => void;
  updateMood: (videoId: string, mood: RoomMusicMood | undefined) => void;
  removeTrack: (videoId: string) => void;
}

const RoomMusicContext = createContext<RoomMusicContextValue | null>(null);

export function useRoomMusic(): RoomMusicContextValue {
  const ctx = useContext(RoomMusicContext);
  if (!ctx) {
    throw new Error("useRoomMusic must be used inside RoomMusicProvider");
  }
  return ctx;
}

export function RoomMusicProvider({ children }: { children: React.ReactNode }) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [history, setHistory] = useState<RoomMusicTrack[]>([]);
  const [activeTrack, setActiveTrack] = useState<RoomMusicTrack | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [prefs, setPrefs] = useState<RoomMusicPrefs>(DEFAULT_ROOM_MUSIC_PREFS);
  const [showVideo, setShowVideo] = useState(false);
  const [loadingUrl, setLoadingUrl] = useState(false);

  const historyRef = useRef(history);
  const activeTrackRef = useRef(activeTrack);
  const prefsRef = useRef(prefs);
  historyRef.current = history;
  activeTrackRef.current = activeTrack;
  prefsRef.current = prefs;

  useEffect(() => {
    setHistory(loadRoomMusicHistory());
    setPrefs(loadRoomMusicPrefs());
  }, []);

  const sendYtCommand = useCallback((func: string, args: unknown[] = []) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(
        JSON.stringify({
          event: "command",
          func,
          args,
        }),
        "*",
      );
    } catch {
      // ignore cross-origin postMessage errors
    }
  }, []);

  // Broadcast live play/pause state to 3D Room Speaker Equalizer & Floating Dock
  useEffect(() => {
    emitRoomMusicState({
      playing: Boolean(activeTrack) && isPlaying,
      title: activeTrack?.title ?? null,
    });
  }, [activeTrack, isPlaying]);

  const playTrack = useCallback(
    (track: Omit<RoomMusicTrack, "lastPlayedAtMs" | "playCount">) => {
      playTabSwitchSfx();
      const nextHistory = upsertTrackHistory(historyRef.current, track);
      saveRoomMusicHistory(nextHistory);
      setHistory(nextHistory);
      const picked = nextHistory.find((t) => t.videoId === track.videoId) ?? null;
      setActiveTrack(picked);
      setIsPlaying(true);
    },
    [],
  );

  const playNext = useCallback(() => {
    const next = pickNextTrack(historyRef.current, activeTrackRef.current?.videoId ?? null, {
      shuffle: prefsRef.current.shuffle,
      loopMode: prefsRef.current.loopMode,
    });
    if (next) {
      playTrack(next);
    } else {
      setIsPlaying(false);
    }
  }, [playTrack]);

  const playPrev = useCallback(() => {
    const prev = pickPrevTrack(historyRef.current, activeTrackRef.current?.videoId ?? null);
    if (prev) playTrack(prev);
  }, [playTrack]);

  // Listen to YouTube IFrame API state changes (Play / Pause / Ended -> auto-next!)
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (typeof event.origin === "string" && !event.origin.includes("youtube.com")) return;
      let data: unknown = event.data;
      if (typeof data === "string") {
        try {
          data = JSON.parse(data);
        } catch {
          return;
        }
      }
      if (!data || typeof data !== "object") return;
      const obj = data as { event?: string; info?: number | { playerState?: number } };
      const stateVal =
        obj.event === "onStateChange" && typeof obj.info === "number"
          ? obj.info
          : obj.event === "infoDelivery" && obj.info && typeof obj.info === "object"
            ? obj.info.playerState
            : undefined;
      if (stateVal === undefined) return;

      if (stateVal === 1) {
        setIsPlaying(true);
      } else if (stateVal === 2) {
        setIsPlaying(false);
      } else if (stateVal === 0) {
        // Track ended!
        if (prefsRef.current.loopMode === "one") {
          sendYtCommand("seekTo", [0, true]);
          sendYtCommand("playVideo");
        } else {
          playNext();
        }
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [playNext, sendYtCommand]);

  const playFromUrl = useCallback(async (rawUrl: string): Promise<{ ok: boolean }> => {
    const parsed = parseYouTubeUrl(rawUrl);
    if (!parsed) return { ok: false };

    setLoadingUrl(true);
    playTabSwitchSfx();
    const existing = historyRef.current.find((t) => t.videoId === parsed.videoId);
    const meta = existing?.title
      ? { title: existing.title, author: existing.author }
      : await fetchYouTubeOembedMeta(parsed.normalizedUrl);

    const nextHistory = upsertTrackHistory(historyRef.current, {
      videoId: parsed.videoId,
      playlistId: parsed.playlistId,
      title:
        meta.title ||
        (parsed.playlistId && parsed.videoId.startsWith("PL_")
          ? `YouTube Playlist (${parsed.playlistId.slice(0, 8)}...)`
          : `YouTube (${parsed.videoId})`),
      author: meta.author,
      thumbnailUrl: parsed.thumbnailUrl,
      url: parsed.normalizedUrl,
    });
    saveRoomMusicHistory(nextHistory);
    setHistory(nextHistory);
    const picked = nextHistory.find((t) => t.videoId === parsed.videoId) ?? null;
    setActiveTrack(picked);
    setIsPlaying(true);
    setLoadingUrl(false);
    return { ok: true };
  }, []);

  const togglePlayPause = useCallback(() => {
    if (!activeTrackRef.current) return;
    playTabSwitchSfx();
    if (isPlaying) {
      sendYtCommand("pauseVideo");
      setIsPlaying(false);
    } else {
      sendYtCommand("playVideo");
      setIsPlaying(true);
    }
  }, [isPlaying, sendYtCommand]);

  const stop = useCallback(() => {
    playTabSwitchSfx();
    sendYtCommand("stopVideo");
    setActiveTrack(null);
    setIsPlaying(false);
    setShowVideo(false);
  }, [sendYtCommand]);

  const setVolume = useCallback(
    (vol: number) => {
      const clamped = Math.max(0, Math.min(100, Math.round(vol)));
      const next: RoomMusicPrefs = {
        ...prefsRef.current,
        volume: clamped,
        muted: clamped === 0,
      };
      setPrefs(next);
      saveRoomMusicPrefs(next);
      sendYtCommand("setVolume", [clamped]);
      if (clamped > 0) sendYtCommand("unMute");
    },
    [sendYtCommand],
  );

  const toggleMute = useCallback(() => {
    const nextMuted = !prefsRef.current.muted;
    const next: RoomMusicPrefs = { ...prefsRef.current, muted: nextMuted };
    setPrefs(next);
    saveRoomMusicPrefs(next);
    sendYtCommand(nextMuted ? "mute" : "unMute");
  }, [sendYtCommand]);

  const cycleLoopMode = useCallback(() => {
    playTabSwitchSfx();
    const order: RoomMusicLoopMode[] = ["all", "one", "off"];
    const nextMode = order[(order.indexOf(prefsRef.current.loopMode) + 1) % order.length] ?? "all";
    const next: RoomMusicPrefs = { ...prefsRef.current, loopMode: nextMode };
    setPrefs(next);
    saveRoomMusicPrefs(next);
  }, []);

  const toggleShuffle = useCallback(() => {
    playTabSwitchSfx();
    const next: RoomMusicPrefs = { ...prefsRef.current, shuffle: !prefsRef.current.shuffle };
    setPrefs(next);
    saveRoomMusicPrefs(next);
  }, []);

  const togglePin = useCallback((videoId: string) => {
    playTabSwitchSfx();
    const next = togglePinTrack(historyRef.current, videoId);
    saveRoomMusicHistory(next);
    setHistory(next);
  }, []);

  const updateMood = useCallback((videoId: string, mood: RoomMusicMood | undefined) => {
    playTabSwitchSfx();
    const next = setTrackMood(historyRef.current, videoId, mood);
    saveRoomMusicHistory(next);
    setHistory(next);
  }, []);

  const removeTrack = useCallback((videoId: string) => {
    playTabSwitchSfx();
    const next = removeTrackFromHistory(historyRef.current, videoId);
    saveRoomMusicHistory(next);
    setHistory(next);
  }, []);

  const embedSrc = useMemo(() => {
    if (!activeTrack) return null;
    const origin = typeof window !== "undefined" ? encodeURIComponent(window.location.origin) : "";
    if (activeTrack.playlistId && activeTrack.videoId.startsWith("PL_")) {
      return `https://www.youtube.com/embed/videoseries?list=${activeTrack.playlistId}&autoplay=1&enablejsapi=1&rel=0&modestbranding=1${origin ? `&origin=${origin}` : ""}`;
    }
    const listParam = activeTrack.playlistId ? `&list=${activeTrack.playlistId}` : "";
    return `https://www.youtube.com/embed/${activeTrack.videoId}?autoplay=1&enablejsapi=1&rel=0&modestbranding=1${listParam}${origin ? `&origin=${origin}` : ""}`;
  }, [activeTrack]);

  const value = useMemo<RoomMusicContextValue>(
    () => ({
      history,
      activeTrack,
      isPlaying,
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
    }),
    [
      history,
      activeTrack,
      isPlaying,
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
      togglePin,
      updateMood,
      removeTrack,
    ],
  );

  return (
    <RoomMusicContext.Provider value={value}>
      {children}

      {/* Global Persistent YouTube IFrame — stays alive across ALL page navigations! */}
      {activeTrack && embedSrc ? (
        <div
          className={cn(
            "fixed z-40 transition-all duration-300",
            showVideo
              ? "bottom-20 left-4 w-[320px] overflow-hidden rounded-2xl border border-line bg-surface/95 shadow-2xl backdrop-blur-xl sm:bottom-5 sm:left-64"
              : "pointer-events-none fixed bottom-0 left-0 h-px w-px overflow-hidden opacity-0",
          )}
        >
          {showVideo ? (
            <div className="flex items-center justify-between gap-2 border-b border-line/70 px-3 py-2 text-[11px]">
              <span className="truncate font-semibold text-ink">{activeTrack.title}</span>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={playPrev}
                  className="rounded-md p-1 text-muted hover:text-ink"
                  aria-label="Previous"
                >
                  <SkipBack className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={togglePlayPause}
                  className="rounded-md p-1 text-accent hover:bg-accent-soft"
                  aria-label={isPlaying ? "Pause" : "Play"}
                >
                  {isPlaying ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={playNext}
                  className="rounded-md p-1 text-muted hover:text-ink"
                  aria-label="Next"
                >
                  <SkipForward className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowVideo(false)}
                  className="rounded-md p-1 text-muted hover:text-ink"
                  aria-label="Hide video"
                >
                  <EyeOff className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={stop}
                  className="rounded-md p-1 text-rose-400 hover:bg-rose-500/15"
                  aria-label="Stop"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            </div>
          ) : null}
          <iframe
            ref={iframeRef}
            key={activeTrack.videoId}
            src={embedSrc}
            title={activeTrack.title}
            allow="autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
            onLoad={() => {
              const win = iframeRef.current?.contentWindow;
              if (!win) return;
              try {
                // Subscribe to YouTube IFrame API events & apply saved volume
                win.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*");
                sendYtCommand("setVolume", [prefsRef.current.volume]);
                if (prefsRef.current.muted) sendYtCommand("mute");
              } catch {
                // ignore
              }
            }}
            className={showVideo ? "h-[180px] w-full" : "h-px w-px"}
          />
        </div>
      ) : null}
    </RoomMusicContext.Provider>
  );
}
