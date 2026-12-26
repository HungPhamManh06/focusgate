/**
 * Motivation Station rules — pure, no server imports.
 *
 * Phase 2 of `docs/MOTIVATION_STATION_PLAN.md`: turns whatever the user pastes
 * (YouTube / TikTok / Facebook / Instagram / direct image URL / any https link)
 * into a card the panel can render, and keeps the validation identical to the
 * SQL in `supabase/migrations/20260101000052_motivation_station.sql`.
 *
 * The Android port (`util/MotivationStationEngine.kt`) mirrors these functions.
 */
import { parseYouTubeUrl } from "./room-music-history.ts";

export const MOTIVATION_KINDS = ["video", "image", "link"] as const;
export type MotivationKind = (typeof MOTIVATION_KINDS)[number];

export const MOTIVATION_PROVIDERS = [
  "youtube",
  "tiktok",
  "facebook",
  "instagram",
  "upload",
  "other",
] as const;
export type MotivationProvider = (typeof MOTIVATION_PROVIDERS)[number];

export const MOTIVATION_TITLE_MAX = 120;
export const MOTIVATION_NOTE_MAX = 500;
export const MOTIVATION_URL_MAX = 2048;
export const MOTIVATION_MAX_TAGS = 8;
export const MOTIVATION_TAG_MAX = 20;
export const MOTIVATION_MAX_ITEMS = 500;

export interface MotivationItem {
  id: string;
  title: string;
  url: string | null;
  storagePath: string | null;
  kind: MotivationKind;
  provider: MotivationProvider;
  note: string | null;
  tags: string[];
  pinned: boolean;
  viewCount: number;
  lastViewedAtMs: number | null;
  createdAtMs: number;
}

export interface MotivationStats {
  total: number;
  videos: number;
  images: number;
  links: number;
  pinned: number;
  views: number;
  lastViewedAtMs: number | null;
  tags: string[];
}

export interface MotivationSnapshot {
  items: MotivationItem[];
  stats: MotivationStats;
}

export interface MotivationNudge {
  item: MotivationItem | null;
  shownToday: boolean;
  nudgeEnabled: boolean;
}

export const EMPTY_MOTIVATION_STATS: MotivationStats = {
  total: 0,
  videos: 0,
  images: 0,
  links: 0,
  pinned: 0,
  views: 0,
  lastViewedAtMs: null,
  tags: [],
};

export type MotivationLinkErrorCode = "invalid_url" | "insecure_url";

export class MotivationLinkError extends Error {
  readonly code: MotivationLinkErrorCode;

  constructor(code: MotivationLinkErrorCode, message: string) {
    super(message);
    this.name = "MotivationLinkError";
    this.code = code;
  }
}

export interface ParsedMotivationLink {
  /** Normalised, tracking-free https URL that gets stored. */
  url: string;
  provider: MotivationProvider;
  kind: MotivationKind;
  /** YouTube only: the 11-char video id, used for embed + thumbnail. */
  videoId: string | null;
}

/** Query params that only add noise (share trackers) — stripped before saving. */
const TRACKING_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "utm_id",
  "si",
  "igshid",
  "igsh",
  "fbclid",
  "gclid",
  "feature",
  "ref",
  "ref_src",
  "share_app_id",
  "is_from_webapp",
  "sender_device",
  "web_id",
]);

const IMAGE_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"];

const IMAGE_HOSTS = new Set([
  "i.imgur.com",
  "i.ytimg.com",
  "img.youtube.com",
  "pbs.twimg.com",
  "i.redd.it",
  "preview.redd.it",
  "images.unsplash.com",
  "lh3.googleusercontent.com",
  "ggpht.com",
  "i.ibb.co",
  "cdn.discordapp.com",
  "media.giphy.com",
  "i.giphy.com",
]);

const DANGEROUS_SCHEME = /^(javascript|data|vbscript|file|blob|about):/i;

function hostOf(input: string): string {
  try {
    return new URL(input).hostname.toLowerCase().replace(/^www\./, "").replace(/^m\./, "");
  } catch {
    return "";
  }
}

function stripTrackingParams(url: URL): URL {
  const kept = new URL(url.toString());
  for (const key of [...kept.searchParams.keys()]) {
    if (TRACKING_PARAMS.has(key.toLowerCase())) kept.searchParams.delete(key);
  }
  // Keep query order stable so the same link always hashes to the same row.
  kept.searchParams.sort();
  return kept;
}

function looksLikeImageUrl(url: URL): boolean {
  const host = url.hostname.toLowerCase();
  if (IMAGE_HOSTS.has(host)) return true;
  const path = url.pathname.toLowerCase();
  return IMAGE_EXTENSIONS.some((extension) => path.endsWith(extension));
}

/**
 * Parses one pasted link into a storable card.
 *
 * Rules (same as the DB CHECK): only `https://`, max 2048 chars, no
 * `javascript:`/`data:`; everything else becomes `provider: "other"`.
 */
export function parseMotivationLink(raw: string): ParsedMotivationLink {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) {
    throw new MotivationLinkError("invalid_url", "Hãy dán link video hoặc ảnh.");
  }
  if (DANGEROUS_SCHEME.test(trimmed)) {
    throw new MotivationLinkError("invalid_url", "Link này không được phép lưu.");
  }
  if (/^http:\/\//i.test(trimmed)) {
    throw new MotivationLinkError("insecure_url", "Chỉ nhận link https:// (bảo mật).");
  }

  const candidate = /^https:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    throw new MotivationLinkError("invalid_url", "Link không hợp lệ.");
  }
  if (url.protocol !== "https:") {
    throw new MotivationLinkError("insecure_url", "Chỉ nhận link https:// (bảo mật).");
  }
  if (!url.hostname.includes(".")) {
    throw new MotivationLinkError("invalid_url", "Link không hợp lệ.");
  }

  const clean = stripTrackingParams(url);
  const normalized = clean.toString();
  if (normalized.length > MOTIVATION_URL_MAX) {
    throw new MotivationLinkError("invalid_url", `Link dài quá ${MOTIVATION_URL_MAX} ký tự.`);
  }

  const host = clean.hostname.toLowerCase().replace(/^www\./, "");

  // YouTube: reuse the room-music parser so every format already supported
  // (watch, youtu.be, shorts, live, embed, music.) works here too.
  if (
    host === "youtube.com" ||
    host === "m.youtube.com" ||
    host === "music.youtube.com" ||
    host === "youtu.be" ||
    host === "youtube-nocookie.com"
  ) {
    const parsed = parseYouTubeUrl(normalized);
    if (parsed && !parsed.videoId.startsWith("PL_")) {
      return {
        url: parsed.normalizedUrl,
        provider: "youtube",
        kind: "video",
        videoId: parsed.videoId,
      };
    }
    // Playlist-only link: keep it as a normal video link (embed needs a video id).
    return { url: normalized, provider: "youtube", kind: "video", videoId: null };
  }

  if (host === "tiktok.com" || host === "vm.tiktok.com" || host === "vt.tiktok.com") {
    return { url: normalized, provider: "tiktok", kind: "video", videoId: null };
  }

  if (host === "facebook.com" || host === "fb.watch" || host === "fb.com") {
    return { url: normalized, provider: "facebook", kind: "video", videoId: null };
  }

  if (host === "instagram.com") {
    const path = clean.pathname.toLowerCase();
    const isPost = path.startsWith("/p/");
    const isProfile = path === "/" || /^\/[^/]+\/?$/.test(path);
    return {
      url: normalized,
      provider: "instagram",
      kind: isPost ? "link" : isProfile ? "link" : "video",
      videoId: null,
    };
  }

  if (host.startsWith("imgur.com") || looksLikeImageUrl(clean)) {
    if (looksLikeImageUrl(clean)) {
      return { url: normalized, provider: "other", kind: "image", videoId: null };
    }
  }

  return { url: normalized, provider: "other", kind: "link", videoId: null };
}

/** Numeric id of a TikTok video: `…/@user/video/7312345678901234567`. */
export function tiktokVideoId(url: string | null | undefined): string | null {
  if (!url) return null;
  const match = /\/video\/(\d{6,25})/i.exec(url);
  return match ? match[1] ?? null : null;
}

/** Instagram shortcode: `/reel/<code>/`, `/p/<code>/`, `/tv/<code>/`. */
export function instagramShortcode(url: string | null | undefined): { kind: "reel" | "p" | "tv"; code: string } | null {
  if (!url) return null;
  const match = /\/(reel|reels|p|tv)\/([A-Za-z0-9_-]{5,32})/i.exec(url);
  if (!match) return null;
  const raw = (match[1] ?? "").toLowerCase();
  const kind = raw === "reels" || raw === "reel" ? "reel" : raw === "tv" ? "tv" : "p";
  return { kind, code: match[2] ?? "" };
}

/**
 * Inline player URL for every provider we can embed, or null when the only
 * option is opening the source.
 *
 * - YouTube: the official `/embed/<id>` player.
 * - TikTok: the official `player/v1/<id>` player (works for public videos);
 *   short `vm./vt.tiktok.com` links resolve to a page URL with the id, so a
 *   shortlink alone cannot be embedded.
 * - Facebook: the `plugins/video.php` player for the public post URL.
 * - Instagram: the `/embed/` player for reels/posts/tv.
 *
 * Plain links and images are never embedded.
 */
export function buildMotivationEmbedSrc(item: Pick<MotivationItem, "provider" | "url">): string | null {
  if (!item.url) return null;

  if (item.provider === "youtube") {
    const parsed = parseYouTubeUrl(item.url);
    if (!parsed || parsed.videoId.startsWith("PL_")) return null;
    return `https://www.youtube.com/embed/${parsed.videoId}?rel=0&modestbranding=1&playsinline=1`;
  }

  if (item.provider === "tiktok") {
    const id = tiktokVideoId(item.url);
    if (!id) return null;
    // The current official TikTok player (`player/v1`); the older `embed/v2`
    // endpoint is refused for most videos since 2025.
    return `https://www.tiktok.com/player/v1/${id}`;
  }

  if (item.provider === "facebook") {
    const params = new URLSearchParams({
      href: item.url,
      show_text: "false",
      width: "560",
    });
    return `https://www.facebook.com/plugins/video.php?${params.toString()}`;
  }

  if (item.provider === "instagram") {
    const shortcode = instagramShortcode(item.url);
    if (!shortcode) return null;
    return `https://www.instagram.com/${shortcode.kind}/${shortcode.code}/embed/`;
  }

  return null;
}

/** Vertical providers need a 9:16 frame; everything else uses 16:9. */
export function motivationEmbedIsVertical(
  item: Pick<MotivationItem, "provider" | "url">,
): boolean {
  if (!item.url) return false;
  if (item.provider === "tiktok") return tiktokVideoId(item.url) !== null;
  if (item.provider === "instagram") {
    const shortcode = instagramShortcode(item.url);
    return shortcode?.kind === "reel" || shortcode?.kind === "tv";
  }
  return false;
}

/** Thumbnail for link cards. Uploaded images resolve through a signed URL instead. */
export function motivationThumbnail(item: Pick<MotivationItem, "provider" | "kind" | "url">): string | null {
  if (!item.url) return null;
  if (item.provider === "youtube") {
    const parsed = parseYouTubeUrl(item.url);
    if (parsed && !parsed.videoId.startsWith("PL_")) {
      return `https://i.ytimg.com/vi/${parsed.videoId}/hqdefault.jpg`;
    }
    return null;
  }
  if (item.kind === "image") return item.url;
  return null;
}

export function providerLabel(provider: MotivationProvider, isVi: boolean): string {
  switch (provider) {
    case "youtube":
      return "YouTube";
    case "tiktok":
      return "TikTok";
    case "facebook":
      return "Facebook";
    case "instagram":
      return "Instagram";
    case "upload":
      return isVi ? "Ảnh đã tải lên" : "Uploaded image";
    default:
      return isVi ? "Liên kết" : "Link";
  }
}

export function kindLabel(kind: MotivationKind, isVi: boolean): string {
  if (kind === "video") return isVi ? "Video" : "Video";
  if (kind === "image") return isVi ? "Ảnh" : "Image";
  return isVi ? "Liên kết" : "Link";
}

/** Title suggestion shown in the add-form: "Video YouTube · dQw4w9WgXcQ". */
export function defaultTitleFor(parsed: ParsedMotivationLink, isVi: boolean): string {
  const provider = providerLabel(parsed.provider, isVi);
  const kind = kindLabel(parsed.kind, isVi);
  const suffix = parsed.videoId ? parsed.videoId : "";
  return suffix ? `${kind} ${provider} · ${suffix}` : `${kind} ${provider}`;
}

export function normalizeTags(input: string | string[] | null | undefined): string[] {
  const rawList = Array.isArray(input) ? input : String(input ?? "").split(",");
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const entry of rawList) {
    const tag = String(entry ?? "").trim().toLowerCase();
    if (!tag) continue;
    if (seen.has(tag)) continue;
    seen.add(tag);
    tags.push(tag.slice(0, MOTIVATION_TAG_MAX));
    if (tags.length >= MOTIVATION_MAX_TAGS) break;
  }
  return tags;
}

export type MotivationInputErrorCode =
  | "invalid_title"
  | "invalid_note"
  | "invalid_url"
  | "invalid_source"
  | "invalid_kind"
  | "invalid_provider"
  | "invalid_tag"
  | "too_many_tags";

/** Mirrors the RPC checks so the form can explain the problem before calling the server. */
export function validateMotivationInput(input: {
  title?: string | null;
  url?: string | null;
  storagePath?: string | null;
  note?: string | null;
  tags?: string[] | null;
  kind?: string | null;
  provider?: string | null;
}): MotivationInputErrorCode | null {
  const title = (input.title ?? "").trim();
  if (title.length < 1 || title.length > MOTIVATION_TITLE_MAX) return "invalid_title";

  const note = (input.note ?? "").trim();
  if (note.length > MOTIVATION_NOTE_MAX) return "invalid_note";

  const url = (input.url ?? "").trim();
  const storagePath = (input.storagePath ?? "").trim();
  if (url && storagePath) return "invalid_source";
  if (!url && !storagePath) return "invalid_url";
  if (url) {
    if (!/^https:\/\//i.test(url) || url.length > MOTIVATION_URL_MAX) return "invalid_url";
  }
  if (storagePath && !/^[0-9a-f-]{36}\/[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$/i.test(storagePath)) {
    return "invalid_source";
  }

  if (input.kind && !(MOTIVATION_KINDS as readonly string[]).includes(input.kind)) return "invalid_kind";
  if (input.provider && !(MOTIVATION_PROVIDERS as readonly string[]).includes(input.provider)) {
    return "invalid_provider";
  }

  const rawTags = (input.tags ?? []).map((tag) => String(tag ?? "").trim().toLowerCase()).filter(Boolean);
  if (rawTags.length > MOTIVATION_MAX_TAGS) return "too_many_tags";
  if (rawTags.some((tag) => tag.length > MOTIVATION_TAG_MAX)) return "invalid_tag";
  return null;
}

export function motivationErrorMessage(code: MotivationInputErrorCode, isVi: boolean): string {
  const vi: Record<MotivationInputErrorCode, string> = {
    invalid_title: `Tiêu đề cần 1–${MOTIVATION_TITLE_MAX} ký tự.`,
    invalid_note: `Ghi chú tối đa ${MOTIVATION_NOTE_MAX} ký tự.`,
    invalid_url: "Cần một link https:// hợp lệ.",
    invalid_source: "Mỗi thẻ chỉ nhận một nguồn: link hoặc ảnh đã tải lên.",
    invalid_kind: "Loại thẻ không hợp lệ.",
    invalid_provider: "Nguồn không hợp lệ.",
    invalid_tag: `Mỗi tag tối đa ${MOTIVATION_TAG_MAX} ký tự.`,
    too_many_tags: `Tối đa ${MOTIVATION_MAX_TAGS} tag.`,
  };
  const en: Record<MotivationInputErrorCode, string> = {
    invalid_title: `Title needs 1–${MOTIVATION_TITLE_MAX} characters.`,
    invalid_note: `Note is at most ${MOTIVATION_NOTE_MAX} characters.`,
    invalid_url: "A valid https:// link is required.",
    invalid_source: "One source per card: a link or an uploaded image.",
    invalid_kind: "Unknown card kind.",
    invalid_provider: "Unknown provider.",
    invalid_tag: `Each tag is at most ${MOTIVATION_TAG_MAX} characters.`,
    too_many_tags: `At most ${MOTIVATION_MAX_TAGS} tags.`,
  };
  return (isVi ? vi : en)[code];
}

/** djb2 + murmur3 finalizer: without the avalanche the last character wins. */
function hash32(value: string): number {
  let hash = 5381;
  for (let index = 0; index < value.length; index += 1) {
    hash = ((hash << 5) + hash + value.charCodeAt(index)) >>> 0;
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b) >>> 0;
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35) >>> 0;
  hash ^= hash >>> 16;
  return hash >>> 0;
}

/**
 * Deterministic "card of the day" so web and Android show the same nudge even
 * before the server answers (and tests can be fixed to a date).
 */
export function pickNudgeCard(items: MotivationItem[], dayKey: string): MotivationItem | null {
  if (items.length === 0) return null;
  let best: MotivationItem | null = null;
  let bestScore = -1;
  for (const item of items) {
    const score = hash32(`${dayKey}:${item.id}`);
    if (score > bestScore) {
      bestScore = score;
      best = item;
    }
  }
  return best;
}

/** "2026-12-18" in local time, used as the nudge seed. */
export function dayKeyFor(date: Date): string {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function formatViewCount(count: number, isVi: boolean): string {
  const safe = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  return isVi ? `${safe} lượt xem` : `${safe} view${safe === 1 ? "" : "s"}`;
}

/** "Hôm nay" / "Hôm qua" / "3 ngày trước" — keeps the card list readable. */
export function formatLastViewed(
  lastViewedAtMs: number | null,
  nowMs: number,
  isVi: boolean,
): string {
  if (!lastViewedAtMs) return isVi ? "Chưa xem" : "Not opened yet";
  const diff = Math.max(0, nowMs - lastViewedAtMs);
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return isVi ? "Vừa xem" : "Just now";
  if (minutes < 60) return isVi ? `${minutes} phút trước` : `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return isVi ? `${hours} giờ trước` : `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return isVi ? "Hôm qua" : "Yesterday";
  return isVi ? `${days} ngày trước` : `${days} days ago`;
}

export function summarizeStation(stats: MotivationStats, isVi: boolean): string {
  if (stats.total === 0) {
    return isVi
      ? "Chưa có thẻ nào — dán link đầu tiên để bắt đầu."
      : "No cards yet — paste your first link to start.";
  }
  return isVi
    ? `${stats.total} thẻ · ${stats.videos} video · ${stats.images} ảnh · ${stats.views} lượt xem`
    : `${stats.total} cards · ${stats.videos} videos · ${stats.images} images · ${stats.views} views`;
}
