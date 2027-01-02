import assert from "node:assert/strict";
import test from "node:test";
import { parseAiIntent } from "../lib/domain/ai-assistant.ts";
import { preferredPeriod, allocateDay, matchTasks, rankTasks, resolveTaskList } from "../lib/domain/ai-plan.ts";
import { reminderFor } from "../lib/domain/companion.ts";
import { allowReminder, canBackupSetting, chatContext } from "../components/shell/companion-policy.ts";
import type { Task } from "../lib/data/types";
import type { TaskContext } from "../lib/domain/ai-plan";
const tasks = ["IELTS listening", "IELTS reading", "Code", "Yoga"].map((title, id) => ({
  title,
  id: String(id),
  status: "todo",
  priority: "medium",
  kind: id === 3 ? "must_do" : "should_do",
  requiredFocusMinutes: 0,
  estimatedMinutes: 25,
})) as Task[];
const board = { items: [{ date: "2027-01-02", task: "2", slot: 1 }], noon: "12:00", evening: "18:00" };
const context = {
  board,
  today: "2027-01-02",
  slot: 1,
  snapshot: { priority: { taskId: "1" } },
} as TaskContext;
test("Advice about today's schedule is not a progress lookup", () => {
  for (const message of [
    "Tôi thường xuyên mất tập trung khi học tiếng Anh. Hãy phân tích và đề xuất cho tôi phương pháp học phù hợp với lịch trình hôm nay.",
    "Phan tich tien do hom nay va de xuat cach hoc",
    "How should I practice English given my progress today?",
  ]) assert.equal(parseAiIntent(message).type, "coach", message);
  assert.equal(parseAiIntent("Hôm nay mình thấy khá căng thẳng").type, "general");
  assert.equal(parseAiIntent("Hôm nay tôi còn việc gì?").type, "status_summary");
});
test("Vietnamese Studio, remaining work and batch scheduling from chat", () => {
  const studio = parseAiIntent("vào buồng lái studio cho tôi");
  assert.ok(studio.type === "navigate" && studio.path === "/focus?studio=1");
  assert.equal(parseAiIntent("hôm nay tôi còn mấy tasks nữa").type, "status_summary");
  const intent = parseAiIntent("chuyển việc học IELTS theo chat gpt và ôn java sang ngày mai cho tôi");
  assert.ok(intent.type === "carry");
  const open = ["Học IELTS theo chat gpt", "Ôn Java"].map((title, i) => ({ ...tasks[i]!, title }));
  assert.deepEqual(resolveTaskList(open, intent.taskQuery), { found: open, unresolved: [] });
  assert.equal(parseAiIntent("tìm 2 tasks đó ở trong nhiệm vụ là sẽ thấy").type, "find_tasks");
  assert.equal(resolveTaskList(tasks, "Code và IELTS").unresolved.length, 1);
  assert.deepEqual(resolveTaskList(tasks, "Code và missing").unresolved, ["missing"]);
  const combined = { ...tasks[0]!, title: "Code và Yoga" };
  assert.deepEqual(resolveTaskList([...tasks, combined], combined.title).found, [combined]);
});
test("GateBot ranks live, selected, pinned, roadmap and must-do work", () => {
  assert.equal(rankTasks(tasks, { ...context, activeId: "0", selectedId: "3" })[0]?.id, "0");
  assert.equal(rankTasks(tasks, { ...context, selectedId: "3" })[0]?.id, "3");
  assert.deepEqual(
    rankTasks(tasks, context)
      .slice(0, 3)
      .map((t) => t.id),
    ["1", "2", "3"],
  );
  assert.equal(matchTasks(tasks, "IELTS").length, 2);
  assert.equal(matchTasks(tasks, "IELTS reading").length, 1);
  assert.equal(matchTasks(tasks, "wrong").length, 0);
});
test("GateBot planner stays within remaining time and respects existing tasks", () => {
  assert.equal(allocateDay(tasks, context.board, 1435, false).length, 0);
  assert.equal(allocateDay(tasks, context.board, 1380, true, [{ slot: 2, minutes: 55 }]).length, 0);
  assert.equal(allocateDay(tasks, context.board, 500, true).length, 3);
});
test("GateBot commands cover client prompts in both locales", () => {
  for (const [message, expected] of Object.entries({
    "Tập trung học IELTS 25 phút": "start_focus",
    "Chia nhỏ nhiệm vụ này giúp tôi": "steps",
    "Chuyển việc này sang buổi tối": "move",
    "Tôi muốn nghỉ 20 phút": "rest",
    "Tôi đang mất động lực": "coach",
    "Tạm dừng phiên này": "pause_focus",
    "Tổng kết tuần": "weekly",
    "Tổng kết tối": "evening",
    "Chuyển IELTS sang mai": "carry",
    "Open Mood": "navigate",
    "Open Studio": "navigate",
    "Plan my day": "plan_day",
    "Good morning": "morning",
  }))
    assert.equal(parseAiIntent(message).type, expected, message);
  for (const vi of [true, false])
    for (const slot of ["morning", "afternoon", "evening"])
      assert.notEqual(parseAiIntent(reminderFor(slot, vi).prompt).type, "general");
});
test("Fresh private context, no backup leakage, quiet hours across midnight", () => {
  const prefs = { disabled: [], quietStart: 22, quietEnd: 6 };
  assert.equal(allowReminder(prefs, 23, false, false), false);
  assert.equal(allowReminder(prefs, 5, false, false), false);
  assert.equal(allowReminder(prefs, 6, false, false), true);
  assert.equal(allowReminder(prefs, 7, false, true), false);
  assert.equal(allowReminder(prefs, 7, true, false), false);
  assert.equal(canBackupSetting("focusgate:gatebot-messages"), false);
  assert.equal(chatContext({ sync: true }, true, "secret").conversationId, undefined);
});

test("Scheduling honors an agreed preference only when a slot fits", () => {
  assert.equal(preferredPeriod(["Tôi thích học vào buổi sáng"], 2), 0);
  assert.equal(preferredPeriod(["Prefer afternoon"], null), 1);
  assert.equal(preferredPeriod(["Tôi thích học vào buổi tối"], 0), 2);
  assert.equal(preferredPeriod(["Không thích học sáng"], null), null);
  assert.equal(preferredPeriod(["Prefer morning", "Prefer evening"], 1), null);
  assert.equal(preferredPeriod([], 2), 2);
  assert.equal(allocateDay(tasks, context.board, 500, false, [], 2)[0]?.slot, 2);
  assert.notEqual(allocateDay(tasks, context.board, 830, false, [], 0)[0]?.slot, 0);
});
test("Keep the user's roadmap order within the current period", () => {
  const board = {
    ...context.board,
    items: [...context.board.items, { ...context.board.items[0]!, task: "0" }],
  };
  assert.deepEqual(
    rankTasks(tasks, { ...context, board }).map((t) => t.id),
    ["1", "2", "0", "3"],
  );
});
