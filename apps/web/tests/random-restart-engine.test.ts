import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  RANDOM_RESTART_CATEGORIES,
  RANDOM_RESTART_CHALLENGES,
  type RandomRestartChallenge,
} from "../lib/domain/random-restart-challenges.ts";
import {
  completeRandomRestartChallenge,
  createEmptyRandomRestartSession,
  markRandomRestartReady,
  parseRandomRestartSession,
  pickPreferredContinuationTask,
  pickRandomRestartChallenge,
  returnRandomRestartToIdle,
  rollNextRandomRestartChallenge,
  RANDOM_RESTART_CATEGORY_WEIGHTS,
  RANDOM_RESTART_RECENT_LIMIT,
} from "../lib/domain/random-restart-engine.ts";

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

describe("Random Restart challenge pool", () => {
  it("has at least 25 valid challenges across 5 categories", () => {
    assert.ok(RANDOM_RESTART_CHALLENGES.length >= 25);
    const ids = new Set(RANDOM_RESTART_CHALLENGES.map((challenge) => challenge.id));
    assert.equal(ids.size, RANDOM_RESTART_CHALLENGES.length, "ids are unique");

    for (const category of RANDOM_RESTART_CATEGORIES) {
      const count = RANDOM_RESTART_CHALLENGES.filter(
        (challenge) => challenge.category === category,
      ).length;
      assert.ok(count >= 5, `${category} has at least 5 challenges`);
    }
    const environmentCount = RANDOM_RESTART_CHALLENGES.filter(
      (challenge) => challenge.category === "environment",
    ).length;
    assert.ok(environmentCount >= 10, "environment has 10+ challenges");

    for (const challenge of RANDOM_RESTART_CHALLENGES) {
      assert.ok(challenge.title.length > 0);
      assert.ok(challenge.titleVi.length > 0);
      assert.ok(challenge.description.length > 0);
      assert.ok(challenge.instructions.length >= 2);
      assert.ok(challenge.instructionsVi.length >= 2);
      assert.ok(challenge.durationSeconds > 0 && challenge.durationSeconds <= 300);
      assert.ok(challenge.rewardXp > 0);
      assert.ok(challenge.difficulty === "light" || challenge.difficulty === "focus");
    }
  });

  it("links challenges to existing Mood Boost features", () => {
    const linked = new Set(
      RANDOM_RESTART_CHALLENGES.map((challenge) => challenge.linkedFeature).filter(
        Boolean,
      ),
    );
    for (const feature of ["breath", "vibe", "two_minute", "mini_win"]) {
      assert.ok(linked.has(feature as never), `${feature} is linked to a challenge`);
    }
  });
});

describe("Random Restart weighted selection", () => {
  it("uses the configured category weights", () => {
    assert.equal(RANDOM_RESTART_CATEGORY_WEIGHTS.environment, 0.25);
    assert.equal(RANDOM_RESTART_CATEGORY_WEIGHTS.energy, 0.2);
    assert.equal(RANDOM_RESTART_CATEGORY_WEIGHTS.brain, 0.2);
    assert.equal(RANDOM_RESTART_CATEGORY_WEIGHTS.action, 0.25);
    assert.equal(RANDOM_RESTART_CATEGORY_WEIGHTS.mind, 0.1);
    const total = Object.values(RANDOM_RESTART_CATEGORY_WEIGHTS).reduce(
      (sum, weight) => sum + weight,
      0,
    );
    assert.ok(Math.abs(total - 1) < 1e-9);
  });

  it("follows the weighted distribution over many draws", () => {
    const random = seededRandom(20261220);
    const counts: Record<string, number> = {};
    const draws = 6000;
    for (let index = 0; index < draws; index += 1) {
      const picked = pickRandomRestartChallenge(RANDOM_RESTART_CHALLENGES, {
        random,
      });
      assert.ok(picked);
      counts[picked.category] = (counts[picked.category] ?? 0) + 1;
    }
    const expected: Record<string, number> = {
      environment: 0.25,
      energy: 0.2,
      brain: 0.2,
      action: 0.25,
      mind: 0.1,
    };
    for (const category of RANDOM_RESTART_CATEGORIES) {
      const share = (counts[category] ?? 0) / draws;
      assert.ok(
        Math.abs(share - expected[category]!) < 0.03,
        `${category} share ${share.toFixed(3)} is near ${expected[category]}`,
      );
    }
  });

  it("avoids recent challenges when the pool has other options", () => {
    const recentIds = RANDOM_RESTART_CHALLENGES.slice(0, 8).map((c) => c.id);
    const picked = pickRandomRestartChallenge(RANDOM_RESTART_CHALLENGES, {
      recentIds,
      random: () => 0.42,
    });
    assert.ok(picked);
    assert.ok(!recentIds.includes(picked.id));
    assert.equal(RANDOM_RESTART_RECENT_LIMIT, 8);
  });

  it("falls back to the full pool when every challenge is recent", () => {
    const smallPool = RANDOM_RESTART_CHALLENGES.slice(0, 2);
    const picked = pickRandomRestartChallenge(smallPool, {
      recentIds: smallPool.map((c) => c.id),
      random: () => 0.1,
    });
    assert.ok(picked);
    assert.ok(smallPool.some((c) => c.id === picked.id));
  });

  it("never picks disabled challenges or challenges with unavailable features", () => {
    const first = RANDOM_RESTART_CHALLENGES[0]!;
    const rest = RANDOM_RESTART_CHALLENGES.filter((c) => c.id !== first.id);
    const picked = pickRandomRestartChallenge(RANDOM_RESTART_CHALLENGES, {
      disabledIds: new Set(rest.map((c) => c.id)),
      random: () => 0.5,
    });
    assert.equal(picked?.id, first.id);

    const breathChallenge = RANDOM_RESTART_CHALLENGES.find(
      (c) => c.linkedFeature === "breath",
    )!;
    const plain = {
      ...breathChallenge,
      id: "plain-test-challenge",
      linkedFeature: undefined,
    } satisfies RandomRestartChallenge;
    const featurePicked = pickRandomRestartChallenge(
      [breathChallenge, plain],
      { disabledFeatures: new Set(["breath"]), random: () => 0.3 },
    );
    assert.equal(featurePicked?.id, plain.id);

    const onlyLinked = pickRandomRestartChallenge([breathChallenge], {
      disabledFeatures: new Set(["breath"]),
    });
    assert.equal(onlyLinked, null);
  });

  it("returns null for an empty or fully disabled pool", () => {
    assert.equal(pickRandomRestartChallenge([]), null);
    assert.equal(
      pickRandomRestartChallenge(RANDOM_RESTART_CHALLENGES, {
        disabledIds: new Set(RANDOM_RESTART_CHALLENGES.map((c) => c.id)),
      }),
      null,
    );
  });
});

describe("Random Restart session flow", () => {
  const dateKey = "2026-12-20";
  const pool = RANDOM_RESTART_CHALLENGES;

  it("rolls, starts, completes, and keeps daily history", () => {
    const idle = createEmptyRandomRestartSession(dateKey);
    const rolled = rollNextRandomRestartChallenge({
      session: idle,
      challenges: pool,
      dateKey,
      random: seededRandom(7),
    });
    assert.ok(rolled.challenge);
    assert.equal(rolled.session.stage, "challenge");
    assert.equal(rolled.session.challengeId, rolled.challenge.id);
    assert.equal(rolled.session.challengeStartedAtMs, null);
    assert.equal(rolled.session.recentIds[0], rolled.challenge.id);

    const ready = markRandomRestartReady(rolled.session, 1_000);
    assert.equal(ready.challengeStartedAtMs, 1_000);
    assert.equal(markRandomRestartReady(ready, 2_000).challengeStartedAtMs, 1_000);

    const completed = completeRandomRestartChallenge(ready, dateKey);
    assert.equal(completed.stage, "complete");
    assert.equal(completed.completedToday, 1);
    assert.equal(completed.challengeStartedAtMs, null);

    const next = returnRandomRestartToIdle(completed, dateKey);
    assert.equal(next.stage, "idle");
    assert.equal(next.challengeId, null);
    assert.equal(next.completedToday, 1);
    assert.ok(next.recentIds.length >= 1);
  });

  it("skip-style re-roll avoids the previous challenge and records it", () => {
    const first = rollNextRandomRestartChallenge({
      session: createEmptyRandomRestartSession(dateKey),
      challenges: pool,
      dateKey,
      random: seededRandom(11),
    });
    const second = rollNextRandomRestartChallenge({
      session: first.session,
      challenges: pool,
      dateKey,
      random: seededRandom(13),
    });
    assert.ok(first.challenge);
    assert.ok(second.challenge);
    assert.notEqual(second.challenge.id, first.challenge.id);
    assert.equal(second.session.recentIds[0], second.challenge.id);
    assert.ok(second.session.recentIds.includes(first.challenge.id));
    assert.equal(second.session.stage, "challenge");
    assert.equal(second.session.challengeStartedAtMs, null);
  });

  it("resets the daily count when the date changes but keeps the active challenge", () => {
    const rolled = rollNextRandomRestartChallenge({
      session: createEmptyRandomRestartSession("2026-12-19"),
      challenges: pool,
      dateKey: "2026-12-19",
      random: seededRandom(17),
    });
    assert.ok(rolled.challenge);
    const ready = markRandomRestartReady(rolled.session, 500);
    const completed = completeRandomRestartChallenge(ready, "2026-12-20");
    assert.equal(completed.dateKey, "2026-12-20");
    assert.equal(completed.completedToday, 1);
    assert.equal(completed.challengeId, rolled.challenge.id);
  });

  it("parses valid stored sessions and rejects corrupt data", () => {
    const idle = createEmptyRandomRestartSession(dateKey);
    const rolled = rollNextRandomRestartChallenge({
      session: idle,
      challenges: pool,
      dateKey,
      random: seededRandom(19),
    });
    const parsed = parseRandomRestartSession(
      JSON.stringify(rolled.session),
      dateKey,
    );
    assert.deepEqual(parsed, rolled.session);

    assert.equal(parseRandomRestartSession("not-json", dateKey), null);
    assert.equal(parseRandomRestartSession("{}", dateKey), null);
    assert.equal(
      parseRandomRestartSession(
        JSON.stringify({ ...rolled.session, stage: "idle" }),
        dateKey,
      ),
      null,
    );

    const oldDate = parseRandomRestartSession(
      JSON.stringify({ ...rolled.session, dateKey: "2026-12-01", completedToday: 4 }),
      dateKey,
    );
    assert.ok(oldDate);
    assert.equal(oldDate.dateKey, dateKey);
    assert.equal(oldDate.completedToday, 0);
    assert.equal(oldDate.challengeId, rolled.challenge?.id);
  });

  it("prefers the in-progress task, then today's plan, then the first open task", () => {
    const base = [
      { id: "a", title: "A", status: "todo" as const, inTodayPlan: false },
      { id: "b", title: "B", status: "todo" as const, inTodayPlan: true },
      { id: "c", title: "C", status: "in_progress" as const, inTodayPlan: false },
      { id: "d", title: "D", status: "completed" as const, inTodayPlan: true },
    ];
    assert.equal(pickPreferredContinuationTask(base)?.id, "c");
    assert.equal(pickPreferredContinuationTask(base.slice(0, 2))?.id, "b");
    assert.equal(pickPreferredContinuationTask(base.slice(0, 1))?.id, "a");
    assert.equal(pickPreferredContinuationTask([base[3]!]), null);
    assert.equal(pickPreferredContinuationTask([]), null);
  });
});
