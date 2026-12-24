import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  STREAK_SHIELD_CAP,
  buyShield,
  dailyChestShieldReward,
  isPerfectWeek,
  migrateLegacyLocalShields,
  planShieldReconciliation,
} from "../lib/domain/streak-shield.ts";

describe("streak-shield", () => {
  it("no gap: no shields used, streak continues", () => {
    const r = planShieldReconciliation({
      todayKey: "2026-12-24",
      lastActiveOrFrozenKey: "2026-12-23",
      shieldCount: 2,
    });
    assert.equal(r.gapDays, 0);
    assert.equal(r.shieldsUsed, 0);
    assert.equal(r.streakContinues, true);
  });

  it("1-day gap with 1 shield: protects that day", () => {
    const r = planShieldReconciliation({
      todayKey: "2026-12-24",
      lastActiveOrFrozenKey: "2026-12-22",
      shieldCount: 1,
    });
    assert.equal(r.gapDays, 1);
    assert.deepEqual(r.usedDates, ["2026-12-23"]);
    assert.equal(r.shieldsUsed, 1);
    assert.equal(r.shieldCountAfter, 0);
    assert.equal(r.streakContinues, true);
  });

  it("2-day gap with 2 shields: protects both days", () => {
    const r = planShieldReconciliation({
      todayKey: "2026-12-24",
      lastActiveOrFrozenKey: "2026-12-21",
      shieldCount: 2,
    });
    assert.equal(r.gapDays, 2);
    assert.deepEqual(r.usedDates, ["2026-12-22", "2026-12-23"]);
    assert.equal(r.shieldsUsed, 2);
    assert.equal(r.shieldCountAfter, 0);
    assert.equal(r.streakContinues, true);
  });

  it("2-day gap with only 1 shield: no protection, streak resets, shields kept", () => {
    const r = planShieldReconciliation({
      todayKey: "2026-12-24",
      lastActiveOrFrozenKey: "2026-12-21",
      shieldCount: 1,
    });
    assert.equal(r.gapDays, 2);
    assert.deepEqual(r.usedDates, []);
    assert.equal(r.shieldsUsed, 0);
    assert.equal(r.shieldCountAfter, 1);
    assert.equal(r.streakContinues, false);
  });

  it("3-day gap: never protect, shields kept", () => {
    const r = planShieldReconciliation({
      todayKey: "2026-12-24",
      lastActiveOrFrozenKey: "2026-12-20",
      shieldCount: 2,
    });
    assert.equal(r.gapDays, 3);
    assert.deepEqual(r.usedDates, []);
    assert.equal(r.shieldsUsed, 0);
    assert.equal(r.shieldCountAfter, 2);
    assert.equal(r.streakContinues, false);
  });

  it("no anchor: fresh streak, no shields used", () => {
    const r = planShieldReconciliation({
      todayKey: "2026-12-24",
      lastActiveOrFrozenKey: null,
      shieldCount: 2,
    });
    assert.equal(r.shieldsUsed, 0);
    assert.equal(r.streakContinues, true);
  });

  it("isPerfectWeek", () => {
    const days = ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"];
    const active = new Set(days);
    assert.equal(isPerfectWeek({ weekDayKeys: days, activeDayKeys: active }), true);
    const missing = new Set(days.slice(0, 6));
    assert.equal(isPerfectWeek({ weekDayKeys: days, activeDayKeys: missing }), false);
    assert.equal(isPerfectWeek({ weekDayKeys: days.slice(0, 6), activeDayKeys: active }), false);
  });

  it("dailyChestShieldReward", () => {
    assert.deepEqual(dailyChestShieldReward({ hasActivityToday: false, currentShieldCount: 0 }), {
      grantShield: false,
      overflowCoins: 0,
    });
    assert.deepEqual(dailyChestShieldReward({ hasActivityToday: true, currentShieldCount: 0 }), {
      grantShield: true,
      overflowCoins: 0,
    });
    assert.deepEqual(dailyChestShieldReward({ hasActivityToday: true, currentShieldCount: 2 }), {
      grantShield: false,
      overflowCoins: 20,
    });
  });

  it("buyShield caps at 2", () => {
    assert.deepEqual(buyShield({ currentShieldCount: 0 }), {
      ok: true,
      newShieldCount: 1,
      reason: "ok",
    });
    assert.deepEqual(buyShield({ currentShieldCount: 2 }), {
      ok: false,
      newShieldCount: 2,
      reason: "cap_reached",
    });
  });

  it("migrateLegacyLocalShields clamps", () => {
    assert.equal(migrateLegacyLocalShields(5), STREAK_SHIELD_CAP);
    assert.equal(migrateLegacyLocalShields(1), 1);
    assert.equal(migrateLegacyLocalShields(-3), 0);
  });
});