import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MAX_MUSIC_HISTORY_ITEMS,
  parseYouTubeUrl,
  removeTrackFromHistory,
  togglePinTrack,
  upsertTrackHistory,
  type RoomMusicTrack,
} from "../lib/domain/room-music-history.ts";

describe("room-music-history (v93.0 YouTube Room Jukebox)", () => {
  it("parses all common YouTube URL formats and rejects invalid inputs", () => {
    assert.equal(parseYouTubeUrl("https://www.youtube.com/watch?v=jfKfPfyJRdk")?.videoId, "jfKfPfyJRdk");
    assert.equal(parseYouTubeUrl("https://youtu.be/4xDzrJKXOOY?t=42")?.videoId, "4xDzrJKXOOY");
    assert.equal(parseYouTubeUrl("https://music.youtube.com/watch?v=5yx6BWlEVcY&list=RD1")?.videoId, "5yx6BWlEVcY");
    assert.equal(parseYouTubeUrl("https://www.youtube.com/live/jfKfPfyJRdk?feature=share")?.videoId, "jfKfPfyJRdk");
    assert.equal(parseYouTubeUrl("https://www.youtube.com/shorts/4xDzrJKXOOY")?.videoId, "4xDzrJKXOOY");
    assert.equal(parseYouTubeUrl("jfKfPfyJRdk")?.videoId, "jfKfPfyJRdk");

    assert.equal(parseYouTubeUrl(""), null);
    assert.equal(parseYouTubeUrl("https://example.com/watch?v=jfKfPfyJRdk"), null);
    assert.equal(parseYouTubeUrl("not a url at all"), null);
  });

  it("upserts history without duplicates, increments playCount, preserves pins and caps at 30", () => {
    let history: RoomMusicTrack[] = [];
    history = upsertTrackHistory(history, { videoId: "jfKfPfyJRdk", title: "Lofi Girl" }, 1000);
    history = upsertTrackHistory(history, { videoId: "4xDzrJKXOOY", title: "Synthwave" }, 2000);
    assert.equal(history.length, 2);
    assert.equal(history[0]?.videoId, "4xDzrJKXOOY");

    // Replay first track -> moves to top and playCount becomes 2
    history = upsertTrackHistory(history, { videoId: "jfKfPfyJRdk", title: "Lofi Girl" }, 3000);
    assert.equal(history.length, 2);
    assert.equal(history[0]?.videoId, "jfKfPfyJRdk");
    assert.equal(history[0]?.playCount, 2);

    // Pin older track -> pinned track stays at top even when newer unpinned tracks arrive
    history = togglePinTrack(history, "4xDzrJKXOOY");
    assert.equal(history[0]?.videoId, "4xDzrJKXOOY");
    assert.equal(history[0]?.pinned, true);

    // Fill beyond MAX_MUSIC_HISTORY_ITEMS
    for (let i = 0; i < 35; i++) {
      const id = `TrackId00${String(i).padStart(2, "0")}`;
      history = upsertTrackHistory(history, { videoId: id, title: `Track ${i}` }, 5000 + i * 10);
    }
    assert.equal(history.length, MAX_MUSIC_HISTORY_ITEMS);
    assert.equal(history[0]?.videoId, "4xDzrJKXOOY"); // pinned track preserved!

    // Remove track cleanly
    history = removeTrackFromHistory(history, "4xDzrJKXOOY");
    assert.equal(history.some((t) => t.videoId === "4xDzrJKXOOY"), false);
  });
});
