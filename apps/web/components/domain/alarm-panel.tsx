"use client";
import { createPortal } from "react-dom";
import { useEffect, useRef, useState } from "react";
import { BellOff, Coffee, Play, Timer, X } from "lucide-react";
import { AiRobotAvatar } from "@/components/ui/ai-robot-avatar";
import styles from "./alarm-panel.module.css";
export type Choice = "break" | "extend" | "new";
export function AlarmPanel({
  vi,
  title,nextTitle,
  minutes,
  quiet,
  onSilence,
  onChoose,
  nextStage,
  onAdvance,
  pending,
  error,
  blocked = false,
}: {
  vi: boolean;
  title: string;nextTitle?:string;
  minutes: number;
  quiet: boolean;
  onSilence: () => void;
  onChoose: (action: Choice, n?: number) => void;
  nextStage?: number | null;
  onAdvance?: () => void;
  pending: boolean;
  error: string;
  blocked?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [small, collapse] = useState(false);
  const [amount, set] = useState("20");
  const t = (a: string, b: string) => (vi ? a : b);
  const max = 600 - minutes;
  useEffect(() => {
    const el = ref.current;
    if (!el || small) return;
    el.showModal();
    return () => el.close();
  }, [small]);
  useEffect(() => {
    const silence = () => {
      if (!quiet) onSilence();
      else collapse(false);
    };
    document.documentElement.dataset.focusAlarm = quiet ? "quiet" : "ring";
    window.addEventListener("fg-alarm-dismiss", silence);
    return () => {
      delete document.documentElement.dataset.focusAlarm;
      window.removeEventListener("fg-alarm-dismiss", silence);
    };
  }, [quiet, onSilence]);
  if (small)
    return createPortal(
      <button className={styles.badge} onClick={() => collapse(false)}>
        <Timer size={18} />
        GateBot · {t("Chọn bước tiếp", "Next step")}
      </button>,
      document.querySelector("dialog:modal") ?? document.body,
    );
  return (
    <dialog
      ref={ref}
      className={styles.panel}
      aria-labelledby="alarm-title"
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault();
        if (quiet && !pending) collapse(true);
      }}
    >
      {quiet && (
        <button
          className={styles.close}
          disabled={pending}
          aria-label={t("Thu gọn", "Minimize")}
          onClick={() => collapse(true)}
        >
          <X size={19} />
        </button>
      )}
      <div className={styles.orb}>
        <AiRobotAvatar size={102} mood={quiet ? "success" : "alarm"} />
      </div>
      <p className={styles.kicker}>
        GateBot · {minutes} {t("phút", "min")}
      </p>
      <h2 id="alarm-title">
        {quiet
          ? t("Bạn muốn làm gì tiếp?", "What’s next?")
          : t("Hết giờ tập trung!", "Focus time is up!")}
      </h2>
      <p className={styles.task}>{title}</p>
      {quiet && nextTitle && <p className={styles.task}>{t("Tiếp theo trên Roadmap","Next on Roadmap")} · {nextTitle}</p>}
      {!quiet ? (
        <>
          <button className={styles.primary} onClick={onSilence}>
            <BellOff size={19} />
            {t("Tắt chuông", "Silence alarm")}
          </button>
          {blocked && (
            <p role="status">
              {t(
                "Máy này chưa phát được âm thanh.",
                "Audio unavailable on this device.",
              )}
            </p>
          )}
        </>
      ) : (
        <fieldset disabled={pending}>
          {nextStage && onAdvance && (
            <button className={styles.primary} onClick={onAdvance}>
              <Play size={17} />
              {t("Lưu và tiếp đà", "Save and continue")} · {nextStage} {t("phút", "min")}
            </button>
          )}
          <button className={nextStage ? undefined : styles.primary} onClick={() => onChoose("break")}>
            <Coffee size={19} />
            {t("Lưu phiên và nghỉ 5 phút", "Save and take a 5 min break")}
          </button>
          {max > 0 && (
            <>
              <p>{t("Gia hạn phiên này", "Extend this session")}</p>
              <div className={styles.row}>
                {[5, 10, 15].map((n) => (
                  <button
                    key={n}
                    disabled={n > max}
                    onClick={() => onChoose("extend", n)}
                  >
                    +{n} {t("phút", "min")}
                  </button>
                ))}
              </div>
              <form
                className={styles.row}
                onSubmit={(e) => {
                  e.preventDefault();
                  if (
                    Number.isInteger(+amount) &&
                    +amount > 0 &&
                    +amount <= max
                  )
                    onChoose("extend", +amount);
                }}
              >
                <input
                  type="number"
                  inputMode="numeric"
                  required
                  min={1}
                  max={max}
                  value={amount}
                  onChange={(e) => set(e.target.value)}
                  aria-label={t("Số phút thêm", "Extra minutes")}
                />
                <button>{t("Thêm phút", "Add minutes")}</button>
              </form>
            </>
          )}
          <button onClick={() => onChoose("new")}>
            <Play size={16} />
            {t("Bắt đầu phiên mới", "Start a new session")}
          </button>
        </fieldset>
      )}
      {error && <p role="alert">{error}</p>}
    </dialog>
  );
}
