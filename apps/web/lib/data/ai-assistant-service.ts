import "server-only";
import { createHash } from "node:crypto";
import { getSupabaseContext, getSupabaseUserTimezone } from "@/lib/supabase/data-client";
import { getWorkspace } from "./workspace";
import { listTasks } from "./tasks";
import { claimFocusCoinReward } from "./coin-wallet";
import { getAiRoadmap, editedBoard, saveAiRoadmap, type RoadEdit } from "./ai-roadmap";
import { allocateDay, preferredPeriod, rankTasks, matchTasks, isContextReference } from "../domain/ai-plan";
import { clock, shift } from "../domain/roadmap";

import { completeAgentPlanTask, getAgentTodayPlan, type AgentPlanSnapshot } from "@/lib/data/agent-plan";
import { createAgentTask } from "@/lib/data/agent-tasks";
import { enqueueDeviceCommand } from "@/lib/data/device-commands";
import { recordAgentTrace } from "@/lib/data/logmoth-trace";
import {
  completeFocusSession,
  getActiveSession,
  pauseFocusSession,
  resumeFocusSession,
  startFocusSession,
} from "@/lib/data/focus";
import { activateUnlockPass } from "@/lib/data/v2-settings";
import {
  normalizeVietnameseMatch,
  parseAiIntent,
  type AiChatResponse,
  type AiClientCommand,
  type AiDeviceCommand,
} from "@/lib/domain/ai-assistant";

export interface RunFocusGateAiOptions {
  confirmUnlock?: boolean;
  clientId?: string;
  locale?: "vi" | "en";
  selectedTaskId?: string;
  privateMode?: boolean;
  cloud?: boolean;
  confirmed?: string;
  learning?: boolean;
  memories?: string[];
  sourcePlatform?: "web" | "windows" | "android";
}

function isEnglishPrompt(text: string): boolean {
  const hasViDiacritics = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(
    text,
  );
  if (hasViDiacritics) return false;
  return /\b(add|create|start|focus|pause|resume|complete|finish|today|status|next|unlock|task|summary|help|what|how|open|launch|close|mute|volume|lock|dark|light)\b/i.test(
    text,
  );
}

async function callOptionalLlm(
  prompt: string,
  contextSummary: string,
  en: boolean,
  requestId: string,
): Promise<{ reply: string; provider: "gemini" | "openai" } | null> {
  const startedAt = Date.now();
  const steps: string[] = [];
  let lastModel = "none";
  const emitTrace = (status: string) => {
    try {
      recordAgentTrace({
        requestId,
        operation: "ai.call_optional_llm",
        model: lastModel,
        status,
        durationMs: Date.now() - startedAt,
        steps,
      });
    } catch {
      // Tracing is best effort and must never change the AI response path.
    }
  };
  const systemPrompt = en
    ? `You are GateBot, a supportive focus companion. Suggest one achievable next step in 2-3 sentences. Never claim to have changed the user’s account or device. Today’s totals:\n${contextSummary}`
    : `Bạn là GateBot, người bạn đồng hành giúp tập trung. Hãy lắng nghe và gợi ý một bước nhỏ khả thi trong 2-3 câu tiếng Việt. Không nói rằng bạn đã thay đổi tài khoản hoặc thiết bị. Tiến độ hôm nay:\n${contextSummary}`;

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    try {
      const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.0-flash";
      lastModel = model;
      steps.push("gemini:request");
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: { maxOutputTokens: 260, temperature: 0.4 },
          }),
          signal: AbortSignal.timeout(12_000),
        },
      );
      if (res.ok) {
        const data = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (text) {
          steps.push("gemini:ok");
          emitTrace("ok");
          return { reply: text, provider: "gemini" };
        }
      }
      steps.push("gemini:empty");
    } catch {
      steps.push("gemini:error");
      // Fall through
    }
  } else {
    steps.push("gemini:not_configured");
  }

  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  if (openaiKey) {
    try {
      const model = process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";
      lastModel = model;
      steps.push("openai:request");
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: prompt },
          ],
          max_tokens: 260,
          temperature: 0.4,
        }),
        signal: AbortSignal.timeout(12_000),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const text = data.choices?.[0]?.message?.content?.trim();
        if (text) {
          steps.push("openai:ok");
          emitTrace("ok");
          return { reply: text, provider: "openai" };
        }
      }
      steps.push("openai:empty");
    } catch {
      steps.push("openai:error");
      // Fall through
    }
  } else {
    steps.push("openai:not_configured");
  }

  emitTrace("unavailable");
  return null;
}

async function dispatchDeviceCommand(
  command: AiDeviceCommand,
  en: boolean,
  options: RunFocusGateAiOptions,
  request?: Request,
): Promise<AiChatResponse> {
  const isDistraction =
    (command.type === "open_url_in_browser" || command.type === "launch_app") &&
    Boolean(command.isDistraction);

  // Gate-Aware Guardrail: if Gate is locked & target is a distraction, ask to spend 10m from wallet first!
  if (isDistraction) {
    const snapshot = await getAgentTodayPlan(request);
    if (!snapshot.unlocked) {
      if (options.confirmed !== "unlock-device") {
        const mustLeft = (snapshot.plan?.tasks ?? []).filter(
          (t) => t.kind === "must_do" && t.status !== "completed",
        ).length;
        return {
          reply: en
            ? `FocusGate is currently locked (${mustLeft} Must-do left). You have ${snapshot.activeGrantMinutes}m in your wallet — would you like to spend 10m to unlock and run "${command.label}"?`
            : `Cổng FocusGate đang khóa (còn ${mustLeft} việc Bắt buộc). Ví thưởng của bạn đang có ${snapshot.activeGrantMinutes} phút — bạn có muốn dùng 10 phút thưởng để mở khóa và thực hiện "${command.label}" không?`,
          action: {
            type: "gate_confirm",
            executed: false,
            label: en ? "Gate locked · Confirm 10m pass" : "Cổng đang khóa · Cần xác nhận 10p",
          },
          clientCommands: [],
          deviceCommand: null,
          confirmKey: "unlock-device",
          pendingConfirmation: {
            type: "unlock_and_run",
            minutes: 10,
            command,
            buttonLabel: en ? "Use 10m & Open Now" : "Dùng 10p thưởng & Mở ngay",
          },
          shouldRefresh: false,
          provider: "focusgate-engine",
        };
      }

      // User confirmed! Spend 10m from reward wallet first.
      try {
        await activateUnlockPass(10, request);
        options.confirmUnlock = true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "";
        return {
          reply: en
            ? `Could not unlock 10m pass (${msg || "not enough earned minutes"}). Complete a focus session or Must-do task first!`
            : `Chưa thể dùng 10 phút thưởng (${msg || "không đủ số dư ví thưởng"}). Hãy hoàn thành thêm phiên tập trung hoặc việc Bắt buộc trước nhé!`,
          action: {
            type: "unlock_pass",
            executed: false,
            label: en ? "Insufficient wallet balance" : "Chưa đủ phút thưởng",
          },
          clientCommands: [],
          deviceCommand: null,
          shouldRefresh: false,
          provider: "focusgate-engine",
        };
      }
    }
  }

  // Enqueue into cross-device remote queue if targeting another device (or general remote sync)
  const source = options.sourcePlatform ?? "web";
  const shouldEnqueueRemote =
    (source === "web" && (command.targetPlatform === "windows" || command.targetPlatform === "android")) ||
    (source === "android" && command.targetPlatform === "windows") ||
    (source === "windows" && command.targetPlatform === "android");

  if (shouldEnqueueRemote) {
    await enqueueDeviceCommand(
      {
        targetPlatform: command.targetPlatform,
        commandType: command.type,
        payload: command as unknown as Record<string, unknown>,
      },
      request,
    );
  }

  const clientCommands: AiClientCommand[] = [];
  if (command.type === "open_url_in_browser" && source === "web" && command.targetPlatform !== "android") {
    clientCommands.push({ type: "open_url", url: command.url, label: command.label });
  }

  const targetNote =
    command.targetPlatform === "windows"
      ? en
        ? " on Windows PC"
        : " trên máy tính Windows"
      : command.targetPlatform === "android"
        ? en
          ? " on Android phone"
          : " trên điện thoại Android"
        : "";

  const unlockPrefix = options.confirmUnlock
    ? en
      ? "Unlocked 10m pass and "
      : "Đã dùng 10 phút thưởng và "
    : en
      ? "Executing: "
      : "Đang thực thi: ";

  return {
    reply: `${unlockPrefix}${command.label}${targetNote}.`,
    action: {
      type: command.type,
      executed: true,
      label: command.label,
    },
    clientCommands,
    deviceCommand: command,
    shouldRefresh: Boolean(options.confirmUnlock),
    provider: "focusgate-engine",
  };
}

async function finish(id: string, request?: Request) {
  const done = await completeFocusSession(id, request);
  if (done.sessionType === "standard_focus" && done.isValid)
    await claimFocusCoinReward(id, request).catch(() => null);
  return done;
}

export async function runFocusGateAi(
  message: string,
  request?: Request,
  options: RunFocusGateAiOptions = {},
): Promise<AiChatResponse> {
  const en = options.locale ? options.locale === "en" : isEnglishPrompt(message);
  const t = (vi: string, english: string) => (en ? english : vi);
  const intent = parseAiIntent(message);
  function answer(reply: string, executed?: string, path?: string): AiChatResponse {
    return {
      reply,
      action: executed ? { type: executed, executed: true, label: t("Đã thực hiện", "Done") } : null,
      clientCommands: path ? [{ type: "navigate", path, label: path }] : [],
      shouldRefresh: !!executed,
      provider: "focusgate-engine",
    };
  }
  const review = (key: unknown, reply: string): AiChatResponse | null => {
    const confirmKey = createHash("sha256")
      .update(JSON.stringify([intent.type, key]))
      .digest("hex");
    return options.confirmed === confirmKey ? null : { ...answer(reply), confirmKey };
  };
  if (intent.type === "navigate") return answer(intent.label, undefined, intent.path);
  if (intent.type === "set_theme") {
    const label = t("Đổi giao diện", "Change theme");
    const ask = options.privateMode && review(intent.mode, label + "?");
    return ask || { ...answer(label), clientCommands: [{ type: "set_theme", mode: intent.mode, label }] };
  }
  if (intent.type === "device_command") {
    if (
      (options.privateMode ||
        intent.command.type === "close_app" ||
        intent.command.type === "system_action") &&
      options.confirmed !== "unlock-device"
    ) {
      const ask = review(intent.command, intent.command.label + "?");
      if (ask) return ask;
    }
    return dispatchDeviceCommand(intent.command, en, options, request);
  }
  if (intent.type === "coach")
    return answer(
      t(
        "Mình ở đây. Thử hít thở chậm một phút rồi chọn một bước nhỏ nhé. Gõ “Mở Mood” để khởi động lại trong 1 hoặc 5 phút.",
        "I'm here. Take a slow breath and pick one small step. Say “Open Mood” for a one or five minute restart.",
      ),
    );
  if (intent.type === "rest" || intent.type === "unlock_pass") {
    const minutes = intent.minutes;
    const wallet = (await getAgentTodayPlan(request)).activeGrantMinutes;
    if (minutes < 1 || minutes > wallet)
      return answer(
        t(
          `Quỹ còn ${wallet} phút. Hãy chọn số phút trong quỹ.`,
          `You have ${wallet} minutes. Pick a duration within your balance.`,
        ),
      );
    const ask = review(
      [minutes, wallet],
      t(
        `Dùng ${minutes} phút giải trí trong quỹ ${wallet} phút?`,
        `Spend ${minutes} of your ${wallet} reward minutes?`,
      ),
    );
    if (ask) return ask;
    await activateUnlockPass(minutes, request);
    return answer(t(`Đã mở khóa ${minutes} phút.`, `Unlocked for ${minutes} minutes.`), "unlock_pass");
  }
  const ctx = await getSupabaseContext(request);
  const zone = ctx
    ? await getSupabaseUserTimezone(ctx.supabase, ctx.userId)
    : (await getWorkspace()).profile.timezone;
  const { board, version } = await getAiRoadmap(request);
  const { date, minute, slot } = clock(zone, board);
  if (intent.type === "create_task" || intent.type === "create_habit") {
    const { parseNaturalDateFromTitle } = await import("@/lib/domain/upcoming-schedule");
    const parsed = parseNaturalDateFromTitle(intent.title, date);
    const title = parsed.cleanTitle || intent.title;
    const ask = review(
      [date, title],
      t(`Thêm “${title}” vào ${parsed.dueDate ?? date}?`, `Add “${title}” on ${parsed.dueDate ?? date}?`),
    );
    if (ask) return ask;
    await createAgentTask(
      {
        title,
        category: "other",
        kind: intent.type === "create_task" ? intent.kind : "should_do",
        priority: "medium",
        estimatedMinutes: intent.estimatedMinutes,
        requiredFocusMinutes: 0,
        isDailyHabit: intent.type === "create_habit",
        addToTodayPlan: !parsed.dueDate || parsed.dueDate <= date,
        dueDate: parsed.dueDate,
      },
      request,
    );
    return answer(t("Đã thêm ", "Added ") + title, intent.type);
  }
  const active = await getActiveSession(request);
  if (intent.type === "pause_focus" || intent.type === "resume_focus" || intent.type === "complete_focus") {
    if (!active) return answer(t("Bạn chưa có phiên đang mở.", "No open session."));
    const end = intent.type === "complete_focus";
    const pause = intent.type === "pause_focus";
    const label = end
      ? t("Lưu và kết thúc", "Save and finish")
      : pause
        ? t("Tạm dừng", "Pause")
        : t("Tiếp tục", "Resume");
    const ask =
      (end || options.privateMode) &&
      review(
        [active.id, active.status],
        label + " · " + (active.taskTitle ?? active.plannedMinutes + "m") + "?",
      );
    if (ask) return ask;
    if (end) {
      const done = await finish(active.id, request);
      return answer(
        t(
          `Đã lưu phiên, ghi nhận ${done.creditedMinutes} phút.`,
          `Saved session, ${done.creditedMinutes} minutes credited.`,
        ),
        intent.type,
      );
    }
    if (pause) await pauseFocusSession(active.id, request);
    else await resumeFocusSession(active.id, request);
    return answer(label, intent.type, pause ? undefined : "/focus?studio=1");
  }
  const snapshot = await getAgentTodayPlan(request);
  const all = await listTasks({}, request);
  const ranked = rankTasks(all, {
    today: date,
    slot,
    board,
    snapshot,
    activeId: active?.taskId,
    selectedId: options.selectedTaskId,
  });
  const planned = snapshot.plan?.tasks ?? [];
  const todo = planned.filter((p) => p.status !== "completed");
  const done = planned.length - todo.length;
  const next = ranked[0];
  const current = options.selectedTaskId ? ranked.find((task) => task.id === options.selectedTaskId) : next;
  const query = ("taskQuery" in intent ? (intent.taskQuery ?? "") : "").replace(
    /\s+(giúp tôi|giup toi|please)$/i,
    "",
  );
  const matches = isContextReference(query) ? (current ? [current] : []) : matchTasks(ranked, query);
  const task = matches.length === 1 ? matches[0] : undefined;
  const clarify = () =>
    answer(
      matches.length > 1
        ? t("Bạn muốn chọn việc nào? ", "Which task? ") +
            matches
              .slice(0, 5)
              .map((m) => m.title)
              .join(" · ")
        : t(
            "Mình chưa tìm thấy việc này. Hãy chọn nhiệm vụ hoặc nhập tên đầy đủ.",
            "Please choose a task or enter its full name.",
          ),
    );
  if (intent.type === "start_focus") {
    if ((query || options.selectedTaskId) && !task) return clarify();
    const plannedMinutes = intent.plannedMinutes;
    const taskId = task?.id ?? null;
    const minimum = Math.max(
      taskId ? 1 : 5,
      Math.ceil((snapshot.plan?.minValidMinutes ?? active?.minValidMinutes ?? 1) / 2),
    );
    if (!Number.isInteger(plannedMinutes) || plannedMinutes < minimum || plannedMinutes > 180)
      return answer(
        t(
          `Chọn thời lượng từ ${minimum} đến 180 phút.`,
          `Choose a duration between ${minimum} and 180 minutes.`,
        ),
      );
    if (options.confirmed && !active && !options.privateMode)
      return answer(
        t(
          "Phiên cũ đã kết thúc. Hãy yêu cầu bắt đầu lại.",
          "That session has ended. Please request a new start.",
        ),
      );
    const title = task?.title ?? t("Tự do", "Free focus");
    if (active && active.taskId === taskId)
      return answer(t("Phiên này đang mở.", "This session is already open."), undefined, "/focus?studio=1");
    const warning = active
      ? t(
          `Lưu phiên “${active.taskTitle ?? "Tự do"}” (cần đủ ${active.minValidMinutes} phút để tính điểm) rồi `,
          `Save “${active.taskTitle ?? "Free focus"}” (minimum ${active.minValidMinutes}m for credit) then `,
        )
      : "";
    const ask =
      (active || options.privateMode) &&
      review(
        [active?.id, active?.status, taskId, plannedMinutes],
        warning +
          t(
            `bắt đầu “${title}” ${plannedMinutes} phút?`,
            `start “${title}” for ${plannedMinutes} minutes?`,
          ),
      );
    if (ask) return ask;
    if (active) await finish(active.id, request);
    try {
      await startFocusSession(
        {
          clientId: options.clientId,
          taskId,
          plannedMinutes,
          mode:
            plannedMinutes === 25 ? "pomodoro_25_5" : plannedMinutes === 50 ? "pomodoro_50_10" : "custom",
        },
        request,
      );
    } catch (error) {
      if (active)
        return answer(
          t(
            "Đã lưu phiên trước. Chưa xác minh được phiên mới, hãy kiểm tra Studio.",
            "Previous session saved. Check Studio for the new session.",
          ),
          "complete_focus",
          "/focus",
        );
      throw error;
    }
    return answer(title + " · " + plannedMinutes + "m", "start_focus", "/focus?studio=1");
  }
  if (intent.type === "complete_task") {
    if (!task) return clarify();
    const item = todo.find((p) => p.taskId === task.id);
    if (!item)
      return answer(t("Việc này chưa thuộc kế hoạch hôm nay.", "This task is outside today's plan."));
    if (item.focusDone < item.requiredFocusMinutes)
      return answer(t("Còn thiếu ", "Still needs ") + (item.requiredFocusMinutes - item.focusDone) + "m");
    const ask = review(
      item.planTaskId,
      t("Xác nhận hoàn thành ", "Confirm completion of ") + item.title + "?",
    );
    if (ask) return ask;
    await completeAgentPlanTask({ planTaskId: item.planTaskId }, request);
    return answer(t("Đã hoàn thành ", "Completed ") + item.title, intent.type);
  }
  const periods = en ? ["Morning", "Afternoon", "Evening"] : ["Sáng", "Chiều", "Tối"];
  const edits: RoadEdit[] = [];
  let overload = "";
  if (intent.type === "plan_day") {
    const scheduled = board.items.filter((i) => i.date === date);
    const unscheduled = ranked.filter((task) => !scheduled.some((i) => i.task === task.id));
    let preferred: number | null = null;
    if (options.learning && !options.privateMode) {
      const report = await (await import("./gatebot")).gatebotClient(request);
      const { best } = await report<{ best: number | null }>({ op: "stats" });
      preferred = preferredPeriod(options.memories ?? [], best);
    }
    const allocations = allocateDay(
      unscheduled,
      board,
      minute,
      intent.light,
      scheduled.map((i) => ({
        slot: i.slot,
        minutes: ranked.find((r) => r.id === i.task)?.estimatedMinutes ?? 0,
      })),
      preferred,
    );
    if (!allocations.length)
      return answer(t("Không còn việc phù hợp để xếp thêm hôm nay.", "No more tasks fit today."));
    if (allocations.length < unscheduled.length)
      overload = t(
        "Một số việc chưa được xếp để tránh quá tải. ",
        "Some tasks were left out to avoid overload. ",
      );
    if (allocations[0]?.slot === preferred)
      overload += t(
        "Mình xếp việc ưu tiên vào buổi " +
          periods[preferred]?.toLowerCase() +
          " theo thói quen của bạn.\n",
        "Based on your preferences, I put your first priority in the " +
          periods[preferred]?.toLowerCase() +
          ".\n",
      );
    for (const a of allocations) edits.push({ date, slot: a.slot, title: a.task.title, task: a.task.id });
  }
  if (intent.type === "draft") {
    if (intent.title.length > 160)
      return answer(t("Nháp tối đa 160 ký tự.", "Limit drafts to 160 characters."));
    edits.push({ date, slot, title: intent.title });
  }
  if (intent.type === "move" || intent.type === "carry" || intent.type === "steps") {
    if (!task) return clarify();
    const prev = board.items.find((i) => i.date === date && i.task === task.id);
    const steps =
      intent.type === "steps"
        ? en
          ? [
              "Prepare the materials",
              "Work on the first part for 5 minutes",
              "Check the result and note what remains",
            ]
          : [
              "Chuẩn bị tài liệu cần dùng",
              "Làm phần đầu tiên trong 5 phút",
              "Kiểm tra kết quả và ghi lại phần còn thiếu",
            ]
        : undefined;
    const tomorrow = intent.type === "carry";
    edits.push({
      date: tomorrow ? shift(date, 1) : date,
      copyFrom: tomorrow ? date : undefined,
      slot: intent.type === "move" ? intent.slot : (prev?.slot ?? slot),
      title: task.title,
      task: task.id,
      steps,
    });
  }
  if (edits.length) {
    const preview = edits
      .map((i) => periods[i.slot] + " · " + i.title + (i.steps ? "\n" + i.steps.join("\n") : ""))
      .join("\n");
    const ask =
      (options.privateMode || intent.type !== "draft") &&
      review(
        [version, edits],
        overload +
          preview +
          "\n" +
          (intent.type === "carry"
            ? t(
                "Xếp vào Roadmap ngày mai và giữ lịch sử hôm nay?",
                "Schedule for tomorrow and keep today's history?",
              )
            : t("Lưu vào Roadmap?", "Save to Roadmap?")),
      );
    if (ask) return ask;
    if (!(await saveAiRoadmap(editedBoard(board, edits), version, request)))
      return answer(t("Lịch đã thay đổi, hãy xem lại.", "Schedule changed. Please review again."));
    return answer(t("Đã lưu Roadmap", "Roadmap saved") + "\n" + preview, intent.type);
  }
  const titles = ranked
    .slice(0, 3)
    .map((task, i) => `${i + 1}. ${task.title} · ${task.estimatedMinutes}m`)
    .join("\n");
  const summary = t(
    `Hôm nay hoàn thành ${done}/${planned.length} việc.`,
    `Today · ${done}/${planned.length} done.`,
  );
  if (intent.type === "morning")
    return answer(
      t("Chào buổi sáng! ", "Good morning! ") +
        summary +
        "\n" +
        titles +
        t("\nGõ “Lập kế hoạch hôm nay” để xem lịch đề xuất.", "\nSay “Plan my day” to preview a schedule."),
    );
  if (intent.type === "weekly" || intent.type === "evening" || intent.type === "habits") {
    const report = await (await import("./gatebot")).gatebotClient(request);
    const stats = await report<{
      minutes: number;
      previous: number;
      today: number;
      sessions: number;
      best: number | null;
      tasks: number;
      completed: number;
      breakdown: number[];
    }>({ op: "stats" });
    if (intent.type === "evening")
      return answer(
        summary +
          " · " +
          stats.today +
          "m\n" +
          todo.map((i) => i.title).join("\n") +
          (todo.length
            ? t(
                "\nGõ “Chuyển [tên việc] sang mai” để duyệt từng việc.",
                "\nSay “Carry [task] tomorrow” to review each task.",
              )
            : ""),
      );
    const habits = all
      .filter((a) => a.isDailyHabit)
      .map((a) => a.title)
      .slice(0, 10)
      .join(" · ");
    const insight = options.privateMode
      ? t(
          "Chế độ riêng tư không sử dụng thói quen đã học.",
          "Private chat does not use learned preferences.",
        )
      : options.learning && stats.best !== null
        ? t(
            `Bạn tập trung nhiều nhất vào buổi ${periods[stats.best]?.toLowerCase()}. Hãy thử dành khung giờ này cho việc khó.`,
            `Most focus time · ${periods[stats.best]}. Try scheduling a harder task then.`,
          )
        : t(
            "Cần bật học thói quen và có ít nhất 5 phiên hợp lệ để gợi ý giờ học.",
            "Enable learning and complete five valid sessions for timing suggestions.",
          );
    return answer(
      (intent.type === "habits" ? habits + "\n" : "") +
        t(
          `7 ngày qua · ${stats.minutes} phút so với ${stats.previous} phút của 7 ngày trước. ${stats.completed}/${stats.tasks} việc đã xong.`,
          `Last 7 days · ${stats.minutes}m vs ${stats.previous}m previously. ${stats.completed}/${stats.tasks} tasks done.`,
        ) +
        "\n" +
        insight,
    );
  }
  const nextText = next
    ? t("Tiếp theo · ", "Next · ") + next.title
    : t("Không còn việc đang mở.", "No open tasks.");
  if (intent.type === "next_move" || intent.type === "status_summary")
    return {
      ...answer(
        summary +
          "\n" +
          (active
            ? t("Phiên đang mở · ", "Open session · ") + (active.taskTitle ?? active.plannedMinutes + "m")
            : nextText),
      ),
      summaryCard: {
        completed: done,
        total: planned.length,
        mustRemaining: todo.filter((i) => i.kind === "must_do").length,
        unlocked: snapshot.unlocked,
        walletMinutes: snapshot.activeGrantMinutes,
        nextTaskTitle: next?.title,
      },
    };
  if (/(ghi nho|nho gi|remember|memories)/.test(normalizeVietnameseMatch(message)))
    return answer(
      (options.learning && options.memories?.join("\n")) ||
        t("Chưa có ghi nhớ. Mở Trí nhớ để thêm khi bạn muốn.", "No saved memories. Use Memory to add one."),
    );
  if (options.cloud) {
    const llm = await callOptionalLlm(message, summary, en, crypto.randomUUID());
    if (llm) return { ...answer(llm.reply), provider: llm.provider };
  }
  return answer(
    nextText +
      t(
        "\nThử “Lập kế hoạch hôm nay”, “Tập trung 25 phút” hoặc “Tổng kết tuần”.",
        "\nTry “Plan my day”, “Focus 25m” or “Weekly review”.",
      ),
  );
}
