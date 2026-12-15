"use client";

import { BookOpen, Code2, Leaf, Loader2, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { quickAddTodayTaskAction } from "@/lib/actions/v5";
import { useLocale } from "@/components/i18n/language-provider";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

type DayPreset = {
  id: string;
  icon: typeof Code2;
  labelVi: string;
  labelEn: string;
  descVi: string;
  descEn: string;
  tasksVi: string[];
  tasksEn: string[];
};

const PRESETS: DayPreset[] = [
  {
    id: "deep-code",
    icon: Code2,
    labelVi: "Ngày Code Sâu",
    labelEn: "Deep Code Day",
    descVi: "2 phiên code cốt lõi + review & dọn bug",
    descEn: "2 core coding blocks + review & cleanup",
    tasksVi: [
      "Hoàn thành tính năng trọng tâm (50p Deep Work)",
      "Fix bug & kiểm thử phần đã viết (25p)",
      "Ghi chú tiến độ & đẩy code cuối ngày",
    ],
    tasksEn: [
      "Ship core feature block (50m Deep Work)",
      "Debug & verify tests (25m)",
      "Log daily progress & push clean commit",
    ],
  },
  {
    id: "study-sprint",
    icon: BookOpen,
    labelVi: "Ngày Học Sâu",
    labelEn: "Study Sprint",
    descVi: "Học lý thuyết + bài tập thực hành + ôn lại",
    descEn: "Core study + active practice + recall",
    tasksVi: [
      "Học chủ đề chính & tóm tắt ý cốt lõi (45p)",
      "Làm bài tập thực hành áp dụng (25p)",
      "Ôn lại kiến thức & ghi thẻ nhớ (15p)",
    ],
    tasksEn: [
      "Study main topic & summarize key ideas (45m)",
      "Active practice exercises (25m)",
      "Quick recall review (15m)",
    ],
  },
  {
    id: "light-reset",
    icon: Leaf,
    labelVi: "Ngày Nhẹ Nhàng",
    labelEn: "Light Reset Day",
    descVi: "Giữ chuỗi kỷ luật nhẹ nhàng & phục hồi",
    descEn: "Keep streak alive while recharging",
    tasksVi: [
      "Xử lý 1 việc quan trọng nhất trong 25p",
      "Dọn dẹp danh sách việc & sắp xếp tuần mới",
    ],
    tasksEn: [
      "Clear 1 key task in 25m",
      "Tidy backlog & preview upcoming week",
    ],
  },
];

export function PersonalDayPresetsCard() {
  const isVi = useLocale() === "vi";
  const toast = useToast();
  const router = useRouter();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function applyPreset(preset: DayPreset) {
    if (pending) return;
    setActiveId(preset.id);
    const titles = isVi ? preset.tasksVi : preset.tasksEn;
    startTransition(async () => {
      let added = 0;
      for (const title of titles) {
        const res = await quickAddTodayTaskAction(title);
        if (!res.error) added += 1;
      }
      setActiveId(null);
      if (added > 0) {
        toast.push(
          "success",
          isVi
            ? `Đã nạp mẫu "${preset.labelVi}" (+${added} việc vào hôm nay).`
            : `Applied "${preset.labelEn}" (+${added} tasks added to today).`,
        );
        router.refresh();
      } else {
        toast.push(
          "error",
          isVi ? "Không thể nạp mẫu ngày. Hãy thử lại." : "Could not apply preset. Please try again.",
        );
      }
    });
  }

  return (
    <section className="mt-4 rounded-2xl border border-line bg-surface/85 p-4 backdrop-blur-md">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="size-4 text-accent" aria-hidden />
          <p className="text-[12.5px] font-semibold text-ink">
            {isVi ? "Mẫu Ngày Cá Nhân (1 chạm nạp việc)" : "Personal Day Presets (1-click)"}
          </p>
        </div>
        <span className="text-[11px] text-muted">
          {isVi ? "Tự động thêm vào kế hoạch hôm nay" : "Auto-adds tasks to today's plan"}
        </span>
      </div>

      <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
        {PRESETS.map((preset) => {
          const Icon = preset.icon;
          const busy = pending && activeId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              disabled={pending}
              onClick={() => applyPreset(preset)}
              className={cn(
                "flex flex-col items-start rounded-xl border border-line bg-surface-2/50 p-3 text-left transition-all hover:border-accent/45 hover:bg-surface-2 active:scale-[0.98] disabled:opacity-60",
              )}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-ink">
                  {busy ? (
                    <Loader2 className="size-3.5 animate-spin text-accent" />
                  ) : (
                    <Icon className="size-3.5 text-accent" />
                  )}
                  {isVi ? preset.labelVi : preset.labelEn}
                </span>
                <span className="rounded-full border border-line bg-surface px-1.5 py-px font-mono text-[10px] text-muted tabular-nums">
                  +{(isVi ? preset.tasksVi : preset.tasksEn).length}
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-snug text-muted">
                {isVi ? preset.descVi : preset.descEn}
              </p>
            </button>
          );
        })}
      </div>
    </section>
  );
}
