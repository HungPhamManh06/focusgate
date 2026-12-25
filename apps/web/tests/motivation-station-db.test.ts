import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { applyLocalMigrations } from "../lib/db/migrations.ts";

/**
 * Motivation Station (migration 0052) — integration checks against the real
 * migrations, driving the exact SQL that `lib/data/motivation.ts` issues in
 * local mode. The point is the wire contract: positional arguments, the
 * `text[]` literal for tags, camelCase JSON keys the mappers read, and the
 * daily nudge. RPC semantics themselves are covered by `scripts/verify-db.mjs`.
 */

// Resolve from this file so the suite works from the repo root and from apps/web.
const WEB_ROOT = path.resolve(import.meta.dirname, "..");
const REPO_ROOT = path.resolve(WEB_ROOT, "../..");
const MIGRATIONS_DIR = path.join(REPO_ROOT, "supabase", "migrations");
const BOOTSTRAP_SQL = path.join(WEB_ROOT, "lib", "db", "local", "bootstrap.sql");

const USER_A = "61000000-0000-4000-8000-0000000000a1";
const USER_B = "61000000-0000-4000-8000-0000000000b2";

async function createDb(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(await readFile(BOOTSTRAP_SQL, "utf8"));
  await applyLocalMigrations(db, MIGRATIONS_DIR);
  for (const userId of [USER_A, USER_B]) {
    await db.query(
      `insert into auth.users (id, email, raw_user_meta_data)
       values ($1, $2, '{"display_name":"Motivation"}'::jsonb)`,
      [userId, `${userId}@focusgate.local`],
    );
  }
  return db;
}

async function asUser<T>(db: PGlite, userId: string, fn: () => Promise<T>): Promise<T> {
  await db.exec("reset role; set role authenticated;");
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [userId]);
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
  }
}

async function rpc<T>(db: PGlite, sql: string, params: unknown[]): Promise<T> {
  const result = await db.query<{ result: T }>(`select public.${sql} as result`, params);
  return result.rows[0]?.result as T;
}

interface ItemRow {
  id: string;
  title: string;
  url: string | null;
  storagePath: string | null;
  kind: string;
  provider: string;
  note: string | null;
  tags: string[];
  pinned: boolean;
  viewCount: number;
  lastViewedAtMs: number | null;
  createdAtMs: number;
}

interface SnapshotRow {
  items: ItemRow[];
  stats: {
    total: number;
    videos: number;
    images: number;
    links: number;
    pinned: number;
    views: number;
    lastViewedAtMs: number | null;
    tags: string[];
  };
}

const upsertSql =
  "rpc_motivation_upsert_item($1, $2, $3, $4, $5, $6, $7::text[], $8, $9)";

const db = await createDb();

test("motivation db: upsert with a text[] literal stores camelCase-ready tags", async () => {
  const item = await asUser(db, USER_A, () =>
    rpc<ItemRow>(db, upsertSql, [
      null,
      "Bài nói truyền cảm hứng",
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      "video",
      "youtube",
      "Nghe lúc tụt mood",
      "{focus,startup}",
      null,
      null,
    ]),
  );
  assert.equal(item.title, "Bài nói truyền cảm hứng");
  assert.equal(item.kind, "video");
  assert.equal(item.provider, "youtube");
  assert.deepEqual(item.tags, ["focus", "startup"]);
  assert.equal(item.viewCount, 0);
  assert.equal(item.url, "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  assert.equal(typeof item.createdAtMs, "number");

  const emptyTags = await asUser(db, USER_A, () =>
    rpc<ItemRow>(db, upsertSql, [
      null,
      "Ảnh tự chụp",
      null,
      "image",
      "upload",
      null,
      "{}",
      false,
      `${USER_A}/cover-1.png`,
    ]),
  );
  assert.deepEqual(emptyTags.tags, []);
  assert.equal(emptyTags.storagePath, `${USER_A}/cover-1.png`);

  const snapshot = await asUser(db, USER_A, () =>
    rpc<SnapshotRow>(db, "rpc_motivation_get($1, $2, $3)", [null, null, null]),
  );
  assert.equal(snapshot.items.length, 2);
  assert.equal(snapshot.stats.total, 2);
  assert.equal(snapshot.stats.videos, 1);
  assert.equal(snapshot.stats.images, 1);
  assert.deepEqual(snapshot.stats.tags, ["focus", "note", "startup"].filter((tag) => tag !== "note"));

  const filtered = await asUser(db, USER_A, () =>
    rpc<SnapshotRow>(db, "rpc_motivation_get($1, $2, $3)", ["video", null, null]),
  );
  assert.equal(filtered.items.length, 1);
  assert.equal(filtered.items[0]?.provider, "youtube");

  const byTag = await asUser(db, USER_A, () =>
    rpc<SnapshotRow>(db, "rpc_motivation_get($1, $2, $3)", [null, "focus", null]),
  );
  assert.equal(byTag.items.length, 1);

  const byQuery = await asUser(db, USER_A, () =>
    rpc<SnapshotRow>(db, "rpc_motivation_get($1, $2, $3)", [null, null, "tụt mood"]),
  );
  assert.equal(byQuery.items.length, 1);
});

test("motivation db: duplicate links and unsafe sources are rejected", async () => {
  await assert.rejects(
    () =>
      asUser(db, USER_A, () =>
        rpc<ItemRow>(db, upsertSql, [
          null,
          "Trùng",
          "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
          "video",
          "youtube",
          null,
          "{}",
          null,
          null,
        ]),
      ),
    /duplicate_url/,
  );

  await assert.rejects(
    () =>
      asUser(db, USER_A, () =>
        rpc<ItemRow>(db, upsertSql, [
          null,
          "Không bảo mật",
          "http://example.com/clip",
          "link",
          "other",
          null,
          "{}",
          null,
          null,
        ]),
      ),
    /invalid_url/,
  );

  await assert.rejects(
    () =>
      asUser(db, USER_A, () =>
        rpc<ItemRow>(db, upsertSql, [
          null,
          "Trộm thư mục",
          null,
          "image",
          "upload",
          null,
          "{}",
          null,
          `${USER_B}/stolen.png`,
        ]),
      ),
    /invalid_storage_path/,
  );
});

test("motivation db: pin, view, random and the once-a-day nudge", async () => {
  const snapshot = await asUser(db, USER_A, () =>
    rpc<SnapshotRow>(db, "rpc_motivation_get($1, $2, $3)", [null, null, null]),
  );
  const video = snapshot.items.find((entry) => entry.kind === "video");
  const image = snapshot.items.find((entry) => entry.kind === "image");
  assert.ok(video && image);

  const pinned = await asUser(db, USER_A, () =>
    rpc<ItemRow>(db, "rpc_motivation_set_pinned($1, $2)", [image.id, true]),
  );
  assert.equal(pinned.pinned, true);
  const afterPin = await asUser(db, USER_A, () =>
    rpc<SnapshotRow>(db, "rpc_motivation_get($1, $2, $3)", [null, null, null]),
  );
  assert.equal(afterPin.items[0]?.id, image.id);
  assert.equal(afterPin.stats.pinned, 1);

  const viewed = await asUser(db, USER_A, () =>
    rpc<{ viewCount: number; lastViewedAtMs: number }>(db, "rpc_motivation_mark_viewed($1)", [video.id]),
  );
  assert.equal(viewed.viewCount, 1);
  assert.equal(typeof viewed.lastViewedAtMs, "number");

  const random = await asUser(db, USER_A, () => rpc<ItemRow>(db, "rpc_motivation_random($1)", ["video"]));
  assert.equal(random.id, video.id);

  const first = await asUser(db, USER_A, () =>
    rpc<{ item: ItemRow | null; shownToday: boolean; nudgeEnabled: boolean }>(db, "rpc_motivation_nudge()", []),
  );
  assert.ok(first.item);
  assert.equal(first.shownToday, false);
  assert.equal(first.nudgeEnabled, true);

  const second = await asUser(db, USER_A, () =>
    rpc<{ item: ItemRow | null; shownToday: boolean; nudgeEnabled: boolean }>(db, "rpc_motivation_nudge()", []),
  );
  assert.equal(second.shownToday, true);
  assert.equal(second.item?.id, first.item?.id);

  const disabled = await asUser(db, USER_A, () =>
    rpc<{ nudgeEnabled: boolean }>(db, "rpc_motivation_set_nudge($1)", [false]),
  );
  assert.equal(disabled.nudgeEnabled, false);
  const quiet = await asUser(db, USER_A, () =>
    rpc<{ item: ItemRow | null; shownToday: boolean; nudgeEnabled: boolean }>(db, "rpc_motivation_nudge()", []),
  );
  assert.equal(quiet.item, null);
  assert.equal(quiet.nudgeEnabled, false);
  await asUser(db, USER_A, () => rpc<{ nudgeEnabled: boolean }>(db, "rpc_motivation_set_nudge($1)", [true]));
});

test("motivation db: archive hides a card without losing its history", async () => {
  const snapshot = await asUser(db, USER_A, () =>
    rpc<SnapshotRow>(db, "rpc_motivation_get($1, $2, $3)", [null, null, null]),
  );
  const video = snapshot.items.find((entry) => entry.kind === "video");
  assert.ok(video);

  const archived = await asUser(db, USER_A, () =>
    rpc<ItemRow>(db, "rpc_motivation_archive_item($1, $2)", [video.id, true]),
  );
  assert.equal(archived.id, video.id);

  const after = await asUser(db, USER_A, () =>
    rpc<SnapshotRow>(db, "rpc_motivation_get($1, $2, $3)", [null, null, null]),
  );
  assert.equal(after.items.some((entry) => entry.id === video.id), false);
  // Stats only describe the visible catalog; the row itself keeps its history.
  assert.equal(after.stats.total, 1);
  assert.equal(after.stats.videos, 0);

  await db.exec("reset role");
  const kept = await db.query<{ view_count: number; archived: boolean }>(
    "select view_count, archived from public.motivation_items where id = $1",
    [video.id],
  );
  assert.equal(kept.rows[0]?.archived, true);
  assert.equal(kept.rows[0]?.view_count, 1);
});

test("motivation db: another account sees an empty station", async () => {
  const other = await asUser(db, USER_B, () =>
    rpc<SnapshotRow>(db, "rpc_motivation_get($1, $2, $3)", [null, null, null]),
  );
  assert.equal(other.items.length, 0);
  assert.equal(other.stats.total, 0);

  const nudge = await asUser(db, USER_B, () =>
    rpc<{ item: ItemRow | null }>(db, "rpc_motivation_nudge()", []),
  );
  assert.equal(nudge.item, null);

  const rows = await asUser(db, USER_B, async () => {
    const result = await db.query<{ n: number }>("select count(*)::integer as n from public.motivation_items");
    return result.rows[0]?.n ?? -1;
  });
  assert.equal(rows, 0);
});

test.after(async () => {
  await db.close();
});
