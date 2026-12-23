"use client";

import {
  CalendarDays,
  Clock,
  Inbox,
  Loader2,
  Lock,
  Mail,
  MailOpen,
  Plus,
  Send,
  Timer,
  Trash2,
} from "lucide-react";
import { useMemo, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/components/ui/toast";
import { createTimeCapsuleAction, deleteTimeCapsuleAction, openTimeCapsuleAction } from "@/lib/actions/discover";
import { formatDate } from "@/lib/data/format";
import {
  CAPSULE_DATE_PRESETS,
  CAPSULE_FOCUS_PRESETS,
  TIME_CAPSULE_BODY_MAX,
  TIME_CAPSULE_BODY_MIN,
  TIME_CAPSULE_MAX_DAYS,
  TIME_CAPSULE_TARGET_MAX,
  TIME_CAPSULE_TARGET_MIN,
  addDaysToIsoDate,
  computeTimeCapsuleProgress,
  deriveTimeCapsuleState,
  isDateKey,
  timeCapsuleValidationMessage,
  validateTimeCapsuleDraft,
  type TimeCapsuleState,
  type TimeCapsuleSummary,
  type TimeCapsuleUnlockKind,
} from "@/lib/domain/time-capsule";
import { cn } from "@/lib/utils";

interface TimeCapsulesClientProps {
  initialCapsules: TimeCapsuleSummary[];
  todayIso: string;
  timezone: string;
  locale: "en" | "vi";
}

function formatUnlockDate(dateKey: string | null, locale: "en" | "vi"): string {
  if (!dateKey) return "—";
  return formatDate(
    `${dateKey}T12:00:00Z`,
    { day: "numeric", month: "long", year: "numeric" },
    "UTC",
    locale,
  );
}

function formatCreatedAt(value: string, timezone: string, locale: "en" | "vi"): string {
  return formatDate(value, { day: "numeric", month: "short", year: "numeric" }, timezone, locale);
}

function daysBetween(fromKey: string, toKey: string): number {
  const from = Date.parse(`${fromKey}T12:00:00Z`);
  const to = Date.parse(`${toKey}T12:00:00Z`);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return 0;
  return Math.max(0, Math.ceil((to - from) / 86_400_000));
}

function formatPresetLabel(days: number, locale: "en" | "vi"): string {
  if (locale === "vi") {
    if (days === 365) return "1 năm";
    if (days === 180) return "6 tháng";
    if (days === 90) return "3 tháng";
    return `${days} ngày`;
  }
  if (days === 365) return "1 year";
  if (days === 180) return "6 months";
  if (days === 90) return "3 months";
  return `${days} days`;
}

function formatFocusPreset(minutes: number, locale: "en" | "vi"): string {
  const hours = minutes / 60;
  if (locale === "vi") {
    if (Number.isInteger(hours)) return `${hours} giờ`;
    return `${minutes} phút`;
  }
  if (Number.isInteger(hours)) return `${hours}h`;
  return `${minutes}m`;
}

export function TimeCapsulesClient({
  initialCapsules,
  todayIso,
  timezone,
  locale,
}: TimeCapsulesClientProps) {
  const isVi = locale === "vi";
  const toast = useToast();
  const [capsules, setCapsules] = useState<TimeCapsuleSummary[]>(initialCapsules);
  const [openedBodies, setOpenedBodies] = useState<Record<string, string>>({});

  const [body, setBody] = useState("");
  const [unlockKind, setUnlockKind] = useState<TimeCapsuleUnlockKind>("date");
  const [unlockDate, setUnlockDate] = useState(() => addDaysToIsoDate(todayIso, 30));
  const [targetFocus, setTargetFocus] = useState("120");
  const [formError, setFormError] = useState<string | null>(null);
  const [composePending, startCompose] = useTransition();
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [pendingOpen, startOpen] = useTransition();
  const [deleteTarget, setDeleteTarget] = useState<TimeCapsuleSummary | null>(null);
  const [deletePending, startDelete] = useTransition();

  const trimmedLength = body.trim().length;
  const minDate = addDaysToIsoDate(todayIso, 1);
  const maxDate = addDaysToIsoDate(todayIso, TIME_CAPSULE_MAX_DAYS);

  const counts = useMemo(() => {
    let ready = 0;
    let sealed = 0;
    let opened = 0;
    for (const capsule of capsules) {
      const state = deriveTimeCapsuleState(capsule);
      if (capsule.state === "opened" || capsule.openedAt) opened += 1;
      else if (state === "ready") ready += 1;
      else sealed += 1;
    }
    return { ready, sealed, opened };
  }, [capsules]);

  function effectiveState(capsule: TimeCapsuleSummary): TimeCapsuleState {
    if (capsule.state === "opened" || capsule.openedAt) return "opened";
    if (capsule.unlockKind === "date" && capsule.unlockDate) {
      return todayIso >= capsule.unlockDate ? "ready" : "sealed";
    }
    if (capsule.unlockKind === "focus_minutes") {
      return capsule.state === "ready" ? "ready" : "sealed";
    }
    return "sealed";
  }

  function handleKindChange(next: TimeCapsuleUnlockKind) {
    setUnlockKind(next);
    setFormError(null);
    if (next === "date" && !isDateKey(unlockDate)) {
      setUnlockDate(addDaysToIsoDate(todayIso, 30));
    }
  }

  function handleCreate() {
    if (composePending) return;
    setFormError(null);
    const draft = {
      body,
      unlockKind,
      unlockDate: unlockKind === "date" ? unlockDate : null,
      targetFocusMinutes:
        unlockKind === "focus_minutes" ? Number(targetFocus || Number.NaN) : null,
    };
    const validated = validateTimeCapsuleDraft(draft, todayIso);
    if (!validated.ok) {
      setFormError(timeCapsuleValidationMessage(validated.code, locale));
      return;
    }

    startCompose(async () => {
      const result = await createTimeCapsuleAction(
        {
          body: draft.body,
          unlockKind: draft.unlockKind,
          unlockDate: draft.unlockDate,
          targetFocusMinutes:
            unlockKind === "focus_minutes" && Number.isFinite(draft.targetFocusMinutes)
              ? Math.trunc(draft.targetFocusMinutes as number)
              : null,
        },
        locale,
      );
      if (!result.ok) {
        setFormError(result.error);
        toast.push("error", result.error);
        return;
      }
      setCapsules((current) => [result.capsule, ...current]);
      setBody("");
      setFormError(null);
      toast.push(
        "success",
        isVi ? "Đã niêm phong lá thư. Hẹn gặp lại ở ngày mở." : "Letter sealed. See you at its opening day.",
      );
    });
  }

  function handleOpen(capsule: TimeCapsuleSummary) {
    if (pendingOpen) return;
    setOpeningId(capsule.id);
    startOpen(async () => {
      const result = await openTimeCapsuleAction(capsule.id, locale);
      setOpeningId(null);
      if (!result.ok) {
        toast.push("error", result.error);
        return;
      }
      const opened = result.capsule;
      setOpenedBodies((current) => ({ ...current, [opened.id]: opened.body }));
      setCapsules((current) =>
        current.map((entry) =>
          entry.id === opened.id
            ? {
                id: opened.id,
                unlockKind: opened.unlockKind,
                unlockDate: opened.unlockDate,
                targetFocusMinutes: opened.targetFocusMinutes,
                currentFocusMinutes: opened.currentFocusMinutes,
                timezone: opened.timezone,
                createdAt: opened.createdAt,
                openedAt: opened.openedAt,
                state: "opened",
              }
            : entry,
        ),
      );
    });
  }

  function confirmDelete() {
    const target = deleteTarget;
    if (!target || deletePending) return;
    startDelete(async () => {
      const result = await deleteTimeCapsuleAction(target.id, locale);
      if (!result.ok) {
        toast.push("error", result.error);
        return;
      }
      setCapsules((current) => current.filter((entry) => entry.id !== target.id));
      setOpenedBodies((current) => {
        const next = { ...current };
        delete next[target.id];
        return next;
      });
      setDeleteTarget(null);
      toast.push(
        "success",
        isVi ? "Đã xóa lá thư." : "Letter deleted.",
      );
    });
  }

  const stateMeta: Record<
    TimeCapsuleState,
    { labelEn: string; labelVi: string; className: string }
  > = {
    ready: {
      labelEn: "Ready to open",
      labelVi: "Sẵn sàng mở",
      className: "border-success/35 bg-success-soft text-success",
    },
    sealed: {
      labelEn: "Sealed",
      labelVi: "Đang niêm phong",
      className: "border-accent/30 bg-accent-soft text-accent",
    },
    opened: {
      labelEn: "Opened",
      labelVi: "Đã mở",
      className: "border-line bg-surface-2 text-muted",
    },
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:items-start">
      <Card className="lg:sticky lg:top-6">
        <CardHeader>
          <div>
            <p className="label-xs text-muted">{isVi ? "VIẾT THƯ MỚI" : "NEW LETTER"}</p>
            <CardTitle className="mt-1.5 font-display text-[25px] leading-tight">
              {isVi ? "Gửi một lời nhắn về tương lai" : "Send a note to your future self"}
            </CardTitle>
          </div>
          <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent ring-1 ring-accent/20">
            <Mail className="size-4.5" strokeWidth={1.8} />
          </span>
        </CardHeader>
        <CardContent className="space-y-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="capsule-body" className="text-[12.5px] font-semibold text-ink">
                {isVi ? "Lá thư" : "Your letter"}
              </label>
              <span
                className={cn(
                  "font-mono text-[11px] tabular-nums",
                  trimmedLength > TIME_CAPSULE_BODY_MAX
                    ? "text-danger"
                    : trimmedLength >= TIME_CAPSULE_BODY_MIN
                      ? "text-success"
                      : "text-muted",
                )}
              >
                {trimmedLength} / {TIME_CAPSULE_BODY_MAX}
              </span>
            </div>
            <textarea
              id="capsule-body"
              value={body}
              onChange={(event) => {
                setBody(event.target.value);
                if (formError) setFormError(null);
              }}
              rows={6}
              maxLength={TIME_CAPSULE_BODY_MAX + 200}
              placeholder={
                isVi
                  ? "Hôm nay bạn đang cố gắng vì điều gì? Viết vài dòng cho chính mình vài tháng tới..."
                  : "What are you working toward right now? Write a few lines for yourself months from now..."
              }
              className="mt-2 w-full resize-y rounded-2xl border border-line bg-surface-2/60 px-3.5 py-3 text-[13.5px] leading-relaxed text-ink outline-none transition-colors placeholder:text-muted/70 focus:border-accent/50 focus:ring-2 focus:ring-accent/20"
            />
            <p className="mt-1.5 text-[11.5px] text-muted">
              {isVi
                ? `Từ ${TIME_CAPSULE_BODY_MIN} đến ${TIME_CAPSULE_BODY_MAX} ký tự. Nội dung được niêm phong cho đến khi điều kiện mở hoàn tất.`
                : `Between ${TIME_CAPSULE_BODY_MIN} and ${TIME_CAPSULE_BODY_MAX} characters. The body stays sealed until the unlock condition is met.`}
            </p>
          </div>

          <fieldset>
            <legend className="text-[12.5px] font-semibold text-ink">
              {isVi ? "Mở thư khi nào?" : "When should it open?"}
            </legend>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {(
                [
                  {
                    kind: "date" as const,
                    icon: CalendarDays,
                    en: "On a date",
                    vi: "Đến một ngày",
                    hintEn: "Local calendar date",
                    hintVi: "Ngày theo lịch",
                  },
                  {
                    kind: "focus_minutes" as const,
                    icon: Timer,
                    en: "After focus minutes",
                    vi: "Sau số phút tập trung",
                    hintEn: "Verified minutes only",
                    hintVi: "Chỉ phút hợp lệ",
                  },
                ]
              ).map((option) => {
                const Icon = option.icon;
                const active = unlockKind === option.kind;
                return (
                  <button
                    key={option.kind}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleKindChange(option.kind)}
                    className={cn(
                      "flex flex-col items-start gap-1 rounded-2xl border px-3.5 py-3 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40",
                      active
                        ? "border-accent bg-accent-soft/70 text-ink shadow-xs"
                        : "border-line bg-surface-2/50 text-ink-soft hover:border-accent/35 hover:text-ink",
                    )}
                  >
                    <span className="flex items-center gap-1.5 text-[12.5px] font-semibold">
                      <Icon className={cn("size-3.5", active ? "text-accent" : "text-muted")} />
                      {isVi ? option.vi : option.en}
                    </span>
                    <span className="text-[11px] text-muted">
                      {isVi ? option.hintVi : option.hintEn}
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {unlockKind === "date" ? (
            <div className="space-y-3">
              <div>
                <label htmlFor="capsule-unlock-date" className="text-[12px] font-medium text-ink-soft">
                  {isVi ? "Ngày mở thư" : "Opening date"}
                </label>
                <input
                  id="capsule-unlock-date"
                  type="date"
                  value={unlockDate}
                  min={minDate}
                  max={maxDate}
                  onChange={(event) => {
                    setUnlockDate(event.target.value);
                    if (formError) setFormError(null);
                  }}
                  className="mt-1.5 w-full rounded-xl border border-line bg-surface-2/60 px-3 py-2.5 text-[13px] text-ink outline-none focus:border-accent/50 focus:ring-2 focus:ring-accent/20"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {CAPSULE_DATE_PRESETS.map((days) => {
                  const candidate = addDaysToIsoDate(todayIso, days);
                  const active = unlockDate === candidate;
                  return (
                    <button
                      key={days}
                      type="button"
                      onClick={() => {
                        setUnlockDate(candidate);
                        if (formError) setFormError(null);
                      }}
                      className={cn(
                        "rounded-full border px-3 py-1.5 text-[11.5px] font-medium transition-colors",
                        active
                          ? "border-accent bg-accent text-accent-ink"
                          : "border-line bg-surface-2/50 text-muted hover:border-accent/35 hover:text-ink",
                      )}
                    >
                      {formatPresetLabel(days, locale)}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11.5px] text-muted">
                {isVi
                  ? `Mở từ ngày ${formatUnlockDate(unlockDate, locale)} theo múi giờ ${timezone}. Tối đa ${TIME_CAPSULE_MAX_DAYS} ngày.`
                  : `Opens on ${formatUnlockDate(unlockDate, locale)} in ${timezone}. Up to ${TIME_CAPSULE_MAX_DAYS} days ahead.`}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label htmlFor="capsule-focus-target" className="text-[12px] font-medium text-ink-soft">
                  {isVi ? "Số phút tập trung hợp lệ cần đạt" : "Verified focus minutes needed"}
                </label>
                <div className="mt-1.5 flex items-center gap-2">
                  <input
                    id="capsule-focus-target"
                    type="number"
                    inputMode="numeric"
                    min={TIME_CAPSULE_TARGET_MIN}
                    max={TIME_CAPSULE_TARGET_MAX}
                    step={10}
                    value={targetFocus}
                    onChange={(event) => {
                      setTargetFocus(event.target.value);
                      if (formError) setFormError(null);
                    }}
                    className="w-28 rounded-xl border border-line bg-surface-2/60 px-3 py-2.5 text-[13px] tabular-nums text-ink outline-none focus:border-accent/50 focus:ring-2 focus:ring-accent/20"
                  />
                  <span className="text-[12.5px] text-muted">{isVi ? "phút" : "minutes"}</span>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {CAPSULE_FOCUS_PRESETS.map((minutes) => {
                  const active = Number(targetFocus) === minutes;
                  return (
                    <button
                      key={minutes}
                      type="button"
                      onClick={() => {
                        setTargetFocus(String(minutes));
                        if (formError) setFormError(null);
                      }}
                      className={cn(
                        "rounded-full border px-3 py-1.5 text-[11.5px] font-medium transition-colors",
                        active
                          ? "border-accent bg-accent text-accent-ink"
                          : "border-line bg-surface-2/50 text-muted hover:border-accent/35 hover:text-ink",
                      )}
                    >
                      {formatFocusPreset(minutes, locale)}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11.5px] text-muted">
                {isVi
                  ? `Từ ${TIME_CAPSULE_TARGET_MIN} đến ${TIME_CAPSULE_TARGET_MAX} phút. Chỉ tính phiên đã hoàn tất, hợp lệ kể từ lúc tạo thư.`
                  : `From ${TIME_CAPSULE_TARGET_MIN} to ${TIME_CAPSULE_TARGET_MAX} minutes. Only completed, valid sessions started after the letter is sealed count.`}
              </p>
            </div>
          )}

          {formError ? (
            <p
              role="alert"
              className="rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-[12.5px] leading-relaxed text-danger"
            >
              {formError}
            </p>
          ) : null}

          <Button
            type="button"
            variant="primary"
            className="w-full"
            disabled={composePending}
            onClick={handleCreate}
          >
            {composePending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Send className="size-4" />
            )}
            {composePending
              ? isVi
                ? "Đang niêm phong..."
                : "Sealing..."
              : isVi
                ? "Niêm phong lá thư"
                : "Seal this letter"}
          </Button>
        </CardContent>
      </Card>

      <div className="space-y-4">
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <div className="flex items-center gap-3">
              <span className="flex size-10 items-center justify-center rounded-2xl bg-surface-2 text-ink-soft ring-1 ring-line">
                <Inbox className="size-4.5" strokeWidth={1.8} />
              </span>
              <div>
                <p className="text-[13px] font-semibold text-ink">
                  {isVi ? "Hộp thư riêng của bạn" : "Your private letter box"}
                </p>
                <p className="text-[11.5px] text-muted">
                  {isVi
                    ? `${capsules.length} lá thư · ${counts.ready} sẵn sàng · ${counts.sealed} đang niêm phong`
                    : `${capsules.length} letters · ${counts.ready} ready · ${counts.sealed} sealed`}
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                document.getElementById("capsule-body")?.scrollIntoView({ behavior: "smooth", block: "center" })
              }
            >
              <Plus className="size-3.5" />
              {isVi ? "Viết thư" : "Write"}
            </Button>
          </CardContent>
        </Card>

        {capsules.length === 0 ? (
          <EmptyState
            icon={Mail}
            title={isVi ? "Hộp thư đang trống" : "Your letter box is empty"}
            description={
              isVi
                ? "Viết một lá thư ngắn cho bản thân tương lai ở khung bên cạnh. Bạn có thể chọn ngày mở hoặc một cột mốc phút tập trung hợp lệ."
                : "Write a short letter to your future self in the form. You can choose a calendar date or a verified focus-minute milestone."
            }
          />
        ) : (
          <ul className="space-y-3">
            {capsules.map((capsule) => {
              const state = effectiveState(capsule);
              const meta = stateMeta[state];
              const openedBody = openedBodies[capsule.id];
              const progress = computeTimeCapsuleProgress(capsule);
              const remainingDays =
                capsule.unlockKind === "date" && capsule.unlockDate
                  ? daysBetween(todayIso, capsule.unlockDate)
                  : 0;
              const isOpening = pendingOpen && openingId === capsule.id;

              return (
                <li key={capsule.id}>
                  <Card className="overflow-hidden">
                    <CardContent className="space-y-4 p-5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={cn(
                                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-[0.08em]",
                                meta.className,
                              )}
                            >
                              {state === "ready" ? (
                                <MailOpen className="size-3" />
                              ) : state === "opened" ? (
                                <MailOpen className="size-3" />
                              ) : (
                                <Lock className="size-3" />
                              )}
                              {isVi ? meta.labelVi : meta.labelEn}
                            </span>
                            <span className="text-[11px] text-muted">
                              {isVi ? "Tạo ngày " : "Created "}
                              {formatCreatedAt(capsule.createdAt, capsule.timezone, locale)}
                            </span>
                          </div>
                          <p className="mt-2.5 text-[13.5px] font-medium leading-snug text-ink">
                            {capsule.unlockKind === "date" ? (
                              isVi ? (
                                <>
                                  Mở vào{" "}
                                  <strong className="font-semibold text-ink">
                                    {formatUnlockDate(capsule.unlockDate, locale)}
                                  </strong>
                                </>
                              ) : (
                                <>
                                  Opens on{" "}
                                  <strong className="font-semibold text-ink">
                                    {formatUnlockDate(capsule.unlockDate, locale)}
                                  </strong>
                                </>
                              )
                            ) : isVi ? (
                              <>
                                Mở khi đạt{" "}
                                <strong className="font-semibold text-ink">
                                  {capsule.targetFocusMinutes} phút
                                </strong>{" "}
                                tập trung hợp lệ
                              </>
                            ) : (
                              <>
                                Opens at{" "}
                                <strong className="font-semibold text-ink">
                                  {capsule.targetFocusMinutes} verified focus minutes
                                </strong>
                              </>
                            )}
                          </p>
                          <p className="mt-1 text-[11.5px] text-muted">
                            {state === "sealed" && capsule.unlockKind === "date"
                              ? isVi
                                ? remainingDays <= 0
                                  ? "Có thể mở hôm nay"
                                  : `Còn ${remainingDays} ngày`
                                : remainingDays <= 0
                                  ? "Can be opened today"
                                  : `${remainingDays} ${remainingDays === 1 ? "day" : "days"} to go`
                              : `${isVi ? "Múi giờ" : "Timezone"}: ${capsule.timezone}`}
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={isVi ? "Xóa lá thư" : "Delete letter"}
                          onClick={() => setDeleteTarget(capsule)}
                          className="shrink-0 text-muted hover:text-danger"
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>

                      {capsule.unlockKind === "focus_minutes" && progress && !openedBody ? (
                        <div className="space-y-2">
                          <Progress
                            value={progress.percent}
                            tone={progress.percent >= 100 ? "success" : "accent"}
                            label={
                              isVi
                                ? "Tiến độ phút tập trung cho lá thư"
                                : "Focus-minute progress for this letter"
                            }
                          />
                          <div className="flex items-center justify-between gap-2 text-[11.5px] text-muted">
                            <span className="inline-flex items-center gap-1.5">
                              <Clock className="size-3.5" />
                              {isVi
                                ? `${progress.currentMinutes} / ${progress.targetMinutes} phút đã tích lũy`
                                : `${progress.currentMinutes} / ${progress.targetMinutes} minutes banked`}
                            </span>
                            <span>
                              {progress.remainingMinutes > 0
                                ? isVi
                                  ? `Còn ${progress.remainingMinutes} phút`
                                  : `${progress.remainingMinutes}m left`
                                : isVi
                                  ? "Đã đủ điều kiện"
                                  : "Milestone reached"}
                            </span>
                          </div>
                        </div>
                      ) : null}

                      {openedBody ? (
                        <div className="rounded-2xl border border-line/90 bg-surface-2/70 px-4 py-4">
                          <p className="label-xs mb-2 text-muted">
                            {isVi ? "Lá thư đã mở" : "Opened letter"}
                          </p>
                          <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed text-ink">
                            {openedBody}
                          </p>
                        </div>
                      ) : state === "ready" || state === "opened" ? (
                        <Button
                          type="button"
                          variant={state === "ready" ? "accent" : "outline"}
                          size="sm"
                          disabled={pendingOpen && openingId !== capsule.id}
                          onClick={() => handleOpen(capsule)}
                        >
                          {isOpening ? (
                            <Loader2 className="size-3.5 animate-spin" />
                          ) : (
                            <MailOpen className="size-3.5" />
                          )}
                          {isOpening
                            ? isVi
                              ? "Đang mở thư..."
                              : "Opening..."
                            : state === "ready"
                              ? isVi
                                ? "Mở lá thư này"
                                : "Open this letter"
                              : isVi
                                ? "Đọc lại lá thư"
                                : "Read this letter again"}
                        </Button>
                      ) : (
                        <div className="flex items-center gap-2 rounded-xl border border-dashed border-line/90 bg-surface-2/40 px-3.5 py-2.5 text-[11.5px] text-muted">
                          <Lock className="size-3.5 shrink-0" />
                          {isVi
                            ? "Nội dung đang được niêm phong và sẽ chỉ hiện sau khi máy chủ xác nhận điều kiện mở."
                            : "The body is sealed and only appears after the server confirms the unlock condition."}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => {
          if (!deletePending) setDeleteTarget(null);
        }}
        onConfirm={confirmDelete}
        pending={deletePending}
        title={isVi ? "Xóa lá thư này?" : "Delete this letter?"}
        eyebrow={isVi ? "Xóa vĩnh viễn" : "Permanent delete"}
        description={
          isVi
            ? "Lá thư và toàn bộ nội dung bên trong sẽ bị xóa vĩnh viễn, kể cả khi chưa mở. Không thể hoàn tác."
            : "The letter and everything inside it will be permanently deleted, even if still sealed. This cannot be undone."
        }
        confirmLabel={isVi ? "Xóa lá thư" : "Delete letter"}
        cancelLabel={isVi ? "Giữ lại" : "Keep it"}
        confirmVariant="danger-solid"
      />
    </div>
  );
}
