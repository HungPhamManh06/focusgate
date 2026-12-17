export const ROOM_MUSIC_STORAGE_KEY = "focusgate:room-music:v1";
export const ROOM_MUSIC_STATE_EVENT = "focusgate:room-music-state";
export const MAX_MUSIC_HISTORY_ITEMS = 30;

export interface RoomMusicTrack {
  videoId: string;
  title: string;
  author?: string;
  thumbnailUrl: string;
  url: string;
  lastPlayedAtMs: number;
  playCount: number;
  pinned?: boolean;
}

export interface RoomMusicStateEventDetail {
  playing: boolean;
  title?: string | null;
}

export const CURATED_LOFI_PRESETS: readonly Omit<RoomMusicTrack, "lastPlayedAtMs" | "playCount">[] = [
  {
    videoId: "jfKfPfyJRdk",
    title: "lofi hip hop radio 📚 beats to relax/study to",
    author: "Lofi Girl",
    thumbnailUrl: "https://i.ytimg.com/vi/jfKfPfyJRdk/hqdefault.jpg",
    url: "https://www.youtube.com/watch?v=jfKfPfyJRdk",
  },
  {
    videoId: "4xDzrJKXOOY",
    title: "synthwave radio 🌌 beats to chill/game to",
    author: "Lofi Girl",
    thumbnailUrl: "https://i.ytimg.com/vi/4xDzrJKXOOY/hqdefault.jpg",
    url: "https://www.youtube.com/watch?v=4xDzrJKXOOY",
  },
  {
    videoId: "5yx6BWlEVcY",
    title: "Chillhop Radio - jazzy & lofi hip hop beats",
    author: "Chillhop Music",
    thumbnailUrl: "https://i.ytimg.com/vi/5yx6BWlEVcY/hqdefault.jpg",
    url: "https://www.youtube.com/watch?v=5yx6BWlEVcY",
  },
];

const YOUTUBE_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;

/**
 * Extracts a canonical 11-character YouTube videoId from any YouTube URL format:
 * - https://www.youtube.com/watch?v=VIDEO_ID
 * - https://youtu.be/VIDEO_ID
 * - https://music.youtube.com/watch?v=VIDEO_ID
 * - https://www.youtube.com/live/VIDEO_ID
 * - https://www.youtube.com/shorts/VIDEO_ID
 * - https://www.youtube.com/embed/VIDEO_ID
 * - Raw 11-char VIDEO_ID
 */
export function parseYouTubeUrl(input: string): { videoId: string; normalizedUrl: string; thumbnailUrl: string } | null {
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

  if (host === "youtu.be") {
    const seg = url.pathname.split("/").filter(Boolean)[0] ?? "";
    if (YOUTUBE_ID_REGEX.test(seg)) videoId = seg;
  } else if (host === "youtube.com" || host === "m.youtube.com" || host === "music.youtube.com" || host === "youtube-nocookie.com") {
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

  if (!videoId) return null;

  return {
    videoId,
    normalizedUrl: `https://www.youtube.com/watch?v=${videoId}`,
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
    title: string;
    author?: string;
    thumbnailUrl?: string;
    url?: string;
  },
  nowMs = Date.now(),
): RoomMusicTrack[] {
  const existing = history.find((t) => t.videoId === incoming.videoId);
  const updated: RoomMusicTrack = {
    videoId: incoming.videoId,
    title: incoming.title.trim() || existing?.title || `YouTube (${incoming.videoId})`,
    author: incoming.author ?? existing?.author,
    thumbnailUrl: incoming.thumbnailUrl ?? existing?.thumbnailUrl ?? `https://i.ytimg.com/vi/${incoming.videoId}/hqdefault.jpg`,
    url: incoming.url ?? existing?.url ?? `https://www.youtube.com/watch?v=${incoming.videoId}`,
    lastPlayedAtMs: nowMs,
    playCount: (existing?.playCount ?? 0) + 1,
    pinned: existing?.pinned ?? false,
  };

  const withoutDup = history.filter((t) => t.videoId !== incoming.videoId);
  const sorted = sortMusicHistory([updated, ...withoutDup]);

  // Keep all pinned tracks + most recent unpinned up to MAX_MUSIC_HISTORY_ITEMS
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

export function removeTrackFromHistory(history: RoomMusicTrack[], videoId: string): RoomMusicTrack[] {
  return history.filter((t) => t.videoId !== videoId);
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
          YOUTUBE_ID_REGEX.test((item as RoomMusicTrack).videoId),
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

export function emitRoomMusicState(detail: RoomMusicStateEventDetail): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent(ROOM_MUSIC_STATE_EVENT, { detail }));
  } catch {
    // ignore
  }
}
