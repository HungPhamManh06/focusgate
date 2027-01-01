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
import {
  buildYouTubeCommand,
  buildYouTubeEmbedSrc,
  buildYouTubeHandshake,
  isFatalYouTubeError,
  parseYouTubePlayerMessage,
  YOUTUBE_COMMAND_CONFIRM_MS,
  YOUTUBE_EMBED_ORIGIN,
  YOUTUBE_HANDSHAKE_DELAYS_MS,
  YOUTUBE_STATE_BUFFERING,
  YOUTUBE_STATE_PAUSED,
  YOUTUBE_STATE_PLAYING,
  type YouTubePlayerState,
} from "@/lib/domain/room-music-embed";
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
  /** True while YouTube is buffering (state 3) - the music is silent but not stuck. */
  buffering: boolean;
  /** Set when the embed refused the track (region lock, embedding disabled, …). */
  playbackError: number | null;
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
  seek: (time:number)=>void;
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

import {focusGain,useFocusGain} from "@/lib/client/focus-chime";
export function RoomMusicProvider({ children }: { children: React.ReactNode }) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [history, setHistory] = useState<RoomMusicTrack[]>([]);
  const [activeTrack, setActiveTrack] = useState<RoomMusicTrack | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [prefs, setPrefs] = useState<RoomMusicPrefs>(DEFAULT_ROOM_MUSIC_PREFS);
  const [showVideo, setShowVideo] = useState(false);
  const [loadingUrl, setLoadingUrl] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [playbackError, setPlaybackError] = useState<number | null>(null);

  const historyRef = useRef(history);
  const activeTrackRef = useRef(activeTrack);
  const prefsRef = useRef(prefs);
  const isPlayingRef = useRef(isPlaying);
  historyRef.current = history;
  activeTrackRef.current = activeTrack;
  prefsRef.current = prefs;
  isPlayingRef.current = isPlaying;

  // Transport handshake bookkeeping. See lib/domain/room-music-embed.ts: the widget
  // channel only accepts commands once the `listening` handshake landed, and the
  // embedded player boots *after* iframe.onload, so the handshake is retried.
  const handshakeTimersRef = useRef<number[]>([]);
  const confirmTimerRef = useRef<number | null>(null);
  const playerStateRef = useRef<YouTubePlayerState | null>(null);
  const channelAliveRef = useRef(false);
  const expectedPlayingRef = useRef<boolean | null>(null);
  const persistPrefsTimerRef = useRef<number | null>(null);
  const skipTimerRef = useRef<number | null>(null);
  // Guards against an infinite skip loop when every saved track refuses to embed.
  const autoSkipCountRef = useRef(0);

  useEffect(() => {
    setHistory(loadRoomMusicHistory());
    setPrefs(loadRoomMusicPrefs());
  }, []);

  const sendYtCommand = useCallback((func: string, args: unknown[] = []) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(buildYouTubeCommand(func, args), YOUTUBE_EMBED_ORIGIN);
    } catch {
      // ignore cross-origin postMessage errors
    }
  }, []);

  const duck = useFocusGain();
  useEffect(()=>{sendYtCommand("setVolume",[Math.round(prefsRef.current.volume*duck)])},[duck,sendYtCommand]);
  const applyTransportPrefs = useCallback(() => {
    sendYtCommand("setVolume", [Math.round(prefsRef.current.volume*focusGain())]);
    sendYtCommand(prefsRef.current.muted ? "mute" : "unMute");
  }, [sendYtCommand]);

  /**
   * (Re)opens the widget channel.
   *
   * The embed only accepts `command` messages after it received a `listening`
   * handshake, and its own script boots *after* `iframe.onLoad` fires. A single
   * handshake on load - what this player used to do - is usually dropped, and
   * then every later pause/skip/volume command is silently ignored while the UI
   * keeps claiming "playing". That is the "music is stuck" bug, so the
   * handshake is retried on a short schedule and each attempt re-applies volume
   * plus the current play intent.
   */
  const startHandshake = useCallback(() => {
    handshakeTimersRef.current.forEach((id) => window.clearTimeout(id));
    handshakeTimersRef.current = [];
    YOUTUBE_HANDSHAKE_DELAYS_MS.forEach((delay) => {
      const id = window.setTimeout(() => {
        const win = iframeRef.current?.contentWindow;
        if (!win) return;
        try {
          win.postMessage(buildYouTubeHandshake(), YOUTUBE_EMBED_ORIGIN);
        } catch {
          return;
        }
        applyTransportPrefs();
        if (isPlayingRef.current && !channelAliveRef.current) sendYtCommand("playVideo");
      }, delay);
      handshakeTimersRef.current.push(id);
    });
  }, [applyTransportPrefs, sendYtCommand]);

  /**
   * Sends play/pause and verifies that the player actually changed state. If it
   * did not, the command is retried once and the UI then falls back to the
   * state the player reports instead of staying optimistically "playing".
   */
  const requestPlayback = useCallback(
    (wantPlaying: boolean) => {
      const expected = wantPlaying ? YOUTUBE_STATE_PLAYING : YOUTUBE_STATE_PAUSED;
      expectedPlayingRef.current = wantPlaying;
      sendYtCommand(wantPlaying ? "playVideo" : "pauseVideo");
      if (confirmTimerRef.current) window.clearTimeout(confirmTimerRef.current);

      const settle = (attempt: number) => {
        confirmTimerRef.current = window.setTimeout(() => {
          confirmTimerRef.current = null;
          const actual = playerStateRef.current;
          if (actual === expected || actual === YOUTUBE_STATE_BUFFERING) return;
          if (attempt < 2) {
            startHandshake();
            sendYtCommand(wantPlaying ? "playVideo" : "pauseVideo");
            settle(attempt + 1);
            return;
          }
          if (actual !== null) setIsPlaying(actual === YOUTUBE_STATE_PLAYING);
        }, YOUTUBE_COMMAND_CONFIRM_MS);
      };
      settle(0);
    },
    [sendYtCommand, startHandshake],
  );

  useEffect(
    () => () => {
      handshakeTimersRef.current.forEach((id) => window.clearTimeout(id));
      handshakeTimersRef.current = [];
      if (confirmTimerRef.current) window.clearTimeout(confirmTimerRef.current);
      if (skipTimerRef.current) window.clearTimeout(skipTimerRef.current);
      if (persistPrefsTimerRef.current) {
        window.clearTimeout(persistPrefsTimerRef.current);
        saveRoomMusicPrefs(prefsRef.current);
      }
    },
    [],
  );

  // Broadcast live play/pause state to 3D Room Speaker Equalizer & Floating Dock
  useEffect(() => {
    emitRoomMusicState({
      playing: Boolean(activeTrack) && isPlaying,
      title: activeTrack?.title ?? null,
    });
  }, [activeTrack, isPlaying]);

  /**
   * A new track renders a brand-new iframe, so the old handshake/state bookkeeping
   * must be dropped: the fresh player boots from scratch and has to be handshaken
   * again (that happens in its own onLoad).
   */
  const resetTransportForNewTrack = useCallback(() => {
    channelAliveRef.current = false;
    playerStateRef.current = null;
    expectedPlayingRef.current = null;
    autoSkipCountRef.current = 0;
    setBuffering(false);
    setPlaybackError(null);
    if (confirmTimerRef.current) {
      window.clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = null;
    }
    if (skipTimerRef.current) {
      window.clearTimeout(skipTimerRef.current);
      skipTimerRef.current = null;
    }
  }, []);

  const playTrack = useCallback(
    (track: Omit<RoomMusicTrack, "lastPlayedAtMs" | "playCount">) => {
      playTabSwitchSfx();
      const nextHistory = upsertTrackHistory(historyRef.current, track);
      saveRoomMusicHistory(nextHistory);
      setHistory(nextHistory);
      const picked = nextHistory.find((t) => t.videoId === track.videoId) ?? null;
      resetTransportForNewTrack();
      setActiveTrack(picked);
      setIsPlaying(true);
    },
    [resetTransportForNewTrack],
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

  // Listen to the embed's messages: play/pause state, buffering, ended -> auto-next,
  // and errors (region lock / embedding disabled) so a dead track never looks frozen.
  useEffect(() => {
    let lastTick=0;
    const onMessage = (event: MessageEvent) => {
      // Only youtube.com frames may drive the jukebox; everything else is ignored
      // (the room also receives postMessages from the Windows agent & co.).
      if (typeof event.origin === "string" && !["https://www.youtube.com","https://www.youtube-nocookie.com"].includes(event.origin)) return;
      if (event.source!==iframeRef.current?.contentWindow) return;
      try {
        const data=typeof event.data==="string" ? JSON.parse(event.data) : event.data;
        const info=data?.info;
        if(Date.now()-lastTick>=1000 && Number.isFinite(info?.currentTime) && Number.isFinite(info.duration)){
          lastTick=Date.now();
          window.dispatchEvent(new CustomEvent("fg:track-time",{detail:{position:info.currentTime,duration:info.duration,stamp:Date.now()}}));
        }
      } catch { /* Non-JSON messages do not carry timing. */ }
      const msg = parseYouTubePlayerMessage(event.data);
      if (!msg) return;
      // Any message proves the widget channel is open and commands will land.
      channelAliveRef.current = true;

      if (msg.errorCode !== undefined) {
        setBuffering(false);
        setPlaybackError(msg.errorCode);
        if (!isFatalYouTubeError(msg.errorCode)) return;
        // This track can never play here: skip instead of sitting on a silent player.
        autoSkipCountRef.current += 1;
        if (skipTimerRef.current) window.clearTimeout(skipTimerRef.current);
        skipTimerRef.current = window.setTimeout(() => {
          skipTimerRef.current = null;
          if (autoSkipCountRef.current <= 3 && historyRef.current.length > 1) {
            playNext();
          } else {
            setIsPlaying(false);
          }
        }, 900);
        return;
      }

      if (msg.playerState === undefined) return;
      playerStateRef.current = msg.playerState;
      const expected = expectedPlayingRef.current
        ? YOUTUBE_STATE_PLAYING
        : expectedPlayingRef.current === false
          ? YOUTUBE_STATE_PAUSED
          : null;
      if (expected !== null && (msg.playerState === expected || msg.playerState === YOUTUBE_STATE_BUFFERING)) {
        if (confirmTimerRef.current) {
          window.clearTimeout(confirmTimerRef.current);
          confirmTimerRef.current = null;
        }
      }

      if (msg.playerState === YOUTUBE_STATE_PLAYING) {
        setBuffering(false);
        setPlaybackError(null);
        autoSkipCountRef.current = 0;
        expectedPlayingRef.current = null;
        setIsPlaying(true);
        return;
      }
      if (msg.playerState === YOUTUBE_STATE_BUFFERING) {
        // Buffering is not "stuck": surface it so the UI can say "loading".
        setBuffering(true);
        return;
      }
      if (msg.playerState === YOUTUBE_STATE_PAUSED) {
        setBuffering(false);
        expectedPlayingRef.current = null;
        setIsPlaying(false);
        return;
      }
      if (msg.playerState === 0) {
        // Track ended -> honour the loop mode.
        setBuffering(false);
        expectedPlayingRef.current = null;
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
    resetTransportForNewTrack();
    setActiveTrack(picked);
    setIsPlaying(true);
    setLoadingUrl(false);
    return { ok: true };
  }, [resetTransportForNewTrack]);

  const togglePlayPause = useCallback(() => {
    if (!activeTrackRef.current) return;
    playTabSwitchSfx();
    const wantPlaying = !isPlaying;
    setIsPlaying(wantPlaying);
    requestPlayback(wantPlaying);
  }, [isPlaying, requestPlayback]);

  const stop = useCallback(() => {
    playTabSwitchSfx();
    sendYtCommand("stopVideo");
    resetTransportForNewTrack();
    setActiveTrack(null);
    setIsPlaying(false);
    setShowVideo(false);
  }, [resetTransportForNewTrack, sendYtCommand]);

  const setVolume = useCallback(
    (vol: number) => {
      const clamped = Math.max(0, Math.min(100, Math.round(vol)));
      const next: RoomMusicPrefs = {
        ...prefsRef.current,
        volume: clamped,
        muted: clamped === 0,
      };
      // Keep the command instant, but do not hit localStorage (synchronous) on
      // every pixel of the drag: that re-render + write pair is what made the
      // slider feel sticky while the 3D room was on screen.
      prefsRef.current = next;
      setPrefs(next);
      if (persistPrefsTimerRef.current) window.clearTimeout(persistPrefsTimerRef.current);
      persistPrefsTimerRef.current = window.setTimeout(() => {
        persistPrefsTimerRef.current = null;
        saveRoomMusicPrefs(prefsRef.current);
      }, 300);
      sendYtCommand("setVolume", [Math.round(clamped*focusGain())]);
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
    const origin = typeof window !== "undefined" ? window.location.origin : undefined;
    return buildYouTubeEmbedSrc(
      { videoId: activeTrack.videoId, playlistId: activeTrack.playlistId },
      { origin, autoplay: true },
    );
  }, [activeTrack]);

  const value = useMemo<RoomMusicContextValue>(
    () => ({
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
      seek:(time:number)=>sendYtCommand("seekTo",[time,true]),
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
              : // Kept at a REAL size and on screen while invisible on purpose: Chrome
                // throttles timers/rAF of cross-origin iframes that do not intersect the
                // viewport, so the old 1x1 px hidden player starved YouTube's player and
                // the audio stalled. `opacity-0` + `pointer-events-none` hide it instead.
                "pointer-events-none bottom-4 right-4 h-[180px] w-[320px] overflow-hidden opacity-0",
          )}
          aria-hidden={!showVideo}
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
            referrerPolicy="strict-origin-when-cross-origin"
            onLoad={() => {
              // The player script boots after this event, so one handshake is a coin
              // flip. startHandshake() retries it and re-applies volume each time.
              const win = iframeRef.current?.contentWindow;
              if (!win) return;
              try {
                win.postMessage(buildYouTubeHandshake(), YOUTUBE_EMBED_ORIGIN);
              } catch {
                // ignore
              }
              startHandshake();
            }}
            className="h-[180px] w-full"
          />
        </div>
      ) : null}
    </RoomMusicContext.Provider>
  );
}
