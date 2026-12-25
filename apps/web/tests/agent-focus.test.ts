import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  AGENT_ENERGY_LEVEL_ERROR,
  agentEnergyCheckinSchema,
  buildAgentEnergyGetPayload,
  buildAgentEnergyPostPayload,
  computeAgentFocusTiming,
  parseEnergyDaysQuery,
  parseFocusOverviewDaysQuery,
} from "../lib/domain/agent-focus-schemas.ts";

describe("agentFocus energy check-in schema", () => {
  it("accepts canonical level values", () => {
    for (const level of ["high", "medium", "low"] as const) {
      const parsed = agentEnergyCheckinSchema.safeParse({ level });
      assert.equal(parsed.success, true);
      if (parsed.success) assert.equal(parsed.data.level, level);
    }
  });

  it("accepts the energyLevel alias used by web actions", () => {
    const parsed = agentEnergyCheckinSchema.safeParse({ energyLevel: "low" });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.level, "low");
      assert.equal("note" in parsed.data, false);
    }
  });

  it("prefers level when both aliases are present and trims note", () => {
    const parsed = agentEnergyCheckinSchema.safeParse({
      level: "high",
      energyLevel: "low",
      note: "  good sleep  ",
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.level, "high");
      assert.equal(parsed.data.note, "good sleep");
    }
  });

  it("rejects missing, invalid, numeric, and oversized payloads", () => {
    const missing = agentEnergyCheckinSchema.safeParse({});
    assert.equal(missing.success, false);
    if (!missing.success) {
      assert.match(missing.error.issues[0]?.message ?? "", /required/i);
    }

    const invalid = agentEnergyCheckinSchema.safeParse({ level: "critical" });
    assert.equal(invalid.success, false);
    if (!invalid.success) {
      assert.equal(invalid.error.issues[0]?.message, AGENT_ENERGY_LEVEL_ERROR);
    }

    assert.equal(agentEnergyCheckinSchema.safeParse({ level: 5 }).success, false);
    assert.equal(agentEnergyCheckinSchema.safeParse(null).success, false);
    assert.equal(
      agentEnergyCheckinSchema.safeParse({ level: "high", note: "x".repeat(281) }).success,
      false,
    );
  });
});

describe("agentFocus days query parsing", () => {
  it("defaults energy history to 7 days and clamps to 1..30", () => {
    assert.equal(parseEnergyDaysQuery(null), 7);
    assert.equal(parseEnergyDaysQuery(undefined), 7);
    assert.equal(parseEnergyDaysQuery(""), 7);
    assert.equal(parseEnergyDaysQuery("abc"), 7);
    assert.equal(parseEnergyDaysQuery("7.5"), 7);
    assert.equal(parseEnergyDaysQuery("1"), 1);
    assert.equal(parseEnergyDaysQuery("30"), 30);
    assert.equal(parseEnergyDaysQuery(" 14 "), 14);
    assert.equal(parseEnergyDaysQuery("0"), 1);
    assert.equal(parseEnergyDaysQuery("-9"), 1);
    assert.equal(parseEnergyDaysQuery("31"), 30);
    assert.equal(parseEnergyDaysQuery("999"), 30);
  });

  it("defaults focus overview to 30 days and clamps to 1..90", () => {
    assert.equal(parseFocusOverviewDaysQuery(null), 30);
    assert.equal(parseFocusOverviewDaysQuery("nope"), 30);
    assert.equal(parseFocusOverviewDaysQuery("0"), 1);
    assert.equal(parseFocusOverviewDaysQuery("45"), 45);
    assert.equal(parseFocusOverviewDaysQuery("90"), 90);
    assert.equal(parseFocusOverviewDaysQuery("120"), 90);
  });
});

describe("agentFocus energy response builders", () => {
  const history = [
    { localDate: "2026-12-25", energyLevel: "high" as const, extra: "ignored" },
    { localDate: "2026-12-24", energyLevel: "medium" as const },
  ];

  it("builds GET payload with null today and empty coin state", () => {
    const payload = buildAgentEnergyGetPayload({
      today: null,
      history: [],
      coinsEarnedToday: 0,
      coins: null,
      days: 7,
    });
    assert.deepEqual(payload, {
      level: null,
      today: null,
      coinsEarned: 0,
      coinsEarnedToday: 0,
      coins: null,
      days: 7,
      history: [],
    });
  });

  it("builds GET payload with today, coins, and sanitized history", () => {
    const payload = buildAgentEnergyGetPayload({
      today: { localDate: "2026-12-25", energyLevel: "high" },
      history,
      coinsEarnedToday: 8,
      coins: { balance: 42, version: 3, updatedAtMs: 1700000000000 },
      days: 30,
    });
    assert.deepEqual(payload.history, [
      { localDate: "2026-12-25", energyLevel: "high" },
      { localDate: "2026-12-24", energyLevel: "medium" },
    ]);
    assert.equal(payload.level, "high");
    assert.deepEqual(payload.today, {
      localDate: "2026-12-25",
      energyLevel: "high",
    });
    assert.equal(payload.coinsEarned, 8);
    assert.equal(payload.coinsEarnedToday, 8);
    assert.deepEqual(payload.coins, {
      balance: 42,
      version: 3,
      updatedAtMs: 1700000000000,
    });
    assert.equal(payload.days, 30);
  });

  it("builds POST payload for the first reward and idempotent re-submit", () => {
    const first = buildAgentEnergyPostPayload({
      saved: {
        localDate: "2026-12-25",
        energyLevel: "high",
        updatedAtMs: 1700000000000,
        rewardApplied: true,
        coinsEarned: 8,
        balance: 42,
        version: 3,
        walletUpdatedAtMs: 1700000000001,
      },
      history,
      coinsEarnedToday: 8,
      days: 7,
    });
    assert.equal(first.level, "high");
    assert.deepEqual(first.today, {
      localDate: "2026-12-25",
      energyLevel: "high",
    });
    assert.equal(first.energyLevel, "high");
    assert.equal(first.localDate, "2026-12-25");
    assert.equal(first.rewardApplied, true);
    assert.equal(first.coinsEarned, 8);
    assert.equal(first.coinsEarnedToday, 8);
    assert.equal(first.balance, 42);
    assert.equal(first.version, 3);
    assert.deepEqual(first.coins, {
      balance: 42,
      version: 3,
      updatedAtMs: 1700000000001,
    });
    assert.equal(first.history.length, 2);

    const second = buildAgentEnergyPostPayload({
      saved: {
        localDate: "2026-12-25",
        energyLevel: "low",
        rewardApplied: false,
        coinsEarned: 0,
        balance: 42,
        version: 3,
      },
      history: [{ localDate: "2026-12-25", energyLevel: "low" }],
      // The route reads today's check-in_bonus ledger entry, so the daily
      // total stays at 8 even though this re-submit earned 0 additional coins.
      coinsEarnedToday: 8,
      days: 7,
    });
    assert.equal(second.level, "low");
    assert.equal(second.rewardApplied, false);
    assert.equal(second.coinsEarned, 0);
    assert.equal(second.coinsEarnedToday, 8);
    assert.equal(second.updatedAtMs, undefined);
    assert.deepEqual(second.coins, { balance: 42, version: 3, updatedAtMs: 0 });

    // The daily total never dips below coins granted by this response.
    const ledgerLag = buildAgentEnergyPostPayload({
      saved: {
        localDate: "2026-12-25",
        energyLevel: "high",
        coinsEarned: 8,
      },
      history: [],
      coinsEarnedToday: 0,
      days: 7,
    });
    assert.equal(ledgerLag.coinsEarned, 8);
    assert.equal(ledgerLag.coinsEarnedToday, 8);

    const noWallet = buildAgentEnergyPostPayload({
      saved: {
        localDate: "2026-12-25",
        energyLevel: "medium",
        coinsEarned: 8,
      },
      history: [],
      coinsEarnedToday: 8,
      days: 7,
    });
    assert.equal(noWallet.coins, null);
    assert.equal("balance" in noWallet, false);
    assert.equal(noWallet.coinsEarned, 8);
    assert.equal(noWallet.coinsEarnedToday, 8);
  });
});

describe("agentFocus timing helper", () => {
  const startedAt = "2026-12-25T10:00:00.000Z";
  const nowMs = Date.parse("2026-12-25T10:10:00.000Z");

  it("computes elapsed and remaining for a running session", () => {
    const timing = computeAgentFocusTiming(
      {
        startedAt,
        plannedMinutes: 25,
        status: "running",
        pausedSeconds: 120,
      },
      nowMs,
    );
    assert.equal(timing.elapsedSeconds, 480);
    assert.equal(timing.remainingSeconds, 1020);
    assert.equal(timing.endsAt, "2026-12-25T10:27:00.000Z");
  });

  it("freezes elapsed time at pausedAt for a paused session", () => {
    const timing = computeAgentFocusTiming(
      {
        startedAt,
        plannedMinutes: 25,
        status: "paused",
        pausedAt: "2026-12-25T10:05:00.000Z",
        pausedSeconds: 60,
      },
      nowMs,
    );
    assert.equal(timing.elapsedSeconds, 240);
    assert.equal(timing.remainingSeconds, 1260);
    assert.equal(timing.endsAt, "2026-12-25T10:26:00.000Z");
  });

  it("clamps remaining to zero when overtime and tolerates bad timestamps", () => {
    const overtime = computeAgentFocusTiming(
      {
        startedAt,
        plannedMinutes: 5,
        status: "running",
        pausedSeconds: 0,
      },
      nowMs,
    );
    assert.equal(overtime.elapsedSeconds, 600);
    assert.equal(overtime.remainingSeconds, 0);
    assert.equal(overtime.endsAt, "2026-12-25T10:10:00.000Z");

    const invalid = computeAgentFocusTiming(
      { startedAt: "not-a-date", plannedMinutes: 10, status: "running" },
      nowMs,
    );
    assert.equal(invalid.elapsedSeconds, 0);
    assert.equal(invalid.remainingSeconds, 600);
    assert.equal(invalid.endsAt, "2026-12-25T10:20:00.000Z");
  });
});
