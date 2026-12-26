/**
 * Upload rules for the Motivation Station media bucket (phase 6).
 *
 * Pure on purpose: the same limits are enforced in the migration (bucket
 * `file_size_limit` / `allowed_mime_types`) and here, so the UI can explain a
 * rejection before a single byte leaves the phone.
 *
 * Chốt với chủ app: chỉ upload ẢNH (video luôn là link), 5 MB mỗi ảnh,
 * 500 MB tổng cho mỗi tài khoản.
 */

export const MOTIVATION_MEDIA_BUCKET = "motivation-media";
export const MOTIVATION_MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MOTIVATION_TOTAL_CAP_BYTES = 500 * 1024 * 1024;

export const MOTIVATION_ALLOWED_MIME = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
] as const;

export type MotivationMediaMime = (typeof MOTIVATION_ALLOWED_MIME)[number];

export type MotivationUploadErrorCode =
  | "invalid_type"
  | "too_large"
  | "quota_exceeded"
  | "invalid_path"
  | "storage_unavailable";

const EXTENSION_BY_MIME: Record<MotivationMediaMime, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};

export function isAllowedMime(value: string | null | undefined): value is MotivationMediaMime {
  if (!value) return false;
  return (MOTIVATION_ALLOWED_MIME as readonly string[]).includes(value);
}

export function extensionForMime(value: string | null | undefined): string | null {
  return isAllowedMime(value) ? EXTENSION_BY_MIME[value] : null;
}

/**
 * Returns the first reason the upload must be refused, or `null` when it fits.
 * `usedBytes` comes from the server (`rpc_motivation_storage_usage`), never
 * from the client's own accounting.
 */
export function validateUploadRequest(input: {
  contentType?: string | null;
  sizeBytes?: number | null;
  usedBytes?: number | null;
}): MotivationUploadErrorCode | null {
  const { contentType, sizeBytes, usedBytes } = input;
  if (!isAllowedMime(contentType)) return "invalid_type";
  if (typeof sizeBytes !== "number" || !Number.isFinite(sizeBytes) || sizeBytes <= 0) return "too_large";
  if (sizeBytes > MOTIVATION_MAX_FILE_BYTES) return "too_large";
  const used = typeof usedBytes === "number" && usedBytes > 0 ? usedBytes : 0;
  if (used + Math.floor(sizeBytes) > MOTIVATION_TOTAL_CAP_BYTES) return "quota_exceeded";
  return null;
}

/** Storage path is always `<user_id>/<file>.<ext>`; the bucket policy matches on that first folder. */
export function buildMotivationStoragePath(
  userId: string,
  contentType: string,
  fileId: string,
): string | null {
  const extension = extensionForMime(contentType);
  if (!extension || !userId || !fileId) return null;
  const safeId = fileId.replace(/[^A-Za-z0-9-]/g, "");
  if (safeId.length < 8) return null;
  return `${userId}/${safeId}.${extension}`;
}

/** True only for paths inside the caller's own folder (defence in depth for signed URLs). */
export function isOwnedStoragePath(userId: string, path: string): boolean {
  if (!userId || !path) return false;
  if (path.includes("..") || path.startsWith("/")) return false;
  const [folder] = path.split("/");
  return folder === userId;
}

/** "4,9 MB" / "512 KB" — vi-VN grouping so the quota line reads naturally. */
export function formatBytes(bytes: number): string {
  const safe = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  if (safe < 1024) return `${safe} B`;
  const kb = safe / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1).replace(".", ",")} MB`;
}
