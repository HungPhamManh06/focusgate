export const ROOM_MUSIC_STORAGE_KEY = "focusgate:room-music:v1";
export const ROOM_MUSIC_PREFS_STORAGE_KEY = "focusgate:room-music-prefs:v1";
export const ROOM_MUSIC_STATE_EVENT = "focusgate:room-music-state";
export const MAX_MUSIC_HISTORY_ITEMS = 30;

export type RoomMusicMood = "study" | "gym" | "chill";
export type RoomMusicLoopMode = "one" | "all" | "off";

export interface RoomMusicTrack {
  videoId: string;
  playlistId?: string;
  title: string;
  author?: string;
  thumbnailUrl: string;
  url: string;
  lastPlayedAtMs: number;
  playCount: number;
  pinned?: boolean;
  mood?: RoomMusicMood;
}

export interface RoomMusicPrefs {
  volume: number; // 0..100
  muted: boolean;
  loopMode: RoomMusicLoopMode;
  shuffle: boolean;
}

export interface RoomMusicStateEventDetail {
  playing: boolean;
  title?: string | null;
}

export const DEFAULT_ROOM_MUSIC_PREFS: RoomMusicPrefs = {
  volume: 65,
  muted: false,
  loopMode: "all",
  shuffle: false,
};

export const CURATED_LOFI_PRESETS: readonly Omit<RoomMusicTrack, "lastPlayedAtMs" | "playCount">[] = [
  {
    videoId: "jfKfPfyJRdk",
    title: "lofi hip hop radio 📚 beats to relax/study to",
    author: "Lofi Girl",
    thumbnailUrl: "https://i.ytimg.com/vi/jfKfPfyJRdk/hqdefault.jpg",
    url: "https://www.youtube.com/watch?v=jfKfPfyJRdk",
    mood: "study",
  },
  {
    videoId: "4xDzrJKXOOY",
    title: "synthwave radio 🌌 beats to chill/game to",
    author: "Lofi Girl",
    thumbnailUrl: "https://i.ytimg.com/vi/4xDzrJKXOOY/hqdefault.jpg",
    url: "https://www.youtube.com/watch?v=4xDzrJKXOOY",
    mood: "gym",
  },
  {
    videoId: "5yx6BWlEVcY",
    title: "Chillhop Radio - jazzy & lofi hip hop beats",
    author: "Chillhop Music",
    thumbnailUrl: "https://i.ytimg.com/vi/5yx6BWlEVcY/hqdefault.jpg",
    url: "https://www.youtube.com/watch?v=5yx6BWlEVcY",
    mood: "chill",
  },
];

const YOUTUBE_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;
const PLAYLIST_ID_REGEX = /^[A-Za-z0-9_-]{10,64}$/;

export interface ParsedYouTubeInput {
  videoId: string;
  playlistId?: string;
  normalizedUrl: string;
  thumbnailUrl: string;
}

/**
 * Extracts videoId (and optional playlistId) from any YouTube URL format:
 * - youtube.com/watch?v=...(&list=...)
 * - youtu.be/...
 * - music.youtube.com/watch?v=...
 * - youtube.com/live/..., /shorts/..., /embed/...
 * - youtube.com/playlist?list=...
 * - Raw 11-char videoId
 */
export function parseYouTubeUrl(input: string): ParsedYouTubeInput | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (YOUTUBE_ID_REGEX.test(trimmed)) {
    return {
      videoId: trimmed,
      normalizedUrl: `https://www.youtube.com/watch?v=${trimmed}`,
      thumbnailUrl: `https://i.ytimg.com/vi/${trimmed}/hqdefault.jpg`,
    };
  }

  let url: URL;
  try {
    url = new URL(trimmed.startsWith("http") ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }

  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  let videoId: string | null = null;
  const rawList = url.searchParams.get("list");
  const playlistId = rawList && PLAYLIST_ID_REGEX.test(rawList) ? rawList : undefined;

  if (host === "youtu.be") {
    const seg = url.pathname.split("/").filter(Boolean)[0] ?? "";
    if (YOUTUBE_ID_REGEX.test(seg)) videoId = seg;
  } else if (
    host === "youtube.com" ||
    host === "m.youtube.com" ||
    host === "music.youtube.com" ||
    host === "youtube-nocookie.com"
  ) {
    const vParam = url.searchParams.get("v");
    if (vParam && YOUTUBE_ID_REGEX.test(vParam)) {
      videoId = vParam;
    } else {
      const segs = url.pathname.split("/").filter(Boolean);
      if (segs.length >= 2 && ["embed", "live", "shorts", "v"].includes(segs[0] ?? "")) {
        const candidate = segs[1] ?? "";
        if (YOUTUBE_ID_REGEX.test(candidate)) videoId = candidate;
      }
    }
  }

  if (!videoId && playlistId) {
    // Pure playlist URL (e.g. youtube.com/playlist?list=PL...)
    const syntheticId = `PL_${playlistId.slice(0, 16)}`;
    return {
      videoId: syntheticId,
      playlistId,
      normalizedUrl: `https://www.youtube.com/playlist?list=${playlistId}`,
      thumbnailUrl: "https://i.ytimg.com/vi/jfKfPfyJRdk/hqdefault.jpg",
    };
  }

  if (!videoId) return null;

  return {
    videoId,
    playlistId,
    normalizedUrl: playlistId
      ? `https://www.youtube.com/watch?v=${videoId}&list=${playlistId}`
      : `https://www.youtube.com/watch?v=${videoId}`,
    thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
  };
}

export function sortMusicHistory(list: RoomMusicTrack[]): RoomMusicTrack[] {
  return [...list].sort((a, b) => {
    const aPin = a.pinned ? 1 : 0;
    const bPin = b.pinned ? 1 : 0;
    if (aPin !== bPin) return bPin - aPin;
    return b.lastPlayedAtMs - a.lastPlayedAtMs;
  });
}

export function upsertTrackHistory(
  history: RoomMusicTrack[],
  incoming: {
    videoId: string;
    playlistId?: string;
    title: string;
    author?: string;
    thumbnailUrl?: string;
    url?: string;
    mood?: RoomMusicMood;
  },
  nowMs = Date.now(),
): RoomMusicTrack[] {
  const existing = history.find((t) => t.videoId === incoming.videoId);
  const updated: RoomMusicTrack = {
    videoId: incoming.videoId,
    playlistId: incoming.playlistId ?? existing?.playlistId,
    title: incoming.title.trim() || existing?.title || `YouTube (${incoming.videoId})`,
    author: incoming.author ?? existing?.author,
    thumbnailUrl:
      incoming.thumbnailUrl ??
      existing?.thumbnailUrl ??
      `https://i.ytimg.com/vi/${incoming.videoId}/hqdefault.jpg`,
    url: incoming.url ?? existing?.url ?? `https://www.youtube.com/watch?v=${incoming.videoId}`,
    lastPlayedAtMs: nowMs,
    playCount: (existing?.playCount ?? 0) + 1,
    pinned: existing?.pinned ?? false,
    mood: incoming.mood ?? existing?.mood,
  };

  const withoutDup = history.filter((t) => t.videoId !== incoming.videoId);
  const sorted = sortMusicHistory([updated, ...withoutDup]);

  if (sorted.length <= MAX_MUSIC_HISTORY_ITEMS) return sorted;
  const pinned = sorted.filter((t) => t.pinned);
  const unpinned = sorted.filter((t) => !t.pinned);
  const unpinnedAllowance = Math.max(0, MAX_MUSIC_HISTORY_ITEMS - pinned.length);
  return [...pinned, ...unpinned.slice(0, unpinnedAllowance)];
}

export function togglePinTrack(history: RoomMusicTrack[], videoId: string): RoomMusicTrack[] {
  const next = history.map((t) => (t.videoId === videoId ? { ...t, pinned: !t.pinned } : t));
  return sortMusicHistory(next);
}

export function setTrackMood(
  history: RoomMusicTrack[],
  videoId: string,
  mood: RoomMusicMood | undefined,
): RoomMusicTrack[] {
  return history.map((t) => (t.videoId === videoId ? { ...t, mood } : t));
}

export function removeTrackFromHistory(history: RoomMusicTrack[], videoId: string): RoomMusicTrack[] {
  return history.filter((t) => t.videoId !== videoId);
}

export function pickNextTrack(
  history: RoomMusicTrack[],
  currentVideoId: string | null,
  opts: { shuffle: boolean; loopMode: RoomMusicLoopMode; randomRoll?: number },
): RoomMusicTrack | null {
  if (history.length === 0) return null;
  if (history.length === 1) return opts.loopMode === "off" ? null : (history[0] ?? null);

  if (opts.shuffle) {
    const others = history.filter((t) => t.videoId !== currentVideoId);
    const pool = others.length > 0 ? others : history;
    const roll = opts.randomRoll ?? Math.random();
    return pool[Math.floor(roll * pool.length) % pool.length] ?? null;
  }

  const idx = history.findIndex((t) => t.videoId === currentVideoId);
  if (idx === -1) return history[0] ?? null;
  if (idx + 1 < history.length) return history[idx + 1] ?? null;
  return opts.loopMode === "all" ? (history[0] ?? null) : null;
}

export function pickPrevTrack(
  history: RoomMusicTrack[],
  currentVideoId: string | null,
): RoomMusicTrack | null {
  if (history.length === 0) return null;
  const idx = history.findIndex((t) => t.videoId === currentVideoId);
  if (idx <= 0) return history[history.length - 1] ?? null;
  return history[idx - 1] ?? null;
}

export function loadRoomMusicHistory(): RoomMusicTrack[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(ROOM_MUSIC_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return sortMusicHistory(
      parsed.filter(
        (item): item is RoomMusicTrack =>
          Boolean(item) &&
          typeof item === "object" &&
          typeof (item as RoomMusicTrack).videoId === "string" &&
          (item as RoomMusicTrack).videoId.length >= 11,
      ),
    );
  } catch {
    return [];
  }
}

export function saveRoomMusicHistory(history: RoomMusicTrack[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ROOM_MUSIC_STORAGE_KEY, JSON.stringify(history));
  } catch {
    // ignore storage errors
  }
}

export function loadRoomMusicPrefs(): RoomMusicPrefs {
  if (typeof window === "undefined") return DEFAULT_ROOM_MUSIC_PREFS;
  try {
    const raw = window.localStorage.getItem(ROOM_MUSIC_PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_ROOM_MUSIC_PREFS;
    const parsed = JSON.parse(raw) as Partial<RoomMusicPrefs>;
    return {
      volume: typeof parsed.volume === "number" ? Math.max(0, Math.min(100, Math.round(parsed.volume))) : 65,
      muted: Boolean(parsed.muted),
      loopMode: parsed.loopMode === "one" || parsed.loopMode === "all" || parsed.loopMode === "off" ? parsed.loopMode : "all",
      shuffle: Boolean(parsed.shuffle),
    };
  } catch {
    return DEFAULT_ROOM_MUSIC_PREFS;
  }
}

export function saveRoomMusicPrefs(prefs: RoomMusicPrefs): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ROOM_MUSIC_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

export function emitRoomMusicState(detail: RoomMusicStateEventDetail): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent(ROOM_MUSIC_STATE_EVENT, { detail }));
  } catch {
    // ignore
  }
}
