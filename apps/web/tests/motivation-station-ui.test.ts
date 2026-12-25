import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

/**
 * Phase-3 wiring guards: these are cheap source assertions so a later refactor
 * cannot silently drop the room tab, the /motivation page, the three nudge
 * points, or the signed-upload path (all of which are easy to lose because they
 * live in unrelated files).
 */
const WEB_ROOT = join(import.meta.dirname, "..");
const REPO_ROOT = join(WEB_ROOT, "..", "..");

function read(relative: string): string {
  return readFileSync(join(WEB_ROOT, relative), "utf8");
}

const station = "components/domain/motivation-station";

describe("motivation station UI wiring", () => {
  it("adds the Trạm động lực tab to the GateBuddy room", () => {
    const room = read("components/domain/gatebuddy-sanctuary-room.tsx");
    assert.match(room, /"motivation"/);
    assert.match(room, /MotivationStationPanel/);
    assert.match(room, /MotivationNudgeCard/);
    assert.match(room, /id: "motivation"/);
    // The always-mounted YouTube room player must stay — music cannot be unmounted.
    assert.match(room, /<RoomMusicPlayer visible=\{activeTab === "music"\}/);
  });

  it("exposes /motivation from the app nav", () => {
    const nav = read("components/shell/nav-items.ts");
    assert.match(nav, /href: "\/motivation"/);
    assert.match(nav, /labelVi: "Trạm động lực"/);
    assert.match(nav, /icon: Flame/);
  });

  it("ships the standalone /motivation page with a loading skeleton", () => {
    assert.ok(existsSync(join(WEB_ROOT, "app/(app)/motivation/page.tsx")));
    assert.ok(existsSync(join(WEB_ROOT, "app/(app)/motivation/loading.tsx")));
    const page = read("app/(app)/motivation/page.tsx");
    assert.match(page, /getMotivationStation/);
    assert.match(page, /MotivationLibraryClient/);
    assert.match(page, /force-dynamic/);
  });

  it("wires all three nudge points", () => {
    const debrief = read("components/domain/session-debrief-modal.tsx");
    assert.match(debrief, /MotivationBreakCard/);

    const shop = read("components/domain/reward-shop/reward-shop-panel.tsx");
    assert.match(shop, /href="\/motivation"/);
    assert.match(shop, /Thèm mua gì đó\?/);

    const nudgeCard = read(`${station}/motivation-nudge-card.tsx`);
    assert.match(nudgeCard, /motivationNudgeAction/);
    // "Hide today" must stay a local preference, never a server-side nudge burn.
    assert.match(nudgeCard, /localStorage/);
    assert.doesNotMatch(nudgeCard, /motivationSetNudgeAction/);
  });

  it("uploads images through the phase-6 signed ticket, then saves storagePath", () => {
    const form = read(`${station}/motivation-add-form.tsx`);
    assert.match(form, /\/api\/agent\/motivation\/uploads/);
    assert.match(form, /storagePath/);
    assert.match(form, /kind: "image"/);
    assert.match(form, /provider: "upload"/);
    assert.match(form, /MOTIVATION_MAX_FILE_BYTES/);
  });

  it("plays videos inline and never hides the player to fake a thumbnail", () => {
    const card = read(`${station}/motivation-card.tsx`);
    assert.match(card, /buildMotivationEmbedSrc/);
    // YouTube, TikTok, Facebook and Instagram all embed; vertical players get a
    // 9:16 frame and every non-YouTube player keeps a "open source" fallback.
    assert.match(card, /motivationEmbedIsVertical/);
    assert.match(card, /<iframe/);
    assert.match(card, /Mở trên|Open on/);
    assert.match(card, /\/api\/agent\/motivation\/file/);
    assert.doesNotMatch(card, /display:\s*none|hidden"\)/);
    assert.doesNotMatch(card, /size-px/);

    const engine = read("lib/domain/motivation-station.ts");
    assert.match(engine, /tiktok\.com\/player\/v1/);
    assert.match(engine, /plugins\/video\.php/);
    assert.match(engine, /instagram\.com\/\$\{shortcode\.kind\}/);
  });

  it("keeps the panel filters server-driven (kind, tag, query)", () => {
    const panel = read(`${station}/motivation-station-panel.tsx`);
    assert.match(panel, /motivationLoadAction/);
    assert.match(panel, /kind: kindFilter/);
    assert.match(panel, /tag: tagFilter/);
    assert.match(panel, /motivationRandomAction/);
  });

  it("ships no client-only source of truth for the station", () => {
    const files = [
      `${station}/motivation-card.tsx`,
      `${station}/motivation-add-form.tsx`,
      `${station}/motivation-station-panel.tsx`,
      `${station}/motivation-library-client.tsx`,
      `${station}/motivation-nudge-card.tsx`,
      `${station}/motivation-break-card.tsx`,
    ];
    for (const file of files) {
      const source = read(file);
      assert.match(source, /"use client"/, `${file} must stay a client component`);
    }
    assert.ok(existsSync(join(REPO_ROOT, "apps/web/lib/actions/motivation.ts")));
  });
});
