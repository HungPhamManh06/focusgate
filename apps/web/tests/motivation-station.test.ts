import assert from "node:assert/strict";
import test from "node:test";
import {
  MOTIVATION_MAX_TAGS,
  MOTIVATION_NOTE_MAX,
  MotivationLinkError,
  buildMotivationEmbedSrc,
  dayKeyFor,
  instagramShortcode,
  motivationEmbedIsVertical,
  tiktokVideoId,
  defaultTitleFor,
  formatLastViewed,
  formatViewCount,
  motivationErrorMessage,
  motivationThumbnail,
  normalizeTags,
  parseMotivationLink,
  pickNudgeCard,
  providerLabel,
  summarizeStation,
  validateMotivationInput,
  type MotivationItem,
} from "../lib/domain/motivation-station.ts";

const USER_A = "11111111-1111-4111-8111-111111111111";

function item(overrides: Partial<MotivationItem> = {}): MotivationItem {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    title: "Bài nói truyền cảm hứng",
    url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    storagePath: null,
    kind: "video",
    provider: "youtube",
    note: null,
    tags: [],
    pinned: false,
    viewCount: 0,
    lastViewedAtMs: null,
    createdAtMs: 0,
    ...overrides,
  };
}

test("motivation link: every YouTube format becomes a video card", () => {
  const watch = parseMotivationLink(
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ&utm_source=share&utm_medium=copy&si=abc123",
  );
  assert.equal(watch.provider, "youtube");
  assert.equal(watch.kind, "video");
  assert.equal(watch.videoId, "dQw4w9WgXcQ");
  // Tracking params are stripped so the same video is never stored twice.
  assert.equal(watch.url, "https://www.youtube.com/watch?v=dQw4w9WgXcQ");

  const short = parseMotivationLink("https://youtu.be/dQw4w9WgXcQ?t=42");
  assert.equal(short.videoId, "dQw4w9WgXcQ");
  assert.equal(short.provider, "youtube");

  const shorts = parseMotivationLink("https://www.youtube.com/shorts/dQw4w9WgXcQ");
  assert.equal(shorts.videoId, "dQw4w9WgXcQ");

  // Pure playlist: kept as a video link but not embeddable.
  const playlist = parseMotivationLink("https://www.youtube.com/playlist?list=PL1234567890abcdef");
  assert.equal(playlist.provider, "youtube");
  assert.equal(playlist.videoId, null);
});

test("motivation link: TikTok, Facebook and Instagram are recognised", () => {
  assert.deepEqual(parseMotivationLink("https://www.tiktok.com/@coach/video/7301234567890123456").provider, "tiktok");
  assert.equal(parseMotivationLink("https://vm.tiktok.com/ZMabc123/").kind, "video");
  assert.equal(parseMotivationLink("https://fb.watch/abcDEF123/").provider, "facebook");
  assert.equal(parseMotivationLink("https://www.facebook.com/watch?v=123456").provider, "facebook");

  const reel = parseMotivationLink("https://www.instagram.com/reel/Cx1y2z3AbCd/?igshid=xyz");
  assert.equal(reel.provider, "instagram");
  assert.equal(reel.kind, "video");
  assert.equal(reel.url, "https://www.instagram.com/reel/Cx1y2z3AbCd/");

  // A /p/ post is not necessarily a video.
  assert.equal(parseMotivationLink("https://www.instagram.com/p/Cx1y2z3AbCd/").kind, "link");
});

test("motivation link: direct images are detected, anything else stays a link", () => {
  assert.equal(parseMotivationLink("https://i.imgur.com/abc123.jpg").kind, "image");
  assert.equal(parseMotivationLink("https://example.com/banner.PNG").kind, "image");
  assert.equal(parseMotivationLink("https://pbs.twimg.com/media/abc.jpg").kind, "image");
  assert.equal(parseMotivationLink("https://example.com/bai-viet").kind, "link");
  assert.equal(parseMotivationLink("https://example.com/bai-viet").provider, "other");
});

test("motivation link: unsafe or broken input is refused with a clear code", () => {
  for (const bad of ["", "   "]) {
    assert.throws(() => parseMotivationLink(bad), (error: unknown) => {
      assert.ok(error instanceof MotivationLinkError);
      assert.equal(error.code, "invalid_url");
      return true;
    });
  }
  for (const danger of ["javascript:alert(1)", "data:text/html;base64,PHNjcmlwdD4=", "file:///etc/passwd"]) {
    assert.throws(() => parseMotivationLink(danger), (error: unknown) => {
      assert.ok(error instanceof MotivationLinkError);
      assert.equal(error.code, "invalid_url");
      return true;
    });
  }
  assert.throws(() => parseMotivationLink("http://example.com/clip"), (error: unknown) => {
    assert.ok(error instanceof MotivationLinkError);
    assert.equal(error.code, "insecure_url");
    return true;
  });
  // A scheme-less paste is treated as https, like the browser does.
  assert.equal(parseMotivationLink("youtu.be/dQw4w9WgXcQ").videoId, "dQw4w9WgXcQ");
  assert.throws(() => parseMotivationLink(`https://example.com/${"x".repeat(2050)}`));
});

test("motivation link: embed and thumbnail only where they actually work", () => {
  const youtube = item();
  assert.equal(
    buildMotivationEmbedSrc(youtube),
    "https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0&modestbranding=1&playsinline=1",
  );
  assert.equal(motivationThumbnail(youtube), "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg");
  assert.equal(motivationEmbedIsVertical(youtube), false);

  // TikTok plays inline through the official vertical player (needs the numeric id).
  const tiktok = item({ provider: "tiktok", url: "https://www.tiktok.com/@x/video/7301234567890123456" });
  assert.equal(tiktokVideoId(tiktok.url), "7301234567890123456");
  assert.equal(buildMotivationEmbedSrc(tiktok), "https://www.tiktok.com/player/v1/7301234567890123456");
  assert.equal(motivationEmbedIsVertical(tiktok), true);
  assert.equal(motivationThumbnail(tiktok), null);

  // `vm.tiktok.com/...` shortlinks carry no id: keep opening the app/browser.
  const shortlink = item({ provider: "tiktok", url: "https://vm.tiktok.com/ZMabc123/" });
  assert.equal(tiktokVideoId(shortlink.url), null);
  assert.equal(buildMotivationEmbedSrc(shortlink), null);

  // Facebook public videos use the plugins player.
  const facebook = item({ provider: "facebook", url: "https://www.facebook.com/watch/?v=1234567890" });
  assert.ok(buildMotivationEmbedSrc(facebook)?.startsWith("https://www.facebook.com/plugins/video.php?"));
  assert.ok(buildMotivationEmbedSrc(facebook)?.includes(encodeURIComponent(facebook.url!)));
  assert.equal(motivationEmbedIsVertical(facebook), false);

  // Instagram reels/posts embed; a profile URL cannot.
  assert.deepEqual(instagramShortcode("https://www.instagram.com/reel/Cxyz123/"), { kind: "reel", code: "Cxyz123" });
  assert.deepEqual(instagramShortcode("https://www.instagram.com/p/Cabc_9/"), { kind: "p", code: "Cabc_9" });
  assert.equal(instagramShortcode("https://www.instagram.com/someone"), null);
  const reel = item({ provider: "instagram", url: "https://www.instagram.com/reel/Cxyz123/" });
  assert.equal(buildMotivationEmbedSrc(reel), "https://www.instagram.com/reel/Cxyz123/embed/");
  assert.equal(motivationEmbedIsVertical(reel), true);
  const post = item({ provider: "instagram", kind: "link", url: "https://www.instagram.com/p/Cabc_9/" });
  assert.equal(buildMotivationEmbedSrc(post), "https://www.instagram.com/p/Cabc_9/embed/");
  assert.equal(motivationEmbedIsVertical(post), false);
  assert.equal(buildMotivationEmbedSrc(item({ provider: "instagram", url: "https://www.instagram.com/someone" })), null);

  const image = item({ kind: "image", provider: "other", url: "https://i.imgur.com/abc.png" });
  assert.equal(buildMotivationEmbedSrc(image), null);
  assert.equal(motivationThumbnail(image), "https://i.imgur.com/abc.png");

  // A plain link has nothing to embed.
  const plain = item({ kind: "link", provider: "other", url: "https://example.com/post" });
  assert.equal(buildMotivationEmbedSrc(plain), null);
  assert.equal(motivationEmbedIsVertical(plain), false);

  const upload = item({ kind: "image", provider: "upload", url: null, storagePath: `${USER_A}/x.png` });
  assert.equal(motivationThumbnail(upload), null);

  assert.equal(providerLabel("tiktok", true), "TikTok");
  assert.equal(providerLabel("upload", true), "Ảnh đã tải lên");
  assert.equal(defaultTitleFor(parseMotivationLink("https://youtu.be/dQw4w9WgXcQ"), true), "Video YouTube · dQw4w9WgXcQ");
});

test("motivation tags: lowercased, deduped, capped like the database", () => {
  assert.deepEqual(normalizeTags(" Focus, focus , ,Startup "), ["focus", "startup"]);
  assert.deepEqual(normalizeTags(["A", "a", "B"]), ["a", "b"]);
  assert.equal(normalizeTags(Array.from({ length: 12 }, (_, index) => `tag${index}`)).length, MOTIVATION_MAX_TAGS);
  assert.equal(normalizeTags(["x".repeat(40)])[0]?.length, 20);
  assert.deepEqual(normalizeTags(null), []);
});

test("motivation input: validation matches the SQL constraints", () => {
  assert.equal(validateMotivationInput({ title: "Snack", url: "https://a.test/x" }), null);
  assert.equal(validateMotivationInput({ title: "", url: "https://a.test/x" }), "invalid_title");
  assert.equal(validateMotivationInput({ title: "x".repeat(121), url: "https://a.test/x" }), "invalid_title");
  assert.equal(validateMotivationInput({ title: "ok", url: "https://a.test/x", note: "n".repeat(MOTIVATION_NOTE_MAX + 1) }), "invalid_note");
  assert.equal(validateMotivationInput({ title: "ok" }), "invalid_url");
  assert.equal(validateMotivationInput({ title: "ok", url: "http://a.test/x" }), "invalid_url");
  assert.equal(
    validateMotivationInput({ title: "ok", url: "https://a.test/x", storagePath: `${USER_A}/x.png` }),
    "invalid_source",
  );
  assert.equal(
    validateMotivationInput({ title: "ok", storagePath: "not-a-uuid/x.png" }),
    "invalid_source",
  );
  assert.equal(validateMotivationInput({ title: "ok", url: "https://a.test/x", kind: "audio" }), "invalid_kind");
  assert.equal(validateMotivationInput({ title: "ok", url: "https://a.test/x", provider: "x" }), "invalid_provider");
  assert.equal(
    validateMotivationInput({ title: "ok", url: "https://a.test/x", tags: Array.from({ length: 9 }, (_, i) => `t${i}`) }),
    "too_many_tags",
  );
  assert.equal(validateMotivationInput({ title: "ok", url: "https://a.test/x", tags: ["x".repeat(21)] }), "invalid_tag");
  assert.match(motivationErrorMessage("invalid_title", true), /Tiêu đề/);
  assert.match(motivationErrorMessage("invalid_title", false), /Title/);
});

test("motivation nudge: the same day always shows the same card", () => {
  const items = [
    item({ id: "a" }),
    item({ id: "b" }),
    item({ id: "c" }),
    item({ id: "d" }),
  ];
  const monday = pickNudgeCard(items, "2026-12-18");
  const mondayAgain = pickNudgeCard([...items].reverse(), "2026-12-18");
  assert.equal(monday?.id, mondayAgain?.id);
  assert.ok(items.some((entry) => entry.id === monday?.id));

  const seen = new Set<string>();
  for (let day = 1; day <= 20; day += 1) {
    const card = pickNudgeCard(items, `2026-12-${String(day).padStart(2, "0")}`);
    assert.ok(card);
    seen.add(card!.id);
  }
  assert.ok(seen.size > 1, "the nudge should move across days");

  assert.equal(pickNudgeCard([], "2026-12-18"), null);
  assert.equal(dayKeyFor(new Date(2026, 11, 8, 23, 59)), "2026-12-08");
});

test("motivation copy: views, recency and stats read naturally in both languages", () => {
  assert.equal(formatViewCount(0, true), "0 lượt xem");
  assert.equal(formatViewCount(1, false), "1 view");
  assert.equal(formatViewCount(7, false), "7 views");

  const now = 1_800_000_000_000;
  assert.equal(formatLastViewed(null, now, true), "Chưa xem");
  assert.equal(formatLastViewed(now - 30_000, now, true), "Vừa xem");
  assert.equal(formatLastViewed(now - 5 * 60_000, now, true), "5 phút trước");
  assert.equal(formatLastViewed(now - 3 * 3_600_000, now, false), "3h ago");
  assert.equal(formatLastViewed(now - 26 * 3_600_000, now, true), "Hôm qua");
  assert.equal(formatLastViewed(now - 4 * 24 * 3_600_000, now, false), "4 days ago");

  assert.match(summarizeStation({ total: 0, videos: 0, images: 0, links: 0, pinned: 0, views: 0, lastViewedAtMs: null, tags: [] }, true), /Chưa có thẻ nào/);
  assert.equal(
    summarizeStation({ total: 3, videos: 2, images: 1, links: 0, pinned: 1, views: 9, lastViewedAtMs: null, tags: ["a"] }, true),
    "3 thẻ · 2 video · 1 ảnh · 9 lượt xem",
  );
});
