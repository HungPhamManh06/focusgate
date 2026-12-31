import assert from "node:assert/strict";
import test from "node:test";
import {
  buildEffortRecap,
  buildFocusRelayViewModel,
  getRelayBlockMinutes,
  getAdaptiveRelayMinutes,
  type FocusRelayState,
} from "../lib/domain/focus-relay.ts";
import { buildMobileMissionSummary } from "../lib/domain/dashboard-state.ts";
import type { Plan } from "../lib/data/types.ts";

function makeRelayState(overrides: Partial<FocusRelayState> = {}): FocusRelayState {
  return {
    sessionId: "session-1",
    sessionIsValid: true,
    sessionCreditedMinutes: 15,
    sessionActiveSeconds: 900,
    minValidMinutes: 5,
    currentTask: {
      id: "task-current",
      title: "Write the launch brief",
      focusDone: 15,
      focusRequired: 40,
      isCompleted: false,
      inTodayPlan: true,
    },
    nextTask: {
      id: "task-next",
      title: "Review the rollout checklist",
      requiredFocusMinutes: 25,
      inTodayPlan: true,
    },
    ...overrides,
  };
}

test("Focus Relay chooses valid short/next blocks and offers explicit next actions", () => {
  assert.equal(getRelayBlockMinutes(1, 10), 10);
  assert.equal(getRelayBlockMinutes(50, 10), 25);
  assert.equal(getRelayBlockMinutes(120, 25), 60);

  const vm = buildFocusRelayViewModel(makeRelayState());
  assert.ok(vm);
  assert.equal(vm.shortBlockMinutes, 10);
  assert.equal(vm.nextBlockMinutes, 25);
  assert.equal(vm.breakMinutes, 5);
  assert.deepEqual(vm.currentAction, {
    taskId: "task-current",
    taskTitle: "Write the launch brief",
    minutes: 25,
  });
  assert.deepEqual(vm.nextAction, {
    taskId: "task-next",
    taskTitle: "Review the rollout checklist",
    minutes: 25,
  });

  // Completed tasks are never offered as "continue current task".
  const completedVm = buildFocusRelayViewModel(
    makeRelayState({
      currentTask: {
        id: "task-current",
        title: "Write the launch brief",
        focusDone: 40,
        focusRequired: 40,
        isCompleted: true,
        inTodayPlan: true,
      },
    }),
  );
  assert.equal(completedVm?.currentAction, null);
  assert.equal(completedVm?.effortRecap, null);
  assert.equal(completedVm?.nextAction?.taskId, "task-next");

  // The same task is never offered twice as current and queued next.
  const sameTaskVm = buildFocusRelayViewModel(
    makeRelayState({
      nextTask: {
        id: "task-current",
        title: "Write the launch brief",
        requiredFocusMinutes: 40,
        inTodayPlan: true,
      },
    }),
  );
  assert.equal(sameTaskVm?.nextAction, null);
});

test("Effort recap shows accumulated verified focus only for partially completed tasks", () => {
  const recap = buildEffortRecap(makeRelayState());
  assert.deepEqual(recap, {
    taskId: "task-current",
    taskTitle: "Write the launch brief",
    focusDone: 15,
    focusRequired: 40,
    remainingMinutes: 25,
    percent: 38,
    resumeMinutes: 25,
    sessionCreditedMinutes: 15,
  });

  // Full focus requirement: not partial.
  assert.equal(
    buildEffortRecap(
      makeRelayState({
        currentTask: {
          id: "task-current",
          title: "Write the launch brief",
          focusDone: 40,
          focusRequired: 40,
          isCompleted: false,
          inTodayPlan: true,
        },
      }),
    ),
    null,
  );

  // No verified focus yet or no focus target: no effort recap.
  assert.equal(
    buildEffortRecap(
      makeRelayState({
        currentTask: {
          id: "task-current",
          title: "Write the launch brief",
          focusDone: 0,
          focusRequired: 40,
          isCompleted: false,
          inTodayPlan: true,
        },
      }),
    ),
    null,
  );
  assert.equal(
    buildEffortRecap(
      makeRelayState({
        currentTask: {
          id: "task-current",
          title: "Write the launch brief",
          focusDone: 15,
          focusRequired: 0,
          isCompleted: false,
          inTodayPlan: true,
        },
      }),
    ),
    null,
  );

  // Completed tasks never show a resume step.
  assert.equal(
    buildEffortRecap(
      makeRelayState({
        currentTask: {
          id: "task-current",
          title: "Write the launch brief",
          focusDone: 15,
          focusRequired: 40,
          isCompleted: true,
          inTodayPlan: true,
        },
      }),
    ),
    null,
  );

  // A higher minimum valid threshold raises the resume block length.
  const raised = buildEffortRecap(makeRelayState({ minValidMinutes: 50 }));
  assert.equal(raised?.resumeMinutes, 50);
});

test("Mobile mission summary uses authoritative remaining Must-do count and next task", () => {
  const plan: Plan = {
    id: "plan-1",
    planDate: "2026-12-23",
    status: "active",
    confirmedAt: null,
    activatedAt: null,
    completedAt: null,
    tasks: [],
    events: [],
    progress: {
      mustDoTotal: 3,
      mustDoCompleted: 1,
      focusRequired: 60,
      focusDone: 20,
      bonusCompleted: 0,
    },
  };
  const summary = buildMobileMissionSummary(plan, {
    task: {
      id: "task-next",
      title: "Finish the report",
      description: null,
      category: "work",
      kind: "must_do",
      priority: "high",
      estimatedMinutes: 30,
      requiredFocusMinutes: 20,
      dueDate: null,
      status: "todo",
      completedAt: null,
      createdAt: "2026-12-23T01:00:00Z",
    },
    inTodayPlan: true,
    origin: "today_plan",
    badgeLabel: "Today's plan · Must-do",
    badgeTone: "accent",
    ctaKind: "view_task",
    planId: "plan-1",
    planTaskId: "pt-1",
    focusDone: 10,
    focusRequired: 20,
    reason: "Suggested because this is your highest-priority unfinished commitment.",
  });
  assert.equal(summary.hasPlan, true);
  assert.equal(summary.remainingMustDo, 2);
  assert.equal(summary.allMustDosDone, false);
  assert.equal(summary.nextTaskId, "task-next");
  assert.equal(summary.nextTaskTitle, "Finish the report");
  assert.equal(summary.startHref, "/focus?taskId=task-next");

  const done = buildMobileMissionSummary(
    {
      ...plan,
      progress: { ...plan.progress, mustDoCompleted: 3 },
    },
    null,
  );
  assert.equal(done.remainingMustDo, 0);
  assert.equal(done.allMustDosDone, true);
  assert.equal(done.startHref, "/focus");

  const noPlan = buildMobileMissionSummary(null, null);
  assert.equal(noPlan.hasPlan, false);
  assert.equal(noPlan.remainingMustDo, 0);
  assert.equal(noPlan.allMustDosDone, false);
});

test("Relay uses credited progress, skips met goals and preserves free and untargeted choices", () => {
  const state = makeRelayState({ sessionCreditedMinutes: 0, sessionActiveSeconds: 3600 });
  for (const [done, minutes] of [[30, 15], [42, 5], [45, null], [50, null], [0, 45]] as const) {
    const currentTask = { ...state.currentTask!, focusRequired: 45, focusDone: done };
    const vm = buildFocusRelayViewModel({ ...state, currentTask })!;
    assert.equal(vm.currentAction?.minutes ?? null, minutes);
    assert.equal(vm.effortRecap?.resumeMinutes ?? null, done ? minutes : null);
    assert.equal(vm.breakMinutes, 5);
    assert.equal(vm.nextAction?.taskId, "task-next");
  }
  assert.equal(getAdaptiveRelayMinutes(45, 30.1, 5), 15);
  assert.equal(getAdaptiveRelayMinutes(45, 44, 1), 5);
  assert.equal(getAdaptiveRelayMinutes(500, 0, 5), 180);
  assert.equal(getAdaptiveRelayMinutes(45, NaN, 5), null);
  assert.equal(buildFocusRelayViewModel({ ...state, currentTask: null })?.currentAction, null);
  const currentTask = { ...state.currentTask!, focusRequired: 0 };
  assert.equal(buildFocusRelayViewModel({ ...state, currentTask })?.currentAction?.minutes, 10);
});
