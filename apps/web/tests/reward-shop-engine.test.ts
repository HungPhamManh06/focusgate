import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MAX_ITEM_PRICE_VND,
  PRESET_REWARD_ITEMS,
  affordability,
  canCancelClaim,
  canMarkBought,
  clampCoinsPerVnd,
  coinsForPrice,
  coinsLockedInClaims,
  focusMinutesFor,
  formatCoins,
  formatVnd,
  isValidItemPrice,
  validateRewardItemInput,
  type RewardClaim,
} from "../lib/domain/reward-shop-engine.ts";

function claim(overrides: Partial<RewardClaim>): RewardClaim {
  return {
    id: "c1",
    itemId: "i1",
    title: "Snack",
    emoji: "🍿",
    category: "snack",
    priceVnd: 5000,
    coinsCharged: 5000,
    status: "open",
    boughtAtMs: null,
    cancelledAtMs: null,
    cancelReason: null,
    createdAtMs: 0,
    ...overrides,
  };
}

describe("reward-shop-engine (đổi xu lấy món ngoài đời)", () => {
  it("prices items in coins at 1 xu = 1đ, rounded up and never free", () => {
    assert.equal(coinsForPrice(5000, 1), 5000);
    assert.equal(coinsForPrice(5000, 2), 2500);
    assert.equal(coinsForPrice(5001, 2), 2501);
    assert.equal(coinsForPrice(1, 20), 1);
    assert.equal(coinsForPrice(0, 1), 0);
    // an absurd ratio clamps instead of dividing by zero
    assert.equal(coinsForPrice(5000, 0), 5000);
    assert.equal(coinsForPrice(5000, 999), 250);
    assert.equal(clampCoinsPerVnd(0), 1);
    assert.equal(clampCoinsPerVnd(999), 20);
    assert.equal(clampCoinsPerVnd("3"), 3);
    assert.equal(clampCoinsPerVnd(Number.NaN), 1);
  });

  it("tells the player exactly how short they are and how much focus is left", () => {
    assert.deepEqual(affordability(5000, 5000), { affordable: true, shortfall: 0 });
    assert.deepEqual(affordability(1200, 5000), { affordable: false, shortfall: 3800 });
    assert.deepEqual(affordability(0, 0), { affordable: true, shortfall: 0 });
    // 3.800 xu left at ~2 xu per focus minute
    assert.equal(focusMinutesFor(3800), 1900);
    assert.equal(focusMinutesFor(0), 0);
    assert.equal(focusMinutesFor(1), 1);
  });

  it("keeps the receipt state machine honest", () => {
    assert.equal(canMarkBought(claim({})), true);
    assert.equal(canMarkBought(claim({ status: "bought" })), false);
    assert.equal(canMarkBought(claim({ status: "cancelled" })), false);
    assert.equal(canMarkBought(null), false);
    assert.equal(canCancelClaim(claim({})), true);
    assert.equal(canCancelClaim(claim({ status: "bought" })), false);
    assert.equal(canCancelClaim(undefined), false);
  });

  it("adds up the coins locked in receipts waiting to be bought", () => {
    const claims = [
      claim({ id: "a", coinsCharged: 5000, status: "open" }),
      claim({ id: "b", coinsCharged: 1000, status: "open" }),
      claim({ id: "c", coinsCharged: 9000, status: "bought" }),
      claim({ id: "d", coinsCharged: 700, status: "cancelled" }),
    ];
    assert.equal(coinsLockedInClaims(claims), 6000);
    assert.equal(coinsLockedInClaims([]), 0);
  });

  it("formats VND and coins the Vietnamese way", () => {
    assert.equal(formatVnd(5000), "5.000đ");
    assert.equal(formatVnd(5000, false), "5.000 ₫");
    assert.equal(formatVnd(1234567), "1.234.567đ");
    assert.equal(formatCoins(15000), "15.000");
    assert.equal(formatCoins(0), "0");
  });

  it("rejects impossible items before they reach the database", () => {
    assert.deepEqual(validateRewardItemInput({ title: "  Snack  ", priceVnd: 5000 }), {
      ok: true,
      title: "Snack",
    });
    assert.equal(validateRewardItemInput({ title: "", priceVnd: 5000 }).ok, false);
    assert.equal(validateRewardItemInput({ title: "x".repeat(81), priceVnd: 5000 }).ok, false);
    assert.equal(validateRewardItemInput({ title: "Snack", priceVnd: 0 }).ok, false);
    assert.equal(validateRewardItemInput({ title: "Snack", priceVnd: 1.5 }).ok, false);
    assert.equal(validateRewardItemInput({ title: "Snack", priceVnd: -1 }).ok, false);
    assert.equal(isValidItemPrice(MAX_ITEM_PRICE_VND), true);
    assert.equal(isValidItemPrice(MAX_ITEM_PRICE_VND + 1), false);
  });

  it("ships snack-money presets that all pass validation", () => {
    assert.ok(PRESET_REWARD_ITEMS.length >= 4);
    const snack = PRESET_REWARD_ITEMS.find((item) => item.category === "snack");
    assert.equal(snack?.priceVnd, 5000);
    for (const preset of PRESET_REWARD_ITEMS) {
      assert.equal(validateRewardItemInput(preset).ok, true, preset.title);
    }
  });
});
