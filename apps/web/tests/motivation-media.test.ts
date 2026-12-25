import assert from "node:assert/strict";
import test from "node:test";
import {
  MOTIVATION_ALLOWED_MIME,
  MOTIVATION_MAX_FILE_BYTES,
  MOTIVATION_TOTAL_CAP_BYTES,
  buildMotivationStoragePath,
  extensionForMime,
  formatBytes,
  isAllowedMime,
  isOwnedStoragePath,
  validateUploadRequest,
} from "../lib/domain/motivation-media.ts";

const USER_A = "11111111-1111-4111-8111-111111111111";
const USER_B = "22222222-2222-4222-8222-222222222222";

test("motivation media: only the five image types are accepted", () => {
  assert.deepEqual([...MOTIVATION_ALLOWED_MIME], [
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
    "image/avif",
  ]);
  assert.equal(isAllowedMime("image/png"), true);
  assert.equal(isAllowedMime("image/svg+xml"), false); // svg có thể chứa script
  assert.equal(isAllowedMime("video/mp4"), false); // video phải là link
  assert.equal(isAllowedMime(null), false);
  assert.equal(extensionForMime("image/jpeg"), "jpg");
  assert.equal(extensionForMime("image/avif"), "avif");
  assert.equal(extensionForMime("application/pdf"), null);
});

test("motivation media: a 5 MB image fits, 5 MB + 1 byte does not", () => {
  assert.equal(
    validateUploadRequest({ contentType: "image/png", sizeBytes: MOTIVATION_MAX_FILE_BYTES, usedBytes: 0 }),
    null,
  );
  assert.equal(
    validateUploadRequest({
      contentType: "image/png",
      sizeBytes: MOTIVATION_MAX_FILE_BYTES + 1,
      usedBytes: 0,
    }),
    "too_large",
  );
  assert.equal(validateUploadRequest({ contentType: "text/plain", sizeBytes: 10, usedBytes: 0 }), "invalid_type");
  assert.equal(validateUploadRequest({ contentType: "image/png", sizeBytes: 0, usedBytes: 0 }), "too_large");
  assert.equal(validateUploadRequest({ contentType: "image/png", sizeBytes: Number.NaN, usedBytes: 0 }), "too_large");
});

test("motivation media: the 500 MB total quota counts what is already stored", () => {
  const almostFull = MOTIVATION_TOTAL_CAP_BYTES - 1024;
  assert.equal(
    validateUploadRequest({ contentType: "image/webp", sizeBytes: 1024, usedBytes: almostFull }),
    null,
  );
  assert.equal(
    validateUploadRequest({ contentType: "image/webp", sizeBytes: 2048, usedBytes: almostFull }),
    "quota_exceeded",
  );
  assert.equal(
    validateUploadRequest({ contentType: "image/webp", sizeBytes: 1024, usedBytes: null }),
    null,
  );
});

test("motivation media: paths always live under the caller's own folder", () => {
  const path = buildMotivationStoragePath(USER_A, "image/png", "00000000-0000-4000-8000-000000000001");
  assert.equal(path, `${USER_A}/00000000-0000-4000-8000-000000000001.png`);
  assert.equal(buildMotivationStoragePath(USER_A, "video/mp4", "abcd1234"), null);
  assert.equal(buildMotivationStoragePath("", "image/png", "abcd1234"), null);
  assert.equal(buildMotivationStoragePath(USER_A, "image/png", "abc"), null);

  assert.equal(isOwnedStoragePath(USER_A, `${USER_A}/cover.png`), true);
  assert.equal(isOwnedStoragePath(USER_A, `${USER_B}/cover.png`), false);
  assert.equal(isOwnedStoragePath(USER_A, `${USER_A}/../${USER_B}/cover.png`), false);
  assert.equal(isOwnedStoragePath(USER_A, `/${USER_A}/cover.png`), false);
  assert.equal(isOwnedStoragePath(USER_A, ""), false);
});

test("motivation media: byte sizes read like a Vietnamese storage line", () => {
  assert.equal(formatBytes(0), "0 B");
  assert.equal(formatBytes(512), "512 B");
  assert.equal(formatBytes(1024), "1 KB");
  assert.equal(formatBytes(2 * 1024 * 1024), "2,0 MB");
  assert.equal(formatBytes(MOTIVATION_TOTAL_CAP_BYTES), "500,0 MB");
});
