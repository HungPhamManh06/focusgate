import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  REPLAY_TITLES,
  addDaysToDateKey,
  buildReplaySummary,
  formatPeakHourRange,
  getReplayDateWindow,
  localDateKeyFromTimestamp,
  localHourFromTimestamp,
  normalizeReplayCategory,
  normalizeReplayPeriod,
  type ReplayInput,
} from "../lib/domain/focus-replay.ts";
import {
  TIME_CAPSULE_BODY_MAX,
  TIME_CAPSULE_BODY_MIN,
  addDaysToIsoDate,
  computeTimeCapsuleProgress,
  deriveTimeCapsuleState,
  isDateKey,
  localDateKeyInTimezone,
  parseTimeCapsuleState,
  parseTimeCapsuleUnlockKind,
  timeCapsuleValidationMessage,
  validateTimeCapsuleDraft,
} from "../lib/domain/time-capsule.ts";
import {
  VICTORY_NOTE_BODY_MAX,
  applyVictoryDraw,
  normalizeVictoryNoteBody,
  orderVictoryNotesWith,
  pickVictoryNote,
  sortVictoryNotes,
  validateVictoryNoteBody,
  victoryNoteValidationMessage,
  type VictoryNote,
} from "../lib/domain/victory-jar.ts";
import { filterCommandRoutes } from "../lib/domain/command-palette.ts";

function baseReplayInput(overrides: Partial<ReplayInput> = {}): ReplayInput {
  return {
    periodDays: 7,
    today: "2026-12-23",
    timezone: "UTC",
    focusSessions: [],
    completedTasks: [],
    guardDays: [],
    coinEntries: [],
    xpEntries: [],
    blockedAttempts: [],
    ...overrides,
  };
}

function note(overrides: Partial<VictoryNote> & { id: string }): VictoryNote {
  return {
    body: "Small win",
    isPinned: false,
    drawCount: 0,
    lastDrawnAt: null,
    createdAt: "2026-12-20T10:00:00.000Z",
    ...overrides,
  };
}

describe("focus replay domain", () => {
  it("builds the 7 and 30 day windows including today and the previous comparison window", () => {
    const week = getReplayDateWindow(7, "2026-12-23");
    assert.equal(week.currentDates.length, 7);
    assert.equal(week.startDate, "2026-12-17");
    assert.equal(week.endDate, "2026-12-23");
    assert.equal(week.previousStartDate, "2026-12-10");
    assert.equal(week.previousEndDate, "2026-12-16");

    const month = getReplayDateWindow(30, "2026-03-01");
    assert.equal(month.currentDates.length, 30);
    assert.equal(month.startDate, "2026-01-31");
    assert.equal(month.endDate, "2026-03-01");
    assert.equal(month.previousDates.length, 30);
    assert.equal(month.previousEndDate, "2026-01-30");

    assert.equal(addDaysToDateKey("2026-12-31", 1), "2027-01-01");
    assert.equal(normalizeReplayPeriod("30"), 30);
    assert.equal(normalizeReplayPeriod("90"), 7);
    assert.equal(normalizeReplayCategory("study"), "study");
    assert.equal(normalizeReplayCategory("unknown"), "other");
  });

  it("converts timestamps to local dates and hours in the supplied timezone", () => {
    const instant = "2026-12-20T18:30:00.000Z";
    assert.equal(localDateKeyFromTimestamp(instant, "UTC"), "2026-12-20");
    assert.equal(localHourFromTimestamp(instant, "UTC"), 18);
    assert.equal(localDateKeyFromTimestamp(instant, "Asia/Ho_Chi_Minh"), "2026-12-21");
    assert.equal(localHourFromTimestamp(instant, "Asia/Ho_Chi_Minh"), 1);
    assert.equal(localDateKeyFromTimestamp("not-a-date", "UTC"), null);
  });

  it("aggregates only verified completed records in-window and omits empty slides", () => {
    const summary = buildReplaySummary(
      baseReplayInput({
        focusSessions: [
          // Current window: 3 valid sessions, 1 invalid completed, 1 outside window.
          {
            startedAt: "2026-12-18T09:15:00.000Z",
            creditedMinutes: 50,
            isValid: true,
            status: "completed",
          },
          {
            startedAt: "2026-12-19T21:40:00.000Z",
            creditedMinutes: 70,
            isValid: true,
            status: "completed",
          },
          {
            startedAt: "2026-12-21T08:10:00.000Z",
            creditedMinutes: 30,
            isValid: true,
            status: "completed",
          },
          {
            startedAt: "2026-12-20T10:00:00.000Z",
            creditedMinutes: 45,
            isValid: false,
            status: "completed",
          },
          {
            startedAt: "2026-12-10T10:00:00.000Z",
            creditedMinutes: 120,
            isValid: true,
            status: "running",
          },
          // Previous window: 100 valid minutes.
          {
            startedAt: "2026-12-12T10:00:00.000Z",
            creditedMinutes: 100,
            isValid: true,
            status: "completed",
          },
          // Outside both windows.
          {
            startedAt: "2026-11-01T10:00:00.000Z",
            creditedMinutes: 400,
            isValid: true,
            status: "completed",
          },
        ],
        completedTasks: [
          { completedAt: "2026-12-18T12:00:00.000Z", category: "work" },
          { completedAt: "2026-12-19T12:00:00.000Z", category: "study" },
          { completedAt: "2026-12-20T12:00:00.000Z", category: "study" },
          { completedAt: "2026-12-11T12:00:00.000Z", category: "health" },
        ],
        guardDays: [
          { date: "2026-12-18", status: "shield" },
          { date: "2026-12-19", status: "shield" },
          { date: "2026-12-20", status: "rescued" },
          { date: "2026-12-21", status: "broken" },
          { date: "2026-12-22", status: "none" },
        ],
        blockedAttempts: [
          { occurredAt: "2026-12-19T15:00:00.000Z" },
          { occurredAt: "2026-12-20T15:00:00.000Z" },
          { occurredAt: "2026-12-01T15:00:00.000Z" },
        ],
        coinEntries: [
          { createdAt: "2026-12-18T15:00:00.000Z", delta: 25 },
          { createdAt: "2026-12-19T15:00:00.000Z", delta: -10 },
          { createdAt: "2026-12-11T15:00:00.000Z", delta: 90 },
        ],
        xpEntries: [
          { createdAt: "2026-12-19T15:00:00.000Z", xp: 40 },
          { createdAt: "2026-12-02T15:00:00.000Z", xp: 200 },
        ],
      }),
    );

    assert.equal(summary.focusMinutes, 150);
    assert.equal(summary.previousFocusMinutes, 100);
    assert.equal(summary.focusDeltaPercent, 50);
    assert.equal(summary.validSessionCount, 3);
    assert.equal(summary.completedSessionCount, 4);
    assert.equal(summary.validRate, 0.75);
    assert.equal(summary.activeDays, 3);
    // 21:40–22:40 UTC has 70 minutes, the largest single hour bucket.
    assert.equal(summary.peakHour, 21);
    assert.equal(summary.tasksCompleted, 3);
    assert.equal(summary.previousTasksCompleted, 1);
    assert.equal(summary.topCategory, "study");
    assert.equal(summary.categoryCounts.study, 2);
    assert.equal(summary.guardHeldDays, 3);
    assert.equal(summary.shieldDays, 2);
    assert.equal(summary.rescuedDays, 1);
    assert.equal(summary.brokenDays, 1);
    assert.equal(summary.blockedAttempts, 2);
    assert.equal(summary.coinsEarned, 25);
    assert.equal(summary.xpEarned, 40);
    assert.equal(summary.hasActivity, true);
    assert.deepEqual(summary.slides, [
      "cover",
      "focus",
      "golden_hour",
      "tasks",
      "guard",
      "rewards",
      "closing",
    ]);
  });

  it("treats an empty window as no story and skips slides with no data", () => {
    const empty = buildReplaySummary(baseReplayInput());
    assert.equal(empty.hasActivity, false);
    assert.equal(empty.slides.length, 0);
    assert.equal(empty.focusDeltaPercent, null);
    assert.equal(empty.titleId, "foundation_builder");
    assert.equal(empty.peakHour, null);
    assert.equal(empty.topCategory, null);

    const focusOnly = buildReplaySummary(
      baseReplayInput({
        focusSessions: [
          {
            startedAt: "2026-12-22T06:00:00.000Z",
            creditedMinutes: 45,
            isValid: true,
            status: "completed",
          },
        ],
      }),
    );
    assert.equal(focusOnly.hasActivity, true);
    assert.deepEqual(focusOnly.slides, ["cover", "focus", "golden_hour", "closing"]);
    assert.equal(focusOnly.titleId, "sunrise_gatekeeper");
  });

  it("selects deterministic titles from the verified aggregate shape", () => {
    const steady = buildReplaySummary(
      baseReplayInput({
        focusSessions: ["2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20", "2026-12-21"].map(
          (day) => ({
            startedAt: `${day}T04:00:00.000Z`,
            creditedMinutes: 25,
            isValid: true,
            status: "completed",
          }),
        ),
      }),
    );
    assert.equal(steady.titleId, "steady_keeper");

    const night = buildReplaySummary(
      baseReplayInput({
        focusSessions: [
          {
            startedAt: "2026-12-22T22:10:00.000Z",
            creditedMinutes: 60,
            isValid: true,
            status: "completed",
          },
        ],
      }),
    );
    assert.equal(night.titleId, "midnight_architect");

    const finisher = buildReplaySummary(
      baseReplayInput({
        focusSessions: [1, 2, 3].map((day) => ({
          startedAt: `2026-12-2${day}T14:00:00.000Z`,
          creditedMinutes: 40,
          isValid: true,
          status: "completed",
        })),
        completedTasks: [
          { completedAt: "2026-12-21T10:00:00.000Z", category: "work" },
          { completedAt: "2026-12-22T10:00:00.000Z", category: "work" },
          { completedAt: "2026-12-23T10:00:00.000Z", category: "personal" },
        ],
      }),
    );
    assert.equal(finisher.titleId, "task_sniper");
    assert.equal(formatPeakHourRange(14), "14:00 – 15:00");
    assert.equal(formatPeakHourRange(23), "23:00 – 00:00");
    assert.equal(REPLAY_TITLES.midnight_architect.vi.title, "Kiến Trúc Sư Đêm Khuya");
  });

  it("aggregates by local timezone date boundaries and ignores non-positive ledger rows", () => {
    const summary = buildReplaySummary(
      baseReplayInput({
        timezone: "Asia/Ho_Chi_Minh",
        today: "2026-12-21",
        focusSessions: [
          // 18:30Z on Dec 20 is 01:30 on Dec 21 in Vietnam.
          {
            startedAt: "2026-12-20T18:30:00.000Z",
            creditedMinutes: 50,
            isValid: true,
            status: "completed",
          },
          // 18:30Z on Dec 6 is 01:30 on Dec 7 local, outside both the current and previous windows.
          {
            startedAt: "2026-12-06T18:30:00.000Z",
            creditedMinutes: 30,
            isValid: true,
            status: "completed",
          },
        ],
        coinEntries: [{ createdAt: "2026-12-20T10:00:00.000Z", delta: 0 }],
      }),
    );
    assert.equal(summary.focusMinutes, 50);
    assert.equal(summary.previousFocusMinutes, 0);
    assert.equal(summary.peakHour, 1);
    assert.equal(summary.coinsEarned, 0);
  });
});

describe("time capsule domain", () => {
  const today = "2026-12-23";

  it("validates date and focus-minute drafts with the SQL bounds", () => {
    const dateDraft = validateTimeCapsuleDraft(
      {
        body: "  A note for future me that is long enough.  ",
        unlockKind: "date",
        unlockDate: "2027-01-22",
        targetFocusMinutes: null,
      },
      today,
    );
    assert.equal(dateDraft.ok, true);
    if (dateDraft.ok) {
      assert.equal(dateDraft.value.body, "A note for future me that is long enough.");
      assert.equal(dateDraft.value.unlockDate, "2027-01-22");
      assert.equal(dateDraft.value.targetFocusMinutes, null);
    }

    const focusDraft = validateTimeCapsuleDraft(
      {
        body: "x".repeat(TIME_CAPSULE_BODY_MIN),
        unlockKind: "focus_minutes",
        unlockDate: null,
        targetFocusMinutes: 120,
      },
      today,
    );
    assert.equal(focusDraft.ok, true);
    if (focusDraft.ok) {
      assert.equal(focusDraft.value.targetFocusMinutes, 120);
      assert.equal(focusDraft.value.unlockDate, null);
    }
  });

  it("rejects short, long, past, too-far, wrong-kind and out-of-range drafts", () => {
    const base = {
      body: "A sufficiently long letter for later.",
      unlockKind: "date" as const,
      unlockDate: "2027-01-22",
      targetFocusMinutes: null as number | null,
    };

    assert.deepEqual(validateTimeCapsuleDraft({ ...base, body: "short" }, today), {
      ok: false,
      code: "body_too_short",
    });
    assert.deepEqual(
      validateTimeCapsuleDraft({ ...base, body: "x".repeat(TIME_CAPSULE_BODY_MAX + 1) }, today),
      { ok: false, code: "body_too_long" },
    );
    assert.deepEqual(validateTimeCapsuleDraft({ ...base, unlockDate: today }, today), {
      ok: false,
      code: "date_in_past",
    });
    assert.deepEqual(
      validateTimeCapsuleDraft({ ...base, unlockDate: addDaysToIsoDate(today, 731) }, today),
      { ok: false, code: "date_too_far" },
    );
    assert.deepEqual(
      validateTimeCapsuleDraft({ ...base, unlockDate: addDaysToIsoDate(today, 730) }, today).ok,
      true,
    );
    assert.deepEqual(
      validateTimeCapsuleDraft({ ...base, targetFocusMinutes: 60 }, today),
      { ok: false, code: "invalid_unlock_condition" },
    );
    assert.deepEqual(
      validateTimeCapsuleDraft(
        { ...base, unlockKind: "focus_minutes", unlockDate: "2027-01-01", targetFocusMinutes: 60 },
        today,
      ),
      { ok: false, code: "invalid_unlock_condition" },
    );
    assert.deepEqual(
      validateTimeCapsuleDraft(
        { ...base, unlockKind: "focus_minutes", unlockDate: null, targetFocusMinutes: 29 },
        today,
      ),
      { ok: false, code: "invalid_focus_target" },
    );
    assert.deepEqual(
      validateTimeCapsuleDraft(
        { ...base, unlockKind: "focus_minutes", unlockDate: null, targetFocusMinutes: 5001 },
        today,
      ),
      { ok: false, code: "invalid_focus_target" },
    );
    assert.equal(
      validateTimeCapsuleDraft(
        { ...base, unlockKind: "focus_minutes", unlockDate: null, targetFocusMinutes: 120.5 },
        today,
      ).ok,
      false,
    );
    assert.deepEqual(
      validateTimeCapsuleDraft(
        { ...base, unlockKind: "soon" as "date" },
        today,
      ),
      { ok: false, code: "invalid_unlock_kind" },
    );
  });

  it("helpers handle date keys, timezone dates, state derivation and progress", () => {
    assert.equal(isDateKey("2028-02-29"), true);
    assert.equal(isDateKey("2027-02-29"), false);
    assert.equal(isDateKey("2026-13-01"), false);
    assert.equal(addDaysToIsoDate("2026-12-31", 1), "2027-01-01");
    assert.equal(
      localDateKeyInTimezone("Asia/Ho_Chi_Minh", new Date("2026-12-20T18:30:00.000Z")),
      "2026-12-21",
    );

    const baseCapsule = {
      unlockKind: "date" as const,
      unlockDate: "2026-12-21",
      targetFocusMinutes: null,
      currentFocusMinutes: null,
      timezone: "UTC",
      openedAt: null,
    };
    assert.equal(deriveTimeCapsuleState(baseCapsule, new Date("2026-12-20T12:00:00.000Z")), "sealed");
    assert.equal(deriveTimeCapsuleState(baseCapsule, new Date("2026-12-21T12:00:00.000Z")), "ready");
    assert.equal(
      deriveTimeCapsuleState({ ...baseCapsule, openedAt: "2026-12-21T12:05:00.000Z" }, new Date()),
      "opened",
    );

    const focusCapsule = {
      unlockKind: "focus_minutes" as const,
      targetFocusMinutes: 120,
      currentFocusMinutes: 45,
    };
    assert.equal(deriveTimeCapsuleState({ ...baseCapsule, ...focusCapsule }, new Date()), "sealed");
    assert.equal(
      deriveTimeCapsuleState(
        { ...baseCapsule, ...focusCapsule, currentFocusMinutes: 120 },
        new Date(),
      ),
      "ready",
    );
    assert.deepEqual(computeTimeCapsuleProgress(focusCapsule), {
      currentMinutes: 45,
      targetMinutes: 120,
      remainingMinutes: 75,
      percent: 38,
    });
    assert.equal(computeTimeCapsuleProgress({ unlockKind: "date", targetFocusMinutes: null, currentFocusMinutes: null }), null);

    assert.equal(parseTimeCapsuleState("ready"), "ready");
    assert.equal(parseTimeCapsuleState("weird"), "sealed");
    assert.equal(parseTimeCapsuleUnlockKind("focus_minutes"), "focus_minutes");
    assert.equal(parseTimeCapsuleUnlockKind("other"), "date");
    assert.match(timeCapsuleValidationMessage("date_too_far", "vi"), /730/);
    assert.match(timeCapsuleValidationMessage("body_too_short", "en"), /20/);
  });
});

describe("victory jar domain", () => {
  it("validates and trims notes within 1–280 characters", () => {
    assert.equal(normalizeVictoryNoteBody("  hello  "), "hello");
    assert.deepEqual(validateVictoryNoteBody("   "), { ok: false, code: "empty" });
    assert.deepEqual(validateVictoryNoteBody("x".repeat(VICTORY_NOTE_BODY_MAX + 1)), {
      ok: false,
      code: "too_long",
    });
    assert.deepEqual(validateVictoryNoteBody("  done  "), { ok: true, body: "done" });
    assert.equal(validateVictoryNoteBody("x".repeat(VICTORY_NOTE_BODY_MAX)).ok, true);
    assert.match(victoryNoteValidationMessage("empty", "vi"), /nhỏ/);
    assert.match(victoryNoteValidationMessage("too_long", "en"), /280/);
  });

  it("sorts pinned first, then newest, with stable id tie-break", () => {
    const sorted = sortVictoryNotes([
      note({ id: "b", createdAt: "2026-12-20T10:00:00.000Z" }),
      note({ id: "c", createdAt: "2026-12-21T10:00:00.000Z" }),
      note({ id: "a", createdAt: "2026-12-20T10:00:00.000Z" }),
      note({ id: "d", isPinned: true, createdAt: "2026-12-19T10:00:00.000Z" }),
      note({ id: "e", isPinned: true, createdAt: "2026-12-22T10:00:00.000Z" }),
    ]);
    assert.deepEqual(
      sorted.map((entry) => entry.id),
      ["e", "d", "c", "b", "a"],
    );

    const added = orderVictoryNotesWith(sorted, note({ id: "f", createdAt: "2026-12-23T10:00:00.000Z" }));
    assert.equal(added[0]?.id, "e");
    assert.equal(added[2]?.id, "f");

    const updated = applyVictoryDraw(added, {
      ...added.find((entry) => entry.id === "c")!,
      drawCount: 2,
      lastDrawnAt: "2026-12-23T12:00:00.000Z",
    });
    assert.equal(updated.find((entry) => entry.id === "c")?.drawCount, 2);
  });

  it("picks a random note while skipping the immediately previous draw", () => {
    assert.equal(pickVictoryNote([]), null);

    const only = note({ id: "only" });
    assert.equal(pickVictoryNote([only], () => 0)?.id, "only");

    const notes = [
      note({ id: "a", lastDrawnAt: "2026-12-22T10:00:00.000Z" }),
      note({ id: "b", lastDrawnAt: "2026-12-21T10:00:00.000Z" }),
      note({ id: "c", lastDrawnAt: null }),
    ];
    // The latest lastDrawnAt is "a", so candidates are b and c.
    assert.equal(pickVictoryNote(notes, () => 0)?.id, "b");
    assert.equal(pickVictoryNote(notes, () => 0.99)?.id, "c");
    for (let i = 0; i < 20; i += 1) {
      assert.notEqual(pickVictoryNote(notes, () => i / 20)?.id, "a");
    }

    const noPrevious = [note({ id: "x" }), note({ id: "y" })];
    assert.equal(pickVictoryNote(noPrevious, () => 0)?.id, "x");
    assert.equal(pickVictoryNote(noPrevious, () => 0.99)?.id, "y");
  });
});

describe("discover navigation entry points", () => {
  it("exposes the discover hub and all three features in command routes", () => {
    const discover = filterCommandRoutes("discover");
    const hrefs = discover.map((route) => route.href);
    assert.ok(hrefs.includes("/discover"));
    assert.ok(hrefs.includes("/discover/replay"));
    assert.ok(hrefs.includes("/discover/letters"));
    assert.ok(hrefs.includes("/discover/jar"));

    assert.equal(filterCommandRoutes("thước phim")[0]?.href, "/discover/replay");
    assert.ok(
      filterCommandRoutes("victory jar").some((route) => route.href === "/discover/jar"),
    );
    assert.equal(filterCommandRoutes("hũ chiến thắng")[0]?.href, "/discover/jar");
  });
});
