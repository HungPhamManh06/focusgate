import "server-only";

import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isSupabaseConfigured } from "@/lib/env";
import { getSupabaseContext } from "@/lib/supabase/data-client";
import {
  MOTIVATION_MAX_FILE_BYTES,
  MOTIVATION_MEDIA_BUCKET,
  MOTIVATION_TOTAL_CAP_BYTES,
  buildMotivationStoragePath,
  isOwnedStoragePath,
  validateUploadRequest,
  type MotivationUploadErrorCode,
} from "@/lib/domain/motivation-media";

export type MotivationStorageErrorCode = MotivationUploadErrorCode | "unauthorized" | "unknown";

export class MotivationStorageError extends Error {
  readonly code: MotivationStorageErrorCode;

  constructor(code: MotivationStorageErrorCode, message: string) {
    super(message);
    this.name = "MotivationStorageError";
    this.code = code;
  }
}

export interface MotivationUploadTicket {
  bucket: string;
  path: string;
  token: string;
  signedUrl: string;
  maxFileBytes: number;
  usedBytes: number;
  capBytes: number;
}

/** Upload only exists when Supabase (and therefore Storage) is configured. */
export function motivationStorageEnabled(): boolean {
  return isSupabaseConfigured();
}

interface UsageRow {
  usedBytes?: number;
  capBytes?: number;
}

async function readUsage(supabase: SupabaseClient): Promise<{ usedBytes: number; capBytes: number }> {
  const { data, error } = await supabase.rpc("rpc_motivation_storage_usage");
  if (error) return { usedBytes: 0, capBytes: MOTIVATION_TOTAL_CAP_BYTES };
  const row = (data ?? {}) as UsageRow;
  return {
    usedBytes: typeof row.usedBytes === "number" ? row.usedBytes : 0,
    capBytes: typeof row.capBytes === "number" ? row.capBytes : MOTIVATION_TOTAL_CAP_BYTES,
  };
}

/**
 * Issues a short-lived signed upload URL so the browser (or Android) PUTs the
 * bytes straight to Storage: no file ever passes through a Next.js route, so
 * the 1 MB server-action body limit is irrelevant and large photos stay fast.
 */
export async function createMotivationUploadTicket(
  input: { contentType: string; sizeBytes: number },
  request?: Request,
): Promise<MotivationUploadTicket> {
  if (!isSupabaseConfigured()) {
    throw new MotivationStorageError("storage_unavailable", "Storage chỉ chạy khi đã cấu hình Supabase.");
  }

  const ctx = await getSupabaseContext(request);
  if (!ctx) {
    throw new MotivationStorageError("unauthorized", "Cần đăng nhập để upload ảnh.");
  }

  const usage = await readUsage(ctx.supabase);
  const problem = validateUploadRequest({
    contentType: input.contentType,
    sizeBytes: input.sizeBytes,
    usedBytes: usage.usedBytes,
  });
  if (problem) {
    const message =
      problem === "invalid_type"
        ? "Chỉ nhận ảnh JPG, PNG, WEBP, GIF hoặc AVIF."
        : problem === "too_large"
          ? "Ảnh tối đa 5 MB."
          : "Đã dùng hết 500 MB dung lượng ảnh.";
    throw new MotivationStorageError(problem, message);
  }

  const path = buildMotivationStoragePath(ctx.userId, input.contentType, randomUUID());
  if (!path) {
    throw new MotivationStorageError("invalid_path", "Không tạo được đường dẫn lưu ảnh.");
  }

  const { data, error } = await ctx.supabase.storage
    .from(MOTIVATION_MEDIA_BUCKET)
    .createSignedUploadUrl(path);

  if (error || !data?.token) {
    throw new MotivationStorageError("unknown", error?.message ?? "Không cấp được vé upload.");
  }

  return {
    bucket: MOTIVATION_MEDIA_BUCKET,
    path,
    token: data.token,
    signedUrl: data.signedUrl,
    maxFileBytes: MOTIVATION_MAX_FILE_BYTES,
    usedBytes: usage.usedBytes,
    capBytes: usage.capBytes,
  };
}

/** Private bucket ⇒ display through a short-lived signed URL, never a public link. */
export async function createMotivationFileUrl(
  path: string,
  request?: Request,
  expiresIn = 3600,
): Promise<string> {
  if (!isSupabaseConfigured()) {
    throw new MotivationStorageError("storage_unavailable", "Storage chỉ chạy khi đã cấu hình Supabase.");
  }

  const ctx = await getSupabaseContext(request);
  if (!ctx) {
    throw new MotivationStorageError("unauthorized", "Cần đăng nhập để xem ảnh.");
  }
  if (!isOwnedStoragePath(ctx.userId, path)) {
    throw new MotivationStorageError("invalid_path", "Đường dẫn ảnh không thuộc tài khoản này.");
  }

  const { data, error } = await ctx.supabase.storage
    .from(MOTIVATION_MEDIA_BUCKET)
    .createSignedUrl(path, expiresIn);

  if (error || !data?.signedUrl) {
    throw new MotivationStorageError("unknown", error?.message ?? "Không tạo được link ảnh.");
  }
  return data.signedUrl;
}

/** Called when an uploaded image is replaced or its card is removed for good. */
export async function deleteMotivationObject(path: string, request?: Request): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  const ctx = await getSupabaseContext(request);
  if (!ctx) return false;
  if (!isOwnedStoragePath(ctx.userId, path)) return false;
  const { error } = await ctx.supabase.storage.from(MOTIVATION_MEDIA_BUCKET).remove([path]);
  return !error;
}
