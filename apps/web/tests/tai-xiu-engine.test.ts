import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createDefaultGameLoopState } from "../lib/domain/game-loop-engine.ts";
import {
  appendTaiXiuHistory,
  classifyTaiXiu,
  loadTaiXiuHistory,
  resolveTaiXiuBet,
  rollTaiXiuDice,
  settleTaiXiuBet,
  sumTaiXiuDice,
  TAI_XIU_HISTORY_LIMIT,
  TAI_XIU_MIN_BET,
  type DieValue,
} from "../lib/domain/tai-xiu-engine.ts";

function seq(...values: number[]): () => number {
  let index = 0;
  return () => values[index++] ?? 0;
}

const rollOf = (...faces: DieValue[]) => seq(...faces.map((face) => (face - 1) / 6 + 0.01));

describe("tai-xiu-engine (Xúc Xắc May Rủi)", () => {
  it("classifies sums 3-10 as xiu and 11-18 as tai", () => {
    for (let sum = 3; sum <= 10; sum++) {
      assert.equal(classifyTaiXiu(sum), "xiu", `sum ${sum}`);
    }
    for (let sum = 11; sum <= 18; sum++) {
      assert.equal(classifyTaiXiu(sum), "tai", `sum ${sum}`);
    }
  });

  it("rolls dice inside 1..6 and keeps rng edges valid", () => {
    assert.deepEqual(rollTaiXiuDice(() => 0), [1, 1, 1]);
    assert.deepEqual(rollTaiXiuDice(() => 0.999999), [6, 6, 6]);
    assert.deepEqual(rollTaiXiuDice(rollOf(2, 4, 6)), [2, 4, 6]);
    assert.equal(sumTaiXiuDice([2, 4, 6]), 12);
  });

  it("pays double the stake when the guess is right", () => {
    const state = { ...createDefaultGameLoopState(), coins: 100 };
    // 3 + 3 + 3 = 9 -> Xỉu
    const outcome = resolveTaiXiuBet(state, "xiu", 25, rollOf(3, 3, 3));
    assert.equal(outcome.ok, true);
    if (!outcome.ok) return;
    assert.equal(outcome.round.sum, 9);
    assert.equal(outcome.round.result, "xiu");
    assert.equal(outcome.round.won, true);
    assert.equal(outcome.round.payout, 50);
    assert.equal(outcome.round.net, 25);
    assert.equal(outcome.state.coins, 125);
  });

  it("takes the stake when the guess is wrong", () => {
    const state = { ...createDefaultGameLoopState(), coins: 100 };
    // 6 + 6 + 6 = 18 -> Tài
    const outcome = resolveTaiXiuBet(state, "xiu", 25, rollOf(6, 6, 6));
    assert.equal(outcome.ok, true);
    if (!outcome.ok) return;
    assert.equal(outcome.round.sum, 18);
    assert.equal(outcome.round.result, "tai");
    assert.equal(outcome.round.won, false);
    assert.equal(outcome.round.payout, 0);
    assert.equal(outcome.round.net, -25);
    assert.equal(outcome.state.coins, 75);
  });

  it("keeps boundary sums on the correct side", () => {
    // 4 + 3 + 3 = 10 -> Xỉu, 4 + 4 + 3 = 11 -> Tài
    const low = resolveTaiXiuBet(
      { ...createDefaultGameLoopState(), coins: 50 },
      "xiu",
      10,
      rollOf(4, 3, 3),
    );
    const high = resolveTaiXiuBet(
      { ...createDefaultGameLoopState(), coins: 50 },
      "tai",
      10,
      rollOf(4, 4, 3),
    );
    assert.equal(low.ok && low.round.won, true);
    assert.equal(high.ok && high.round.won, true);
  });

  it("rejects invalid or unaffordable bets and leaves the wallet untouched", () => {
    const state = { ...createDefaultGameLoopState(), coins: 10 };
    for (const bad of [0, -5, 2.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      const outcome = resolveTaiXiuBet(state, "tai", bad, rollOf(6, 6, 6));
      assert.equal(outcome.ok, false);
      if (!outcome.ok) assert.equal(outcome.reason, "invalid");
      assert.equal(outcome.state.coins, 10);
    }
    const tooMuch = resolveTaiXiuBet(state, "tai", 11, rollOf(6, 6, 6));
    assert.equal(tooMuch.ok, false);
    if (!tooMuch.ok) assert.equal(tooMuch.reason, "insufficient");
    assert.equal(tooMuch.state.coins, 10);
  });

  it("settles a bet against dice that were already rolled under the bowl", () => {
    const state = { ...createDefaultGameLoopState(), coins: 40 };
    const win = settleTaiXiuBet(state, "tai", 20, [5, 4, 3]); // sum 12 -> Tài
    assert.equal(win.ok, true);
    if (win.ok) {
      assert.equal(win.round.sum, 12);
      assert.equal(win.round.won, true);
      assert.equal(win.state.coins, 60);
    }
    const lose = settleTaiXiuBet(state, "tai", 20, [2, 3, 4]); // sum 9 -> Xỉu
    assert.equal(lose.ok, true);
    if (lose.ok) {
      assert.equal(lose.round.won, false);
      assert.equal(lose.state.coins, 20);
    }
    const tooMuch = settleTaiXiuBet(state, "tai", 41, [5, 4, 3]);
    assert.equal(tooMuch.ok, false);
  });

  it("stores past Tài/Xỉu results newest first and caps the list", () => {
    const store = new Map<string, string>();
    const fakeWindow = {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => {
          store.set(key, value);
        },
      },
    };
    const globalRef = globalThis as unknown as { window?: unknown };
    const previous = globalRef.window;
    globalRef.window = fakeWindow;
    try {
      assert.deepEqual(loadTaiXiuHistory(), []);
      for (let i = 0; i < TAI_XIU_HISTORY_LIMIT + 4; i++) {
        appendTaiXiuHistory({
          id: `h-${i}`,
          sum: i % 2 ? 12 : 8,
          result: i % 2 ? "tai" : "xiu",
          atMs: i,
        });
      }
      const loaded = loadTaiXiuHistory();
      assert.equal(loaded.length, TAI_XIU_HISTORY_LIMIT);
      assert.equal(loaded[0]?.id, `h-${TAI_XIU_HISTORY_LIMIT + 3}`);
      assert.equal(loaded[0]?.result, "tai");
    } finally {
      globalRef.window = previous;
    }
  });

  it("allows betting everything and accepts the smallest stake", () => {
    const state = { ...createDefaultGameLoopState(), coins: 25 };
    assert.equal(TAI_XIU_MIN_BET, 1);
    const allIn = resolveTaiXiuBet(state, "tai", 25, rollOf(6, 6, 6));
    assert.equal(allIn.ok, true);
    if (allIn.ok) assert.equal(allIn.state.coins, 50);
    const penny = resolveTaiXiuBet(state, "xiu", 1, rollOf(1, 1, 1));
    assert.equal(penny.ok, true);
    if (penny.ok) assert.equal(penny.state.coins, 26);
  });
});
