import assert from "node:assert/strict";
import test from "node:test";
import {
  buildGuardOverview,
  classifyGuardDay,
  GUARD_RESCUE_WINDOW_MINUTES,
  GUARD_SHIELD_BONUS_COINS,
  recentLocalDates,
} from "../lib/domain/guard-integrity.ts";

const DATES = ["2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23"];

test("guard: completed plan without early off is a shield day", () => {
  const day = classifyGuardDay("2026-12-23", "completed", []);
  assert.equal(day.status, "shield");
  assert.equal(day.earlyOffCount, 0);
});

test("guard: re-arming within 15 minutes rescues a completed day", () => {
  const day = classifyGuardDay("2026-12-23", "completed", [
    { eventType: "monitoring_disabled", occurredAt: "2026-12-23T20:00:00.000Z", localDate: "2026-12-23" },
    {
      eventType: "monitoring_rearmed",
      occurredAt: `2026-12-23T20:${String(GUARD_RESCUE_WINDOW_MINUTES).padStart(2, "0")}:00.000Z`,
      localDate: "2026-12-23",
    },
  ]);
  assert.equal(day.status, "rescued");
  assert.equal(day.wasRescued, true);
});

test("guard: re-arming after 15 minutes does not rescue and marks the day broken", () => {
  const day = classifyGuardDay("2026-12-23", "completed", [
    { eventType: "monitoring_disabled", occurredAt: "2026-12-23T20:00:00.000Z", localDate: "2026-12-23" },
    { eventType: "monitoring_rearmed", occurredAt: "2026-12-23T20:16:00.000Z", localDate: "2026-12-23" },
  ]);
  assert.equal(day.status, "broken");
  assert.equal(day.wasRescued, false);
});

test("guard: unresolved early off is broken even when the plan finished", () => {
  const day = classifyGuardDay("2026-12-23", "completed", [
    { eventType: "monitoring_disabled", occurredAt: "2026-12-23T09:00:00.000Z", localDate: "2026-12-23" },
  ]);
  assert.equal(day.status, "broken");
});

test("guard: plan still active with no early off is none (not broken)", () => {
  const day = classifyGuardDay("2026-12-23", "active", []);
  assert.equal(day.status, "none");
});

test("guard: streak counts shield and rescued days and stops at broken", () => {
  const plans = [
    { date: "2026-12-20", planId: "p20", status: "completed" as const },
    { date: "2026-12-21", planId: "p21", status: "completed" as const },
    { date: "2026-12-22", planId: "p22", status: "completed" as const },
    { date: "2026-12-23", planId: "p23", status: "active" as const },
  ];
  const events = [
    { eventType: "monitoring_disabled" as const, occurredAt: "2026-12-21T10:00:00.000Z", localDate: "2026-12-21" },
    { eventType: "monitoring_rearmed" as const, occurredAt: "2026-12-21T10:05:00.000Z", localDate: "2026-12-21" },
    { eventType: "monitoring_disabled" as const, occurredAt: "2026-12-20T10:00:00.000Z", localDate: "2026-12-20" },
  ];
  const overview = buildGuardOverview({
    today: "2026-12-23",
    timezone: "Asia/Ho_Chi_Minh",
    dates: DATES,
    plans,
    events,
  });
  // Today is still active (none) so the streak continues from yesterday.
  assert.equal(overview.currentStreak, 2);
  assert.equal(overview.perfectDays, 1);
  assert.equal(overview.rescuedDays, 1);
  assert.equal(overview.brokenDays, 1);
  assert.equal(overview.todayStatus, "none");
  assert.equal(overview.bonusCoins, GUARD_SHIELD_BONUS_COINS);
});

test("guard: broken today resets the current streak", () => {
  const plans = [
    { date: "2026-12-22", planId: "p22", status: "completed" as const },
    { date: "2026-12-23", planId: "p23", status: "active" as const },
  ];
  const events = [
    { eventType: "monitoring_disabled" as const, occurredAt: "2026-12-23T08:00:00.000Z", localDate: "2026-12-23" },
  ];
  const overview = buildGuardOverview({
    today: "2026-12-23",
    timezone: "Asia/Ho_Chi_Minh",
    dates: DATES,
    plans,
    events,
  });
  assert.equal(overview.todayStatus, "broken");
  assert.equal(overview.currentStreak, 0);
});

test("guard: local date list has requested count and ends on the local today", () => {
  const now = new Date("2026-12-23T18:00:00.000Z");
  const dates = recentLocalDates("Asia/Ho_Chi_Minh", 7, now);
  assert.equal(dates.length, 7);
  assert.equal(dates[6], "2026-12-24");
  assert.equal(dates[0], "2026-12-18");
});
