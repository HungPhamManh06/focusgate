import assert from "node:assert/strict";
import { test } from "node:test";
import {
  RANK_OUTSIDE_PLAN_CODE,
  describeTaskCompletion,
  resolveTaskCompletionOutcome,
} from "../lib/domain/rank-award-feedback.ts";
import { RANK_DOMAIN_LABELS } from "../lib/domain/rank-config.ts";

/**
 * Completion feedback for LIFE RANK.
 *
 * The action used to collapse `completeTask()` into one line, so a task that
 * was not in today's plan — the case that awards nothing — still looked like a
 * full success. These tests pin the outcome resolution and the sentence built
 * from it: no XP is ever claimed unless the database wrote a ledger row.
 */

const label = (domain: "knowledge" | "english" | "career" | "health" | "personal") =>
  RANK_DOMAIN_LABELS[domain];

test("a plan task that paid XP reports the amount and the domain", () => {
  const outcome = resolveTaskCompletionOutcome({
    viaPlan: true,
    planTaskWasComplete: false,
    ledger: { xp: 15, domain: "career" },
  });

  assert.deepEqual(outcome, {
    viaPlan: true,
    award: { xp: 15, domain: "career", alreadyCounted: false },
    capped: false,
  });

  const copy = describeTaskCompletion(outcome, { isVi: false, dailyCap: 120, domainLabel: label });
  assert.match(copy.message, /\+15 LIFE RANK XP/);
  assert.match(copy.message, /Career/);
  assert.equal(copy.code, undefined);
});

test("a task outside today's plan says so instead of claiming a success", () => {
  const outcome = resolveTaskCompletionOutcome({
    viaPlan: false,
    planTaskWasComplete: false,
    ledger: null,
  });

  assert.equal(outcome.award, null);
  assert.equal(outcome.capped, false);

  const copy = describeTaskCompletion(outcome, { isVi: false, dailyCap: 120, domainLabel: label });
  assert.equal(copy.code, RANK_OUTSIDE_PLAN_CODE);
  assert.match(copy.message, /not in today's plan/);
  assert.doesNotMatch(copy.message, /\+15/);
});

test("a full daily cap is reported as 0 XP, not as an award", () => {
  const outcome = resolveTaskCompletionOutcome({
    viaPlan: true,
    planTaskWasComplete: false,
    ledger: null,
  });

  assert.equal(outcome.award, null);
  assert.equal(outcome.capped, true);

  const copy = describeTaskCompletion(outcome, { isVi: true, dailyCap: 120, domainLabel: label });
  assert.match(copy.message, /0 XP Rank/);
  assert.match(copy.message, /120 XP/);
});

test("re-completing a task that already earned XP adds nothing", () => {
  const outcome = resolveTaskCompletionOutcome({
    viaPlan: true,
    planTaskWasComplete: true,
    ledger: { xp: 15, domain: "career" },
  });

  assert.equal(outcome.award?.alreadyCounted, true);
  assert.equal(outcome.capped, false);

  const copy = describeTaskCompletion(outcome, { isVi: false, dailyCap: 120, domainLabel: label });
  assert.match(copy.message, /already earned \+15 LIFE RANK XP earlier/);
  assert.doesNotMatch(copy.message, /\u2192/, "no arrow: nothing was added now");
});

test("a failed ledger read never turns into a capped claim", () => {
  const outcome = resolveTaskCompletionOutcome({
    viaPlan: true,
    planTaskWasComplete: false,
    ledger: null,
    ledgerReadFailed: true,
  });

  assert.equal(outcome.award, null);
  assert.equal(outcome.capped, false);

  const copy = describeTaskCompletion(outcome, { isVi: false, dailyCap: 120, domainLabel: label });
  assert.doesNotMatch(copy.message, /daily cap/);
  assert.equal(copy.code, undefined);
});

test("Vietnamese copy names the effective domain", () => {
  const outcome = resolveTaskCompletionOutcome({
    viaPlan: true,
    planTaskWasComplete: false,
    ledger: { xp: 10, domain: "english" },
  });
  const copy = describeTaskCompletion(outcome, {
    isVi: true,
    dailyCap: 120,
    domainLabel: (domain) =>
      ({ knowledge: "Kiến thức", english: "Tiếng Anh", career: "Sự nghiệp", health: "Sức khỏe", personal: "Cá nhân" })[
        domain
      ],
  });

  assert.match(copy.message, /\+10 XP Rank/);
  assert.match(copy.message, /Tiếng Anh/);
});
