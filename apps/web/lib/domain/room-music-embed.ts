/**
 * YouTube embed plumbing for the Room Music jukebox.
 *
 * The jukebox talks to a plain `<iframe>` embed through `postMessage` (the
 * "widget" channel) instead of pulling in the whole IFrame Player API script.
 * That keeps the room light, but it means two things have to be exactly right
 * or the player silently ignores every command and the music "freezes":
 *
 *  1. the embed URL must carry `enablejsapi=1` + `origin` (otherwise YouTube
 *     drops the message channel), and
 *  2. the parent must send a `listening` handshake before any `command`, and
 *     must re-send it because the player is only listening once its own script
 *     finished booting — `iframe.onLoad` fires before that.
 *
 * Everything in this file is pure so the URL/command/message contract can be
 * unit tested without a browser.
 */

export const YOUTUBE_EMBED_ORIGIN = "https://www.youtube.com";

/** The channel/id pair YouTube's embedded player listens on. */
export const YOUTUBE_WIDGET_CHANNEL = "widget";
export const YOUTUBE_WIDGET_ID = 1;

/**
 * Delay schedule for the `listening` handshake (ms). The first two attempts
 * cover the common case, the later ones recover slow connections, ad-blockers
 * that delay the player script, and iframes restored from the back/forward
 * cache.
 */
export const YOUTUBE_HANDSHAKE_DELAYS_MS = [0, 400, 1_000, 2_000, 3_500] as const;

/**
 * How long the UI waits for the player to confirm a play/pause command before
 * re-sending it (ms). Without this the button could claim "playing" forever
 * while YouTube ignored the command.
 */
export const YOUTUBE_COMMAND_CONFIRM_MS = 1_200;

/**
 * YouTube player states: -1 unstarted, 0 ended, 1 playing, 2 paused,
 * 3 buffering, 5 cued.
 */
export type YouTubePlayerState = -1 | 0 | 1 | 2 | 3 | 5;

export const YOUTUBE_STATE_PLAYING: YouTubePlayerState = 1;
export const YOUTUBE_STATE_PAUSED: YouTubePlayerState = 2;
export const YOUTUBE_STATE_BUFFERING: YouTubePlayerState = 3;

/**
 * Error codes the embed reports. 100/101/150 mean the video is gone or the
 * owner disabled embedding (extremely common for music videos), 2/5 mean the
 * request itself is malformed — retrying the same track can never work.
 */
export const YOUTUBE_FATAL_ERROR_CODES: readonly number[] = [2, 5, 100, 101, 150];

export interface YouTubeEmbedTarget {
  videoId: string;
  playlistId?: string;
}

export interface YouTubeEmbedOptions {
  /** Parent origin; YouTube only opens the JS channel when this is present. */
  origin?: string;
  autoplay?: boolean;
  /**
   * Player keeps its real size while invisible (see the provider). Never make
   * the iframe 1x1 px: a non-intersecting cross-origin iframe has its timers
   * and rAF throttled by Chrome, which is what makes audio stall.
   */
  controls?: boolean;
  startSeconds?: number;
}

function isPlaylistOnly(target: YouTubeEmbedTarget): boolean {
  return Boolean(target.playlistId) && target.videoId.startsWith("PL_");
}

/** Builds the embed URL used by the persistent jukebox iframe. */
export function buildYouTubeEmbedSrc(
  target: YouTubeEmbedTarget,
  options: YouTubeEmbedOptions = {},
): string {
  const { origin, autoplay = true, controls = true, startSeconds } = options;
  const playlistOnly = isPlaylistOnly(target);
  const url = new URL(
    playlistOnly
      ? `${YOUTUBE_EMBED_ORIGIN}/embed/videoseries`
      : `${YOUTUBE_EMBED_ORIGIN}/embed/${encodeURIComponent(target.videoId)}`,
  );

  const params = url.searchParams;
  params.set("autoplay", autoplay ? "1" : "0");
  params.set("enablejsapi", "1");
  params.set("playsinline", "1");
  params.set("rel", "0");
  params.set("modestbranding", "1");
  params.set("iv_load_policy", "3");
  params.set("controls", controls ? "1" : "0");
  if (playlistOnly) {
    params.set("list", target.playlistId ?? "");
  } else if (target.playlistId) {
    params.set("list", target.playlistId);
  }
  if (typeof startSeconds === "number" && startSeconds > 0) {
    params.set("start", String(Math.floor(startSeconds)));
  }
  if (origin) params.set("origin", origin);

  return url.toString();
}

export interface YouTubePlayerMessage {
  event: string;
  playerState?: YouTubePlayerState;
  errorCode?: number;
}

function toPlayerState(value: unknown): YouTubePlayerState | undefined {
  return typeof value === "number" && [-1, 0, 1, 2, 3, 5].includes(value)
    ? (value as YouTubePlayerState)
    : undefined;
}

/**
 * Normalises the two message shapes the embed sends for the same thing:
 * `{event:"onStateChange", info:1}` and
 * `{event:"infoDelivery", info:{playerState:1, ...}}`. Anything else (ads,
 * `onReady`, `initialDelivery`, …) is reported as a bare event so callers can
 * use it as proof that the command channel is alive.
 */
export function parseYouTubePlayerMessage(data: unknown): YouTubePlayerMessage | null {
  let payload: unknown = data;
  if (typeof payload === "string") {
    try {
      payload = JSON.parse(payload);
    } catch {
      return null;
    }
  }
  if (!payload || typeof payload !== "object") return null;
  const obj = payload as { event?: unknown; info?: unknown };
  if (typeof obj.event !== "string" || !obj.event) return null;

  if (obj.event === "onStateChange") {
    const playerState = toPlayerState(obj.info);
    return playerState === undefined ? { event: obj.event } : { event: obj.event, playerState };
  }
  if (obj.event === "infoDelivery" && obj.info && typeof obj.info === "object") {
    const info = obj.info as { playerState?: unknown; errorCode?: unknown };
    const playerState = toPlayerState(info.playerState);
    const errorCode = typeof info.errorCode === "number" ? info.errorCode : undefined;
    return {
      event: obj.event,
      ...(playerState === undefined ? {} : { playerState }),
      ...(errorCode === undefined ? {} : { errorCode }),
    };
  }
  if (obj.event === "onError" && typeof obj.info === "number") {
    return { event: obj.event, errorCode: obj.info };
  }
  return { event: obj.event };
}

/** True when replaying the same track can never succeed. */
export function isFatalYouTubeError(code: number | undefined): boolean {
  return typeof code === "number" && YOUTUBE_FATAL_ERROR_CODES.includes(code);
}

/** Human copy for the two error families, shown under the track title. */
export function describeYouTubeError(code: number | undefined, isVi: boolean): string | null {
  if (typeof code !== "number") return null;
  if (code === 100 || code === 101 || code === 150) {
    return isVi
      ? "Video này không cho phép phát nhúng — đang chuyển bài khác."
      : "This video blocks embedding — skipping to another track.";
  }
  if (code === 2 || code === 5) {
    return isVi ? "Trình phát YouTube lỗi — thử lại bài khác." : "YouTube player error — try another track.";
  }
  return null;
}

/** `listening` handshake payload for the widget channel. */
export function buildYouTubeHandshake(): string {
  return JSON.stringify({ event: "listening", id: YOUTUBE_WIDGET_ID, channel: YOUTUBE_WIDGET_CHANNEL });
}

/** `command` payload for the widget channel. */
export function buildYouTubeCommand(func: string, args: unknown[] = []): string {
  return JSON.stringify({ event: "command", func, args });
}
