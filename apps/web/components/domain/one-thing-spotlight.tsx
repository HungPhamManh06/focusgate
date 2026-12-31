"use client";

import { useFocusSessionSnapshot } from "@/lib/client/focus-session-sync";
import type { FocusSession } from "@/lib/data/types";
import Link from "next/link";
import { ArrowRight, Crosshair, Sparkles, Timer, X, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useLocale } from "@/components/i18n/language-provider";
import { buttonVariants } from "@/components/ui/button";

export function OneThingSpotlight({
  activeSession,
  taskId,
  taskTitle,
  estimatedMinutes,
  kindLabel,
}: {
  activeSession: FocusSession | null;
  taskId: string | null;
  taskTitle: string | null;
  estimatedMinutes?: number;
  kindLabel?: string;
}) {
  const snapshot = useFocusSessionSnapshot();
  const session = snapshot === undefined ? activeSession : snapshot;
  const isVi = useLocale() === "vi";
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  if (!session && !taskTitle) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-xl bg-accent-soft/85 px-3 text-[12px] font-medium leading-none text-accent transition-colors hover:bg-accent hover:text-accent-ink active:scale-[0.98]"
      >
        <Crosshair className="size-3.5" />
        {isVi ? "Chế độ 1 Việc" : "One Thing Mode"}
      </button>

      {open && typeof document !== "undefined"
        ? createPortal(
            <div
              className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-canvas/95 p-6 backdrop-blur-2xl"
              role="dialog"
              aria-modal="true"
              aria-label={isVi ? "Chế độ 1 việc duy nhất" : "One Thing Spotlight"}
              style={{
                backgroundImage:
                  "radial-gradient(circle at 50% 42%, color-mix(in srgb, var(--accent) 16%, transparent) 0%, transparent 58%)",
              }}
            >
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="absolute right-6 top-6 inline-flex items-center gap-1.5 rounded-full border border-line bg-surface/90 px-3.5 py-1.5 text-[12px] font-medium text-muted backdrop-blur-md transition-colors hover:text-ink"
              >
                <X className="size-3.5" />
                {isVi ? "Thoát chế độ 1 việc" : "Exit Spotlight"}
                <kbd className="ml-1 rounded border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] text-muted">
                  ESC
                </kbd>
              </button>

              <div className="fg-animate-in flex max-w-xl flex-col items-center text-center">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent-soft px-3.5 py-1 text-[11.5px] font-semibold uppercase tracking-[0.14em] text-accent">
                  <Crosshair className="size-3.5" />
                  {kindLabel || (isVi ? "Ưu tiên số 1 ngay lúc này" : "Your #1 Priority Right Now")}
                </span>

                <h2 className="mt-6 font-display text-[36px] leading-tight text-ink sm:text-[46px]">
                  {taskTitle}
                </h2>

                {!session && estimatedMinutes ? (
                  <p className="mt-3 text-[14px] text-muted">
                    {isVi
                      ? `Ước tính ${estimatedMinutes} phút · Tạm quên mọi việc khác cho đến khi xong việc này.`
                      : `Estimated ${estimatedMinutes}m · Ignore everything else until this one thing is done.`}
                  </p>
                ) : null}

                <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                  <Link
                    href={!session && taskId ? `/focus?taskId=${taskId}` : "/focus"}
                    onClick={() => setOpen(false)}
                    className={buttonVariants({ variant: "accent", size: "lg" })}
                  >
                    <Timer className="size-4" />
                    {session ? (isVi ? "Về phiên tập trung" : "Return to focus") : (isVi ? "Bắt đầu tập trung ngay" : "Start Focusing Now")}
                    <ArrowRight className="size-4" />
                  </Link>
                  {!session && <Link
                    href={taskId ? `/focus?taskId=${taskId}&minutes=5` : "/focus?minutes=5"}
                    onClick={() => setOpen(false)}
                    className={buttonVariants({ variant: "outline", size: "lg" })}
                  >
                    <Zap className="size-4 text-accent" />
                    {isVi ? "Khởi động 5 phút" : "5-Min Starter"}
                  </Link>}
                </div>

                <Link
                  href="/relax"
                  onClick={() => setOpen(false)}
                  className="mt-5 inline-flex items-center gap-1.5 text-[12px] text-muted transition-colors hover:text-accent"
                >
                  <Sparkles className="size-3.5" />
                  {isVi ? "Đang hơi căng thẳng? Ghé Trạm xả hơi 2 phút" : "Feeling tense? Take 2m in Chill Lounge"}
                </Link>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
