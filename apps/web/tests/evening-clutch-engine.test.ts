import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildSuggestedMicroSteps,
  createDefaultEveningClutchState,
  spinTaskRoulette,
  toggleMicroStep,
} from "../lib/domain/evening-clutch-engine.ts";
import { createDefaultGameLoopState, recordGameAction } from "../lib/domain/game-loop-engine.ts";

describe("evening-clutch-engine (v95.0 Evening Clutch & Mood Igniter)", () => {
  it("spins Task Roulette deterministically and returns valid task + buff", () => {
    assert.equal(spinTaskRoulette([]), null);
    const tasks = [
      { id: "t1", title: "Học IELTS 20 phút" },
      { id: "t2", title: "Tập tạ 15 phút" },
    ];
    const res = spinTaskRoulette(tasks, 0.75, 0.1);
    assert.ok(res);
    assert.equal(res.taskId, "t2");
    assert.equal(res.buff.id, "guaranteed_rare_crate");
  });

  it("builds 3 micro-steps and tracks newlyCompleted cleanly on toggle", () => {
    const steps = buildSuggestedMicroSteps("Hoàn thành báo cáo tuần", true);
    assert.equal(steps.length, 3);

    const state = {
      ...createDefaultEveningClutchState("2026-12-17"),
      microStepsByTaskId: { t1: steps },
    };
    const first = toggleMicroStep(state, "t1", "step-1");
    assert.equal(first.newlyCompleted, true);
    assert.equal(first.state.microStepsByTaskId.t1?.[0]?.done, true);

    const undo = toggleMicroStep(first.state, "t1", "step-1");
    assert.equal(undo.newlyCompleted, false);
    assert.equal(undo.state.microStepsByTaskId.t1?.[0]?.done, false);
  });

  it("applies Evening Clutch x1.5 Coins, +15% CRIT & Roulette guaranteed crate in GameLoopEngine", () => {
    const base = createDefaultGameLoopState();
    // Roll 0.35 is NOT crit normally (< 0.25), but IS crit with Evening Clutch (+0.15 => 0.40)!
    const res = recordGameAction(base, "2026-12-17", 10, 0.35, {
      taskTitle: "Học bài buổi tối",
      clutchBuff: true,
      rouletteBonus: "guaranteed_rare_crate",
      lootRoll: 0.99,
    });
    assert.equal(res.isCrit, true);
    assert.equal(res.coinsEarned, 30); // round(10 * 1.0 * 2.0 * 1.5)
    assert.equal(res.state.unopenedCrates.length, 1);
    assert.equal(res.state.unopenedCrates[0]?.rarity, "rare");
  });
});
