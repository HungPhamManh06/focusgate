import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MAX_MUSIC_HISTORY_ITEMS,
  parseYouTubeUrl,
  pickNextTrack,
  pickPrevTrack,
  removeTrackFromHistory,
  setTrackMood,
  togglePinTrack,
  upsertTrackHistory,
  type RoomMusicTrack,
} from "../lib/domain/room-music-history.ts";

describe("room-music-history (v93-v94 YouTube Room Jukebox)", () => {
  it("parses all common YouTube URL formats including playlists and rejects invalid inputs", () => {
    assert.equal(parseYouTubeUrl("https://www.youtube.com/watch?v=jfKfPfyJRdk")?.videoId, "jfKfPfyJRdk");
    assert.equal(parseYouTubeUrl("https://youtu.be/4xDzrJKXOOY?t=42")?.videoId, "4xDzrJKXOOY");
    const withList = parseYouTubeUrl("https://music.youtube.com/watch?v=5yx6BWlEVcY&list=PL1234567890abcd");
    assert.equal(withList?.videoId, "5yx6BWlEVcY");
    assert.equal(withList?.playlistId, "PL1234567890abcd");

    const pureList = parseYouTubeUrl("https://www.youtube.com/playlist?list=PL9876543210wxyz");
    assert.equal(pureList?.playlistId, "PL9876543210wxyz");

    assert.equal(parseYouTubeUrl("https://www.youtube.com/live/jfKfPfyJRdk?feature=share")?.videoId, "jfKfPfyJRdk");
    assert.equal(parseYouTubeUrl("https://www.youtube.com/shorts/4xDzrJKXOOY")?.videoId, "4xDzrJKXOOY");
    assert.equal(parseYouTubeUrl("jfKfPfyJRdk")?.videoId, "jfKfPfyJRdk");

    assert.equal(parseYouTubeUrl(""), null);
    assert.equal(parseYouTubeUrl("https://example.com/watch?v=jfKfPfyJRdk"), null);
    assert.equal(parseYouTubeUrl("not a url at all"), null);
  });

  it("upserts history, preserves pins & mood tags, caps at 30, and picks prev/next/shuffle cleanly", () => {
    let history: RoomMusicTrack[] = [];
    history = upsertTrackHistory(history, { videoId: "jfKfPfyJRdk", title: "Lofi Girl" }, 1000);
    history = upsertTrackHistory(history, { videoId: "4xDzrJKXOOY", title: "Synthwave" }, 2000);
    history = setTrackMood(history, "4xDzrJKXOOY", "gym");

    // Replaying preserves mood & increments playCount
    history = upsertTrackHistory(history, { videoId: "4xDzrJKXOOY", title: "Synthwave" }, 3000);
    assert.equal(history[0]?.mood, "gym");
    assert.equal(history[0]?.playCount, 2);

    // Next / Prev navigation
    assert.equal(
      pickNextTrack(history, "4xDzrJKXOOY", { shuffle: false, loopMode: "all" })?.videoId,
      "jfKfPfyJRdk",
    );
    assert.equal(
      pickNextTrack(history, "jfKfPfyJRdk", { shuffle: false, loopMode: "all" })?.videoId,
      "4xDzrJKXOOY",
    );
    assert.equal(
      pickNextTrack(history, "jfKfPfyJRdk", { shuffle: false, loopMode: "off" }),
      null,
    );
    assert.equal(pickPrevTrack(history, "4xDzrJKXOOY")?.videoId, "jfKfPfyJRdk");
    assert.equal(
      pickNextTrack(history, "4xDzrJKXOOY", { shuffle: true, loopMode: "all", randomRoll: 0.2 })?.videoId,
      "jfKfPfyJRdk",
    );

    // Pinning + 30-item cap
    history = togglePinTrack(history, "jfKfPfyJRdk");
    for (let i = 0; i < 35; i++) {
      const id = `TrackId00${String(i).padStart(2, "0")}`;
      history = upsertTrackHistory(history, { videoId: id, title: `Track ${i}` }, 5000 + i * 10);
    }
    assert.equal(history.length, MAX_MUSIC_HISTORY_ITEMS);
    assert.equal(history[0]?.videoId, "jfKfPfyJRdk");

    history = removeTrackFromHistory(history, "jfKfPfyJRdk");
    assert.equal(history.some((t) => t.videoId === "jfKfPfyJRdk"), false);
  });
});
