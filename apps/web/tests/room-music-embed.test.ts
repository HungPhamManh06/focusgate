import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildYouTubeCommand,
  buildYouTubeEmbedSrc,
  buildYouTubeHandshake,
  describeYouTubeError,
  isFatalYouTubeError,
  parseYouTubePlayerMessage,
  YOUTUBE_EMBED_ORIGIN,
  YOUTUBE_HANDSHAKE_DELAYS_MS,
} from "../lib/domain/room-music-embed.ts";

describe("room-music-embed (YouTube widget transport)", () => {
  it("builds an embed URL that actually opens the JS command channel", () => {
    const src = buildYouTubeEmbedSrc(
      { videoId: "jfKfPfyJRdk" },
      { origin: "https://focusgate.app" },
    );
    assert.ok(src.startsWith(`${YOUTUBE_EMBED_ORIGIN}/embed/jfKfPfyJRdk?`));
    const params = new URL(src).searchParams;
    // Both are mandatory: without enablejsapi the player ignores postMessage, and
    // without origin YouTube refuses to open the channel at all.
    assert.equal(params.get("enablejsapi"), "1");
    assert.equal(params.get("origin"), "https://focusgate.app");
    assert.equal(params.get("autoplay"), "1");
    // Mobile Safari needs playsinline or it hijacks playback into fullscreen.
    assert.equal(params.get("playsinline"), "1");
    assert.equal(params.get("rel"), "0");
    assert.equal(params.get("list"), null);
  });

  it("keeps a video inside a playlist, and uses videoseries for a playlist-only link", () => {
    const inPlaylist = new URL(
      buildYouTubeEmbedSrc({ videoId: "5yx6BWlEVcY", playlistId: "PL1234567890abcd" }),
    ).searchParams;
    assert.equal(inPlaylist.get("list"), "PL1234567890abcd");

    const playlistOnly = buildYouTubeEmbedSrc({
      videoId: "PL_9876543210wxyz",
      playlistId: "PL9876543210wxyz",
    });
    assert.ok(playlistOnly.startsWith(`${YOUTUBE_EMBED_ORIGIN}/embed/videoseries?`));
    assert.equal(new URL(playlistOnly).searchParams.get("list"), "PL9876543210wxyz");
    assert.ok(!playlistOnly.includes("PL_9876543210wxyz"));
  });

  it("omits origin when the caller has none (SSR) but keeps the channel enabled", () => {
    const params = new URL(buildYouTubeEmbedSrc({ videoId: "4xDzrJKXOOY" })).searchParams;
    assert.equal(params.get("origin"), null);
    assert.equal(params.get("enablejsapi"), "1");
  });

  it("emits the handshake before commands, and retries it over several seconds", () => {
    assert.deepEqual(JSON.parse(buildYouTubeHandshake()), {
      event: "listening",
      id: 1,
      channel: "widget",
    });
    assert.deepEqual(JSON.parse(buildYouTubeCommand("setVolume", [65])), {
      event: "command",
      func: "setVolume",
      args: [65],
    });
    assert.equal(YOUTUBE_HANDSHAKE_DELAYS_MS[0], 0);
    assert.ok(YOUTUBE_HANDSHAKE_DELAYS_MS.length >= 4);
    assert.ok(YOUTUBE_HANDSHAKE_DELAYS_MS.at(-1)! >= 3_000);
  });

  it("reads both state message shapes plus errors, and ignores noise", () => {
    assert.deepEqual(parseYouTubePlayerMessage('{"event":"onStateChange","info":1}'), {
      event: "onStateChange",
      playerState: 1,
    });
    assert.deepEqual(
      parseYouTubePlayerMessage({
        event: "infoDelivery",
        info: { playerState: 3, currentTime: 12.5 },
      }),
      { event: "infoDelivery", playerState: 3 },
    );
    assert.deepEqual(parseYouTubePlayerMessage('{"event":"onError","info":150}'), {
      event: "onError",
      errorCode: 150,
    });
    // Unknown numeric states must not be treated as a player state.
    assert.deepEqual(parseYouTubePlayerMessage('{"event":"onStateChange","info":7}'), {
      event: "onStateChange",
    });
    assert.deepEqual(parseYouTubePlayerMessage('{"event":"initialDelivery","info":{"x":1}}'), {
      event: "initialDelivery",
    });
    assert.equal(parseYouTubePlayerMessage("not json"), null);
    assert.equal(parseYouTubePlayerMessage(null), null);
    assert.equal(parseYouTubePlayerMessage({ info: 1 }), null);
  });

  it("classifies refused embeds versus transient player errors", () => {
    for (const code of [2, 5, 100, 101, 150]) assert.equal(isFatalYouTubeError(code), true);
    for (const code of [0, 1, 3, 123]) assert.equal(isFatalYouTubeError(code), false);
    assert.equal(isFatalYouTubeError(undefined), false);

    assert.match(describeYouTubeError(150, true) ?? "", /không cho phép phát nhúng/);
    assert.match(describeYouTubeError(101, false) ?? "", /blocks embedding/);
    assert.match(describeYouTubeError(5, true) ?? "", /lỗi/);
    assert.equal(describeYouTubeError(undefined, true), null);
  });
});
