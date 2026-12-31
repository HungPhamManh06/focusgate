"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { useLocale } from "@/components/i18n/language-provider";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import type { TaskKind } from "@/lib/data/types";

export function CopyPlanMarkdownButton({
  planDate,
  tasks,
}: {
  planDate: string;
  tasks: Array<{
    title: string;
    kind: TaskKind;
    requiredFocusMinutes: number;
    completedAt: string | null;
  }>;
}) {
  const isVi = useLocale() === "vi";
  const toast = useToast();
  const [copied, setCopied] = useState(false);

  if (tasks.length === 0) return null;

  async function handleCopy() {
    const groups: Array<{ kind: TaskKind; title: string }> = [
      { kind: "must_do", title: isVi ? "Bắt buộc (Must-do)" : "Must-do" },
      { kind: "should_do", title: isVi ? "Nên làm (Should-do)" : "Should-do" },
      { kind: "bonus", title: isVi ? "Thưởng (Bonus)" : "Bonus" },
    ];
    const lines: string[] = [
      `# FocusGate — ${isVi ? "Kế hoạch ngày" : "Daily Plan"} (${planDate})`,
      "",
    ];
    for (const group of groups) {
      const items = tasks.filter((t) => t.kind === group.kind);
      if (items.length === 0) continue;
      lines.push(`## ${group.title}`);
      for (const item of items) {
        const mark = item.completedAt ? "x" : " ";
        const mins = item.requiredFocusMinutes > 0 ? ` (${item.requiredFocusMinutes}p)` : "";
        lines.push(`- [${mark}] ${item.title}${mins}`);
      }
      lines.push("");
    }
    try {
      await navigator.clipboard.writeText(lines.join("\n").trim());
      setCopied(true);
      toast.push(
        "success",
        isVi ? "Đã sao chép kế hoạch hôm nay dạng Markdown!" : "Copied today's plan as Markdown!",
      );
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.push("error", isVi ? "Không thể sao chép vào clipboard." : "Could not copy to clipboard.");
    }
  }

  return (
    <Button type="button" variant="outline" size="sm" onClick={handleCopy}>
      {copied ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
      {copied
        ? isVi
          ? "Đã sao chép"
          : "Copied"
        : isVi
          ? "Sao chép Markdown"
          : "Copy Markdown"}
    </Button>
  );
}
