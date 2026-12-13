import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createInitial2048Board,
  createMemoryDeck,
  is2048GameOver,
  slide2048Board,
  type Board2048,
} from "../lib/domain/relax-games.ts";

describe("2048 Zen logic", () => {
  it("spawns two initial tiles on a 4x4 board", () => {
    const board = createInitial2048Board(() => 0.1);
    const nonZero = board.flat().filter((v) => v > 0);
    assert.equal(nonZero.length, 2);
  });

  it("merges adjacent equal tiles once per move without double-merging", () => {
    const board: Board2048 = [
      [2, 2, 4, 0],
      [2, 2, 2, 2],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ];
    const left = slide2048Board(board, "left");
    assert.equal(left.moved, true);
    assert.deepEqual(left.board[0], [4, 4, 0, 0]);
    assert.deepEqual(left.board[1], [4, 4, 0, 0]);
    assert.equal(left.gained, 12);
  });

  it("slides up and down accurately", () => {
    const board: Board2048 = [
      [2, 0, 0, 0],
      [2, 0, 0, 0],
      [4, 0, 0, 0],
      [0, 0, 0, 0],
    ];
    const down = slide2048Board(board, "down");
    assert.equal(down.moved, true);
    assert.equal(down.board[2]![0], 4);
    assert.equal(down.board[3]![0], 4);
  });

  it("detects game over only when full and no adjacent matches remain", () => {
    const locked: Board2048 = [
      [2, 4, 2, 4],
      [4, 2, 4, 2],
      [2, 4, 2, 4],
      [4, 2, 4, 2],
    ];
    assert.equal(is2048GameOver(locked), true);

    const playable: Board2048 = [
      [2, 4, 2, 4],
      [4, 2, 4, 2],
      [2, 4, 2, 4],
      [4, 2, 4, 4],
    ];
    assert.equal(is2048GameOver(playable), false);
  });
});

describe("Memory Flip deck", () => {
  it("creates 16 cards with exactly 8 matched symbol pairs", () => {
    const deck = createMemoryDeck(() => 0.42);
    assert.equal(deck.length, 16);
    const counts = new Map<string, number>();
    for (const card of deck) {
      counts.set(card.symbol, (counts.get(card.symbol) ?? 0) + 1);
      assert.equal(card.matched, false);
    }
    assert.equal(counts.size, 8);
    for (const count of counts.values()) {
      assert.equal(count, 2);
    }
  });
});
