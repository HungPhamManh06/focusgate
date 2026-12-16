import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buyOrToggleDecor,
  canClaimDailyChest,
  claimDailyChest,
  createDefaultGameLoopState,
  getComboTier,
  getGateBuddyStage,
  recordGameAction,
  syncDailyVisit,
} from "../lib/domain/game-loop-engine.ts";

describe("game-loop-engine (v90.0)", () => {
  it("claims 7-day daily supply chest once per day and wraps cleanly after day 7", () => {
    let state = createDefaultGameLoopState();
    assert.equal(canClaimDailyChest(state, "2026-12-16"), true);

    const first = claimDailyChest(state, "2026-12-16");
    assert.ok(first.reward);
    assert.equal(first.reward.day, 1);
    assert.equal(first.state.coins, 45); // 25 default + 20 day 1
    assert.equal(first.state.chestDay, 2);
    assert.equal(canClaimDailyChest(first.state, "2026-12-16"), false);

    // Claiming twice same day is a no-op
    const duplicate = claimDailyChest(first.state, "2026-12-16");
    assert.equal(duplicate.reward, null);
    assert.equal(duplicate.state.coins, 45);

    // Day 7 wraps back to Day 1 and awards shield + XP buff
    state = { ...first.state, chestDay: 7, lastChestClaimIso: "2026-12-16" };
    const day7 = claimDailyChest(state, "2026-12-17");
    assert.equal(day7.reward?.day, 7);
    assert.equal(day7.state.chestDay, 1);
    assert.equal(day7.state.streakShields, 1);
    assert.equal(day7.state.xpBuffActive, true);
  });

  it("scales daily combo multipliers and triggers CRIT x2 when roll < 0.25", () => {
    const state = createDefaultGameLoopState();
    const hit1 = recordGameAction(state, "2026-12-16", 10, 0.5);
    assert.equal(hit1.isCrit, false);
    assert.equal(hit1.combo.count, 1);
    assert.equal(hit1.coinsEarned, 10);

    const hit2 = recordGameAction(hit1.state, "2026-12-16", 10, 0.1);
    assert.equal(hit2.isCrit, true);
    assert.equal(hit2.combo.count, 2);
    assert.equal(hit2.combo.multiplier, 1.15);
    assert.equal(hit2.coinsEarned, 23); // round(10 * 1.15 * 2)
  });

  it("activates Anti-Guilt Rested XP buff when returning after 2+ days away", () => {
    const prev = { ...createDefaultGameLoopState(), lastVisitIso: "2026-12-12" };
    const synced = syncDailyVisit(prev, "2026-12-16");
    assert.equal(synced.restedBuffActive, true);

    const action = recordGameAction(synced, "2026-12-16", 20, 0.8);
    assert.equal(action.usedRestedBuff, true);
    assert.equal(action.coinsEarned, 30); // 20 * 1.5 rested buff
    assert.equal(action.state.restedBuffActive, false);
  });

  it("evolves GateBuddy across 4 stages and buys/toggles Sanctuary Room decor", () => {
    assert.equal(getGateBuddyStage(0).level, 1);
    assert.equal(getGateBuddyStage(5).level, 2);
    assert.equal(getGateBuddyStage(15).level, 3);
    assert.equal(getGateBuddyStage(35).level, 4);
    assert.equal(getComboTier(5).multiplier, 2.0);

    const broke = buyOrToggleDecor({ ...createDefaultGameLoopState(), coins: 10 }, "bonsai");
    assert.equal(broke.status, "insufficient");

    const bought = buyOrToggleDecor({ ...createDefaultGameLoopState(), coins: 50 }, "bonsai");
    assert.equal(bought.status, "bought");
    assert.equal(bought.state.coins, 20);
    assert.deepEqual(bought.state.activeDecorIds, ["bonsai"]);

    const unequipped = buyOrToggleDecor(bought.state, "bonsai");
    assert.equal(unequipped.status, "unequipped");
    assert.deepEqual(unequipped.state.activeDecorIds, []);
  });
});
