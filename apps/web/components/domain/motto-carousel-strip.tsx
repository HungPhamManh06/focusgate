"use client";

import { Check, ChevronLeft, ChevronRight, Copy, Pin, Quote, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocale } from "@/components/i18n/language-provider";

const MOTTO_KEY = "focusgate:personal-motto";

const QUOTES_EN = [
  "Discipline is choosing between what you want now and what you want most.",
  "One finished deep block beats ten half-started intentions.",
  "Guard your attention like your most scarce resource.",
  "Earn your leisure first; enjoy it with a quiet mind.",
  "Small daily consistency quietly outruns occasional bursts of intensity.",
  "Start before you feel ready; momentum follows action.",
  "Clarity comes from doing one meaningful thing completely.",
  "Protect your focus hours and your goals will protect your future.",
];

const QUOTES_VI = [
  "Kỷ luật là chọn điều bạn thực sự muốn thay vì điều bạn nhất thời thèm.",
  "Một phiên tập trung trọn vẹn giá trị hơn mười dự định dang dở.",
  "Bảo vệ sự chú ý như tài sản quý giá nhất của ngày hôm nay.",
  "Hoàn thành việc quan trọng trước, tận hưởng tự do với tâm trí nhẹ nhàng.",
  "Đều đặn mỗi ngày một chút sẽ âm thầm vượt xa những cơn hứng thú nhất thời.",
  "Bắt đầu trước khi thấy hoàn hảo — đà tiến sẽ xuất hiện ngay sau hành động.",
  "Sự bình tâm đến từ việc làm trọn vẹn một điều thật sự có ý nghĩa.",
  "Giữ chặt giờ tập trung hôm nay, mục tiêu sẽ nâng đỡ tương lai của bạn.",
];

export function MottoCarouselStrip() {
  const isVi = useLocale() === "vi";
  const list = isVi ? QUOTES_VI : QUOTES_EN;
  const [idx, setIdx] = useState(0);
  const [customMotto, setCustomMotto] = useState("");
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);

  const activeQuote = customMotto || list[idx % list.length] || "";

  async function copyQuote() {
    if (!activeQuote) return;
    try {
      await navigator.clipboard.writeText(activeQuote);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  }

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(MOTTO_KEY);
      if (saved) setCustomMotto(saved);
    } catch {
      // ignore
    }
  }, []);

  function saveMotto(val: string) {
    const clean = val.trim();
    setCustomMotto(clean);
    setEditing(false);
    try {
      if (clean) window.localStorage.setItem(MOTTO_KEY, clean);
      else window.localStorage.removeItem(MOTTO_KEY);
    } catch {
      // ignore
    }
  }

  return (
    <div
      data-hide-compact="true"
      className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface/90 px-4 py-2.5 text-[12px] backdrop-blur-md"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <Quote className="size-3.5 shrink-0 text-accent" />
        {editing ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveMotto(customMotto);
            }}
            className="flex flex-1 items-center gap-2"
          >
            <input
              type="text"
              maxLength={120}
              value={customMotto}
              onChange={(e) => setCustomMotto(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  setEditing(false);
                }
              }}
              placeholder={isVi ? "Nhập câu châm ngôn cá nhân…" : "Pin your personal motto…"}
              className="w-full rounded-lg border border-line bg-surface-2 px-2.5 py-1 text-[12px] text-ink outline-none focus:border-accent"
              autoFocus
            />
            <button
              type="submit"
              className="rounded-lg bg-accent px-2.5 py-1 text-[11px] font-semibold text-accent-ink"
            >
              {isVi ? "Ghim" : "Pin"}
            </button>
          </form>
        ) : (
          <p className="truncate italic text-ink-soft">
            “{customMotto || list[idx % list.length]}”
          </p>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {!customMotto && !editing ? (
          <>
            <button
              type="button"
              aria-label="Previous quote"
              onClick={() => setIdx((i) => (i - 1 + list.length) % list.length)}
              className="rounded-md p-1 text-muted transition-transform hover:bg-surface-2 hover:text-ink active:scale-95"
            >
              <ChevronLeft className="size-3.5" />
            </button>
            <span className="px-0.5 text-[10px] font-medium text-muted tabular-nums">
              {(idx % list.length) + 1}/{list.length}
            </span>
            <button
              type="button"
              aria-label="Next quote"
              onClick={() => setIdx((i) => (i + 1) % list.length)}
              className="rounded-md p-1 text-muted transition-transform hover:bg-surface-2 hover:text-ink active:scale-95"
            >
              <ChevronRight className="size-3.5" />
            </button>
          </>
        ) : null}
        {customMotto && !editing ? (
          <button
            type="button"
            onClick={() => saveMotto("")}
            aria-label={isVi ? "Gỡ châm ngôn cá nhân" : "Unpin personal motto"}
            title={isVi ? "Gỡ ghim, quay lại câu trích dẫn" : "Unpin personal motto"}
            className="rounded-md p-1 text-muted transition-colors hover:bg-surface-2 hover:text-danger"
          >
            <X className="size-3.5" />
          </button>
        ) : null}
        {!editing ? (
          <button
            type="button"
            onClick={() => void copyQuote()}
            aria-label={isVi ? "Sao chép châm ngôn" : "Copy motto"}
            title={copied ? (isVi ? "Đã sao chép!" : "Copied!") : isVi ? "Sao chép châm ngôn" : "Copy motto"}
            className="rounded-md p-1 text-muted transition-colors hover:bg-surface-2 hover:text-ink"
          >
            {copied ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => setEditing((v) => !v)}
          title={isVi ? "Ghim châm ngôn cá nhân" : "Pin personal motto"}
          className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[10.5px] font-medium text-muted hover:text-ink"
        >
          <Pin className="size-3 text-accent" />
          {customMotto ? (isVi ? "Sửa" : "Edit") : isVi ? "Ghim câu riêng" : "Pin motto"}
        </button>
      </div>
    </div>
  );
}
