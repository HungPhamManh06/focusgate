import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  GHOST_BEAT_REWARD_COINS,
  GHOST_DAILY_MAX_COINS,
  GOLD_GHOST_BEAT_REWARD_COINS,
  GHOST_REWARD_STORAGE_KEY,
  createDefaultGhostRewardState,
  evaluateGhostRewards,
  loadGhostRewardState,
} from "../lib/domain/focus-ghost-rewards.ts";

describe("focus-ghost-rewards", () => {
  it("defaults state", () => {
    const s = createDefaultGhostRewardState();
    assert.equal(s.lastRewardDate, null);
    assert.equal(s.ghostWins, 0);
    assert.equal(s.goldWins, 0);
    assert.equal(s.personalBestCelebratedDate, null);
  });

  it("awards 15 coins on first ghost beat", () => {
    const r = evaluateGhostRewards({
      dateKey: "2026-12-24",
      progress: { beatenGhost: true, beatenGold: false, isNewPersonalBest: false },
      storage: null,
    });
    assert.equal(r.coinsAwarded, GHOST_BEAT_REWARD_COINS);
    assert.equal(r.justBeatenGhost, true);
    assert.equal(r.justBeatenGold, false);
    assert.equal(r.state.ghostWins, 1);
  });

  it("awards 30 coins when both beaten", () => {
    const r = evaluateGhostRewards({
      dateKey: "2026-12-24",
      progress: { beatenGhost: true, beatenGold: true, isNewPersonalBest: false },
      storage: null,
    });
    assert.equal(r.coinsAwarded, GHOST_DAILY_MAX_COINS);
    assert.equal(r.justBeatenGhost, true);
    assert.equal(r.justBeatenGold, true);
  });

  it("does not award twice on same date", () => {
    const storage = new Map<string, string>();
    const fake = {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storage.set(k, v);
      },
    };
    const first = evaluateGhostRewards({
      dateKey: "2026-12-24",
      progress: { beatenGhost: true, beatenGold: true, isNewPersonalBest: false },
      storage: fake,
    });
    assert.equal(first.coinsAwarded, GHOST_DAILY_MAX_COINS);
    const second = evaluateGhostRewards({
      dateKey: "2026-12-24",
      progress: { beatenGhost: true, beatenGold: true, isNewPersonalBest: false },
      storage: fake,
    });
    assert.equal(second.coinsAwarded, 0);
    assert.equal(second.justBeatenGhost, false);
    assert.equal(second.justBeatenGold, false);
  });

  it("resets daily counters on new date", () => {
    const storage = new Map<string, string>();
    const fake = {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storage.set(k, v);
      },
    };
    evaluateGhostRewards({
      dateKey: "2026-12-24",
      progress: { beatenGhost: true, beatenGold: false, isNewPersonalBest: false },
      storage: fake,
    });
    const r = evaluateGhostRewards({
      dateKey: "2026-12-25",
      progress: { beatenGhost: true, beatenGold: false, isNewPersonalBest: false },
      storage: fake,
    });
    assert.equal(r.coinsAwarded, GHOST_BEAT_REWARD_COINS);
    assert.equal(r.justBeatenGhost, true);
  });

  it("records personal best stamp without coins", () => {
    const r = evaluateGhostRewards({
      dateKey: "2026-12-24",
      progress: { beatenGhost: false, beatenGold: false, isNewPersonalBest: true },
      storage: null,
    });
    assert.equal(r.coinsAwarded, 0);
    assert.equal(r.justSetPersonalBest, true);
    assert.equal(r.state.personalBestCelebratedDate, "2026-12-24");
  });

  it("does not record personal best twice same date", () => {
    const storage = new Map<string, string>();
    const fake = {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storage.set(k, v);
      },
    };
    const first = evaluateGhostRewards({
      dateKey: "2026-12-24",
      progress: { beatenGhost: false, beatenGold: false, isNewPersonalBest: true },
      storage: fake,
    });
    assert.equal(first.justSetPersonalBest, true);
    const second = evaluateGhostRewards({
      dateKey: "2026-12-24",
      progress: { beatenGhost: false, beatenGold: false, isNewPersonalBest: true },
      storage: fake,
    });
    assert.equal(second.justSetPersonalBest, false);
  });

  it("invalid date key yields no awards", () => {
    const r = evaluateGhostRewards({
      dateKey: "bad",
      progress: { beatenGhost: true, beatenGold: true, isNewPersonalBest: true },
      storage: null,
    });
    assert.equal(r.coinsAwarded, 0);
    assert.equal(r.justBeatenGhost, false);
    assert.equal(r.justBeatenGold, false);
    assert.equal(r.justSetPersonalBest, false);
  });

  it("loadGhostRewardState reads persisted", () => {
    const storage = new Map<string, string>();
    storage.set(
      GHOST_REWARD_STORAGE_KEY,
      JSON.stringify({
        lastRewardDate: "2026-12-24",
        ghostWins: 1,
        goldWins: 0,
        personalBestCelebratedDate: "2026-12-24",
      }),
    );
    const fake = {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storage.set(k, v);
      },
    };
    const s = loadGhostRewardState(fake);
    assert.equal(s.lastRewardDate, "2026-12-24");
    assert.equal(s.ghostWins, 1);
  });

  it("constants sanity", () => {
    assert.equal(GHOST_BEAT_REWARD_COINS, 15);
    assert.equal(GOLD_GHOST_BEAT_REWARD_COINS, 15);
    assert.equal(GHOST_DAILY_MAX_COINS, 30);
  });
});