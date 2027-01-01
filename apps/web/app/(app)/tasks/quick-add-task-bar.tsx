"use client";

import { CalendarDays, Clock, CornerDownLeft, Loader2, Plus, Sparkles } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { createTaskAction } from "@/lib/actions/tasks";
import { EMPTY_ACTION_STATE } from "@/lib/actions/types";
import { parseNaturalDateFromTitle } from "@/lib/domain/upcoming-schedule";
import { useLocale } from "@/components/i18n/language-provider";
import { useToast } from "@/components/ui/toast";

function parseQuickTask(raw: string): {
  title: string;
  kind: "must_do" | "should_do" | "bonus";
  category: "work" | "study" | "health" | "personal" | "other";
  estimatedMinutes: number;
  requiredFocusMinutes: number;
  dueDate: string | null;
} {
  let text = raw.trim();
  let kind: "must_do" | "should_do" | "bonus" = "should_do";
  let category: "work" | "study" | "health" | "personal" | "other" = "work";

  if (/(^|\s)(!must|!)/i.test(text)) {
    kind = "must_do";
    text = text.replace(/(^|\s)(!must|!)(?=\s|$)/gi, " ").trim();
  } else if (/(^|\s)(\*bonus|\*)/i.test(text)) {
    kind = "bonus";
    text = text.replace(/(^|\s)(\*bonus|\*)(?=\s|$)/gi, " ").trim();
  }

  const catMatch = text.match(/(?:^|\s)#(học|hoc|study|sức\s?khỏe|health|cá\s?nhân|personal|công\s?việc|work|khác|other)(?=\s|$)/i);
  if (catMatch?.[1]) {
    const tag = catMatch[1].toLowerCase();
    if (tag.includes("học") || tag.includes("hoc") || tag === "study") category = "study";
    else if (tag.includes("sức") || tag === "health") category = "health";
    else if (tag.includes("cá") || tag === "personal") category = "personal";
    else if (tag.includes("khác") || tag === "other") category = "other";
    text = text.replace(catMatch[0], " ").trim();
  }

  let estimatedMinutes = 25;
  const durMatch = text.match(/(?:^|\s)(\d{1,3})\s?(m|min|p|phút)(?=\s|$)/i);
  if (durMatch) {
    const val = Number.parseInt(durMatch[1] ?? "25", 10);
    if (Number.isFinite(val) && val >= 5 && val <= 480) {
      estimatedMinutes = val;
      text = text.replace(durMatch[0], " ").trim();
    }
  }

  const todayLocal = new Date().toISOString().slice(0, 10);
  const natural = parseNaturalDateFromTitle(text, todayLocal);

  return {
    title: natural.cleanTitle.replace(/\s+/g, " ").trim(),
    kind,
    category,
    estimatedMinutes,
    requiredFocusMinutes: 0,
    dueDate: natural.dueDate,
  };
}

export function QuickAddTaskBar() {
  const isVi = useLocale() === "vi";
  const toast = useToast();
  const [input, setInput] = useState("");
  const [focused, setFocused] = useState(false);
  const [pending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const parsed = input.trim().length > 0 ? parseQuickTask(input) : null;

  function applyChip(group: "kind" | "duration" | "category" | "date", token: string) {
    setInput((prev) => {
      let next = prev;
      if (group === "kind") {
        next = next.replace(/(^|\s)(!must|!|\*bonus|\*)(?=\s|$)/gi, " ");
      } else if (group === "duration") {
        next = next.replace(/(?:^|\s)\d{1,3}\s?(m|min|p|phút)(?=\s|$)/gi, " ");
      } else if (group === "category") {
        next = next.replace(
          /(?:^|\s)#(học|hoc|study|sức\s?khỏe|health|cá\s?nhân|personal|công\s?việc|work|khác|other)(?=\s|$)/gi,
          " ",
        );
      } else if (group === "date") {
        next = next.replace(/(?:^|\s)(ngày\s?mai|tomorrow|hôm\s?nay|today)(?=\s|$)/gi, " ");
      }
      const cleaned = next.replace(/\s+/g, " ").trim();
      return cleaned ? `${cleaned} ${token}` : `${token} `;
    });
    inputRef.current?.focus();
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!parsed || !parsed.title || pending) return;
    startTransition(async () => {
      const fd = new FormData();
      fd.set("title", parsed.title);
      fd.set("description", "");
      fd.set("category", parsed.category);
      fd.set("kind", parsed.kind);
      fd.set("priority", parsed.kind === "must_do" ? "high" : "medium");
      fd.set("estimatedMinutes", String(parsed.estimatedMinutes));
      fd.set("requiredFocusMinutes", String(parsed.requiredFocusMinutes));
      fd.set("dueDate", parsed.dueDate ?? "");
      const res = await createTaskAction(EMPTY_ACTION_STATE, fd);
      if (res.error) {
        toast.push("error", res.error);
      } else {
        setInput("");
        toast.push(
          "success",
          parsed.dueDate
            ? isVi
              ? `Đã lên lịch "${parsed.title}" cho ${parsed.dueDate.slice(8, 10)}/${parsed.dueDate.slice(5, 7)}.`
              : `Scheduled "${parsed.title}" for ${parsed.dueDate}.`
            : isVi
              ? `Đã thêm "${parsed.title}" (${parsed.estimatedMinutes}p).`
              : `Added "${parsed.title}" (${parsed.estimatedMinutes}m).`,
        );
      }
    });
  }

  return (
    <form
      onSubmit={submit}
      className="mt-5 rounded-2xl border border-line bg-surface p-2.5 shadow-sm transition-colors focus-within:border-accent/50"
    >
      <div className="flex items-center gap-2.5 px-1.5">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
          {pending ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Plus className="size-3.5" aria-hidden="true" />
          )}
        </span>
        <input
          id="quick-add-task"
          ref={inputRef}
          type="text"
          aria-label={isVi ? "Thêm nhanh nhiệm vụ" : "Quick-add a task"}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => window.setTimeout(() => setFocused(false), 160)}
          disabled={pending}
          placeholder={
            isVi
              ? 'Thêm nhanh nhiệm vụ… (VD: "Đọc sách 30m !must" rồi nhấn Enter)'
              : 'Quick-add task… (e.g. "Read book 30m !must" and press Enter)'
          }
          className="h-11 min-w-0 flex-1 bg-transparent text-[13.5px] text-ink placeholder:text-muted/75 focus:outline-none"
        />
        <button
          type="submit"
          disabled={pending || !parsed?.title}
          className="inline-flex h-11 shrink-0 items-center gap-1 rounded-xl bg-ink px-3.5 text-[12px] font-semibold text-canvas transition-opacity hover:opacity-90 disabled:opacity-35"
        >
          <span>{isVi ? "Thêm" : "Add"}</span>
          <CornerDownLeft className="size-3" aria-hidden="true" />
        </button>
      </div>

      {focused || input.trim().length > 0 ? (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-line/60 px-2 pt-2">
          {(
            [
              { group: "kind" as const, token: "!must", label: isVi ? "! Bắt buộc" : "! Must", active: parsed?.kind === "must_do" },
              { group: "kind" as const, token: "*bonus", label: isVi ? "* Thưởng" : "* Bonus", active: parsed?.kind === "bonus" },
              { group: "duration" as const, token: isVi ? "25p" : "25m", label: isVi ? "25p" : "25m", active: parsed?.estimatedMinutes === 25 && /(?:^|\s)25\s?(m|min|p|phút)(?=\s|$)/i.test(input) },
              { group: "duration" as const, token: isVi ? "45p" : "45m", label: isVi ? "45p" : "45m", active: parsed?.estimatedMinutes === 45 },
              { group: "duration" as const, token: isVi ? "60p" : "60m", label: isVi ? "60p" : "60m", active: parsed?.estimatedMinutes === 60 },
              { group: "category" as const, token: isVi ? "#học" : "#study", label: isVi ? "#Học" : "#Study", active: parsed?.category === "study" },
              { group: "category" as const, token: isVi ? "#work" : "#work", label: isVi ? "#Công việc" : "#Work", active: parsed?.category === "work" && /#(work|công\s?việc)/i.test(input) },
              { group: "category" as const, token: isVi ? "#health" : "#health", label: isVi ? "#Sức khỏe" : "#Health", active: parsed?.category === "health" },
              { group: "date" as const, token: isVi ? "ngày mai" : "tomorrow", label: isVi ? "Ngày mai" : "Tomorrow", active: Boolean(parsed?.dueDate) },
            ]
          ).map((chip) => (
            <button
              key={`${chip.group}-${chip.token}`}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyChip(chip.group, chip.token)}
              className={`inline-flex min-h-8 items-center gap-1 rounded-full border px-3 py-1.5 text-[11.5px] transition-colors ${
                chip.active
                  ? "border-accent bg-accent font-semibold text-accent-ink"
                  : "border-line/80 bg-surface-2/70 font-medium text-ink-soft hover:border-accent/40 hover:text-ink"
              }`}
            >
              {chip.group === "date" ? <CalendarDays className="size-3" aria-hidden="true" /> : null}
              {chip.label}
            </button>
          ))}
        </div>
      ) : null}

      {parsed && parsed.title ? (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-line/60 px-2 pt-2 text-[11px] text-muted">
          <Sparkles className="size-3 text-accent" />
          <span
            className={`rounded-full px-2 py-0.5 font-semibold ${
              parsed.kind === "must_do"
                ? "bg-accent/15 text-accent"
                : parsed.kind === "bonus"
                  ? "bg-emerald-500/15 text-emerald-500"
                  : "bg-amber-500/15 text-amber-500"
            }`}
          >
            {parsed.kind === "must_do"
              ? isVi
                ? "Bắt buộc"
                : "Must-do"
              : parsed.kind === "bonus"
                ? isVi
                  ? "Thưởng"
                  : "Bonus"
                : isVi
                  ? "Nên làm"
                  : "Should-do"}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 font-medium tabular-nums text-ink">
            <Clock className="size-3" aria-hidden="true" />
            {parsed.estimatedMinutes}{isVi ? "p" : "m"}
          </span>
          <span className="rounded-full border border-line bg-surface px-2 py-0.5 font-medium text-ink-soft">
            #{parsed.category}
          </span>
          {parsed.dueDate ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-accent/30 bg-accent-soft px-2 py-0.5 font-medium tabular-nums text-accent">
              <CalendarDays className="size-3" aria-hidden="true" />
              {parsed.dueDate.slice(8, 10)}/{parsed.dueDate.slice(5, 7)}
            </span>
          ) : null}
        </div>
      ) : null}
    </form>
  );
}
