import assert from "node:assert/strict";
import { test } from "node:test";
import {
  QUICK_ADD_DEFAULT_CATEGORY,
  parseQuickAddRank,
} from "../lib/domain/quick-add-rank.ts";

/**
 * Quick-add used to hardcode `category: "work"` + `rankDomain: null`, so a task
 * captured as "học từ vựng tiếng Anh #english" still fed Career XP. These tests
 * pin the tag routing and the unchanged default.
 */

test("no tag keeps the previous default: work + automatic domain", () => {
  const parsed = parseQuickAddRank("Đọc 20 trang sách");
  assert.equal(parsed.category, QUICK_ADD_DEFAULT_CATEGORY);
  assert.equal(parsed.rankDomain, null);
  assert.equal(parsed.title, "Đọc 20 trang sách");
});

test("#english routes a study-style task to the English domain", () => {
  const parsed = parseQuickAddRank("học từ vựng #english");
  assert.equal(parsed.rankDomain, "english");
  assert.equal(parsed.category, QUICK_ADD_DEFAULT_CATEGORY);
  assert.equal(parsed.title, "học từ vựng");
});

test("#tienganh and #tiếnganh are the same tag", () => {
  assert.equal(parseQuickAddRank("ôn thi #tienganh").rankDomain, "english");
  assert.equal(parseQuickAddRank("ôn thi #tiếnganh").rankDomain, "english");
});

test("#study sets the category so the automatic mapping lands in Knowledge", () => {
  const parsed = parseQuickAddRank("Đọc chương 3 #study");
  assert.equal(parsed.category, "study");
  assert.equal(parsed.rankDomain, null);
  assert.equal(parsed.title, "Đọc chương 3");
});

test("an explicit domain tag wins, and unknown tags stay in the title", () => {
  const parsed = parseQuickAddRank("#health chạy bộ #english #gym");
  assert.equal(parsed.rankDomain, "health");
  assert.equal(parsed.title, "chạy bộ #gym");
});

test("a title that is only a tag is not emptied", () => {
  const parsed = parseQuickAddRank("#english");
  assert.equal(parsed.rankDomain, "english");
  assert.equal(parsed.title, "#english");
});
