"use client";

import {
  ArrowRight,
  Clapperboard,
  Command,
  Globe,
  History,
  Loader2,
  Mail,
  Maximize2,
  Palette,
  Plus,
  Search,
  Sparkles,
  Timer,
  Volume2,
  VolumeX,
  Wind,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocale } from "@/components/i18n/language-provider";
import { useToast } from "@/components/ui/toast";
import { updateV2SettingsAction } from "@/lib/actions/v2";
import {
  filterCommandRoutes,
  parseQuickTaskQuery,
} from "@/lib/domain/command-palette";
import {
  isGateSfxEnabled,
  playGateUnlockSfx,
  playTabSwitchSfx,
  setGateSfxEnabled,
} from "@/lib/domain/gate-sfx";
import { cn } from "@/lib/utils";

const RECENT_KEY = "focusgate:cmd-recent";

interface QuickActionItem {
  id: string;
  labelEn: string;
  labelVi: string;
  keywords: string;
  icon: typeof Timer;
  swatch?: { bg: string; accent: string };
  run: () => void;
}

function applyThemePreset(
  preset:
    | "crimson"
    | "espresso"
    | "obsidian"
    | "matcha"
    | "nordic"
    | "wellness"
    | "velvet"
    | "smarthome",
) {
  const isDark =
    preset === "espresso" ||
    preset === "obsidian" ||
    preset === "wellness" ||
    preset === "velvet" ||
    preset === "smarthome";
  document.documentElement.classList.toggle("dark", isDark);
  if (
    preset === "matcha" ||
    preset === "nordic" ||
    preset === "obsidian" ||
    preset === "wellness" ||
    preset === "velvet" ||
    preset === "smarthome"
  ) {
    document.documentElement.setAttribute("data-preset", preset);
  } else {
    document.documentElement.removeAttribute("data-preset");
  }
  try {
    window.localStorage.setItem("focusgate-theme", isDark ? "dark" : "light");
    window.localStorage.setItem("focusgate-preset", preset);
    window.localStorage.setItem("focusgate-auto-sunset", "0");
    window.dispatchEvent(new CustomEvent("focusgate:preset-change", { detail: { preset } }));
  } catch {
    // ignore
  }
}

export function CommandPalette() {
  const isVi = useLocale() === "vi";
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sfxEnabled, setSfxEnabled] = useState(true);
  const [compactWindow, setCompactWindow] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [recentCmds, setRecentCmds] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);

  const pushRecent = useCallback((label: string) => {
    setRecentCmds((prev) => {
      const next = [label, ...prev.filter((x) => x !== label)].slice(0, 5);
      try {
        window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  useEffect(() => {
    setSfxEnabled(isGateSfxEnabled());
    try {
      setCompactWindow(window.localStorage.getItem("focusgate-compact-window") === "1");
      const saved = JSON.parse(window.localStorage.getItem(RECENT_KEY) || "[]") as string[];
      if (Array.isArray(saved)) setRecentCmds(saved.slice(0, 5));
    } catch {
      // ignore
    }
  }, [open]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((prev) => !prev);
      } else if (event.key === "Escape") {
        setOpen(false);
      }
    };
    const onOpenEvent = () => setOpen(true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("focusgate:open-command-palette", onOpenEvent);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("focusgate:open-command-palette", onOpenEvent);
    };
  }, []);

  useEffect(() => {
    if (open) {
      restoreFocusRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setActiveIndex(0);
      const focusTimer = window.setTimeout(() => inputRef.current?.focus(), 20);
      return () => window.clearTimeout(focusTimer);
    }
    setQuery("");
    const previous = restoreFocusRef.current;
    if (previous?.isConnected) previous.focus();
    return undefined;
  }, [open]);

  function handleDialogKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Tab" || !dialogRef.current) return;
    const focusable = Array.from(
      dialogRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((node) => node.offsetParent !== null);
    if (focusable.length === 0) return;
    const first = focusable[0]!;
    const last = focusable[focusable.length - 1]!;
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !dialogRef.current.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !dialogRef.current.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  }

  const toggleSfx = useCallback(() => {
    setSfxEnabled((prev) => {
      const next = !prev;
      setGateSfxEnabled(next);
      if (next) playGateUnlockSfx();
      toast.push(
        "success",
        next
          ? isVi
            ? "Đã bật âm thanh nghi thức & phản hồi."
            : "Gate & tactile sounds enabled."
          : isVi
            ? "Đã tắt âm thanh phản hồi."
            : "Sound effects muted.",
      );
      return next;
    });
  }, [isVi, toast]);

  const toggleCompact = useCallback(() => {
    setCompactWindow((prev) => {
      const next = !prev;
      if (next) document.documentElement.setAttribute("data-compact-window", "1");
      else document.documentElement.removeAttribute("data-compact-window");
      try {
        window.localStorage.setItem("focusgate-compact-window", next ? "1" : "0");
      } catch {
        // ignore
      }
      toast.push(
        "success",
        next
          ? isVi
            ? "Đã bật chế độ Cửa sổ Thu gọn."
            : "Compact Side-Window mode enabled."
          : isVi
            ? "Đã tắt chế độ Cửa sổ Thu gọn."
            : "Compact Side-Window mode disabled.",
      );
      return next;
    });
  }, [isVi, toast]);

  const quickActions = useMemo<QuickActionItem[]>(
    () => [
      {
        id: "act-focus-25",
        labelEn: "Start Focus Sprint (25m)",
        labelVi: "Bắt đầu phiên Tập trung (25p)",
        keywords: "focus 25 sprint timer start",
        icon: Timer,
        run: () => {
          pushRecent("focus 25");
          playTabSwitchSfx();
          setOpen(false);
          router.push("/focus");
        },
      },
      {
        id: "act-relax-lounge",
        labelEn: "Take a 5m Break — Chill Lounge",
        labelVi: "Nghỉ ngắn 5 phút — Trạm xả hơi",
        keywords: "relax chill break zen sand kalimba xa hoi nghi ngoi",
        icon: Wind,
        run: () => {
          pushRecent("chill lounge");
          playTabSwitchSfx();
          setOpen(false);
          router.push("/relax");
        },
      },
      {
        id: "act-discover-replay",
        labelEn: "Discover: 7-Day Replay",
        labelVi: "Khám phá: Thước phim 7 ngày",
        keywords: "discover replay story week film thuoc phim kham pha",
        icon: Clapperboard,
        run: () => {
          pushRecent("replay");
          playTabSwitchSfx();
          setOpen(false);
          router.push("/discover/replay");
        },
      },
      {
        id: "act-discover-letters",
        labelEn: "Discover: Letters to the Future",
        labelVi: "Khám phá: Lá thư tương lai",
        keywords: "discover letters future capsule la thu tuong lai kham pha",
        icon: Mail,
        run: () => {
          pushRecent("letters");
          playTabSwitchSfx();
          setOpen(false);
          router.push("/discover/letters");
        },
      },
      {
        id: "act-discover-jar",
        labelEn: "Discover: Victory Jar",
        labelVi: "Khám phá: Hũ Chiến Thắng",
        keywords: "discover victory jar wins hu chien thang kham pha",
        icon: Sparkles,
        run: () => {
          pushRecent("victory jar");
          playTabSwitchSfx();
          setOpen(false);
          router.push("/discover/jar");
        },
      },
      {
        id: "act-toggle-language",
        labelEn: "Switch Language → Tiếng Việt",
        labelVi: "Đổi ngôn ngữ → English",
        keywords: "language ngon ngu vietnamese english vi en locale",
        icon: Globe,
        run: () => {
          const nextLang = isVi ? "en" : "vi";
          pushRecent(nextLang === "vi" ? "Tiếng Việt" : "English");
          playTabSwitchSfx();
          setOpen(false);
          void updateV2SettingsAction({ language: nextLang }).then((res) => {
            if (res.error) {
              toast.push("error", res.error);
            } else {
              toast.push(
                "success",
                nextLang === "vi"
                  ? "Đã chuyển sang Tiếng Việt."
                  : "Switched language to English.",
              );
              router.refresh();
            }
          });
        },
      },
      {
        id: "act-open-brain-dump",
        labelEn: "Quick Brain-Dump Notes (Alt+N)",
        labelVi: "Mở Ghi chú nhanh (Alt+N)",
        keywords: "note brain dump scratchpad quick idea",
        icon: Plus,
        run: () => {
          pushRecent("brain dump");
          playTabSwitchSfx();
          setOpen(false);
          window.dispatchEvent(new CustomEvent("focusgate:open-brain-dump"));
        },
      },
      {
        id: "act-open-gatebot",
        labelEn: "Chat with GateBot AI",
        labelVi: "Mở trợ lý GateBot AI",
        keywords: "ai robot gatebot assistant voice chat",
        icon: Command,
        run: () => {
          pushRecent("gatebot ai");
          playTabSwitchSfx();
          setOpen(false);
          window.dispatchEvent(new CustomEvent("focusgate:open-ai"));
        },
      },
      {
        id: "act-theme-obsidian",
        labelEn: "Theme: Obsidian OLED",
        labelVi: "Giao diện: Đen Thuần OLED",
        keywords: "theme obsidian oled dark black",
        icon: Palette,
        swatch: { bg: "#050507", accent: "#f43f5e" },
        run: () => {
          applyThemePreset("obsidian");
          pushRecent("theme obsidian");
          playTabSwitchSfx();
          setOpen(false);
        },
      },
      {
        id: "act-theme-crimson",
        labelEn: "Theme: Crimson Editorial",
        labelVi: "Giao diện: Giấy Ấm & Đỏ Thẫm",
        keywords: "theme crimson light paper",
        icon: Palette,
        swatch: { bg: "#f4efee", accent: "#b91c1c" },
        run: () => {
          applyThemePreset("crimson");
          pushRecent("theme crimson");
          playTabSwitchSfx();
          setOpen(false);
        },
      },
      {
        id: "act-theme-espresso",
        labelEn: "Theme: Soft Moss Night",
        labelVi: "Giao diện: Xanh Lá Nhạt Đêm",
        keywords: "theme moss green light green espresso dark night",
        icon: Palette,
        swatch: { bg: "#060a07", accent: "#86efac" },
        run: () => {
          applyThemePreset("espresso");
          pushRecent("theme espresso");
          playTabSwitchSfx();
          setOpen(false);
        },
      },
      {
        id: "act-theme-matcha",
        labelEn: "Theme: Kyoto Matcha",
        labelVi: "Giao diện: Trà Đạo Kyoto",
        keywords: "theme matcha green kyoto",
        icon: Palette,
        swatch: { bg: "#eef5ea", accent: "#2d6a4f" },
        run: () => {
          applyThemePreset("matcha");
          pushRecent("theme matcha");
          playTabSwitchSfx();
          setOpen(false);
        },
      },
      {
        id: "act-theme-nordic",
        labelEn: "Theme: Nordic Slate",
        labelVi: "Giao diện: Bắc Âu Tối Giản",
        keywords: "theme nordic blue slate",
        icon: Palette,
        swatch: { bg: "#f3f6fa", accent: "#2563eb" },
        run: () => {
          applyThemePreset("nordic");
          pushRecent("theme nordic");
          playTabSwitchSfx();
          setOpen(false);
        },
      },
      {
        id: "act-theme-wellness",
        labelEn: "Theme: Wellness Liquid Glass",
        labelVi: "Giao diện: Kính Mờ Liquid Glass",
        keywords: "theme wellness glass cobalt gold",
        icon: Palette,
        swatch: { bg: "#133c8a", accent: "#facc15" },
        run: () => {
          applyThemePreset("wellness");
          pushRecent("theme wellness");
          playTabSwitchSfx();
          setOpen(false);
        },
      },
      {
        id: "act-theme-velvet",
        labelEn: "Theme: Velvet Shield",
        labelVi: "Giao diện: Khiên Đêm Nhung",
        keywords: "theme velvet shield navy indigo",
        icon: Palette,
        swatch: { bg: "#14182a", accent: "#8b8dff" },
        run: () => {
          applyThemePreset("velvet");
          pushRecent("theme velvet");
          playTabSwitchSfx();
          setOpen(false);
        },
      },
      {
        id: "act-theme-smarthome",
        labelEn: "Theme: Smart Home VisionOS",
        labelVi: "Giao diện: Kính Khói VisionOS",
        keywords: "theme smarthome visionos aqua mint glass",
        icon: Palette,
        swatch: { bg: "#040507", accent: "#2dd4bf" },
        run: () => {
          applyThemePreset("smarthome");
          pushRecent("theme smarthome");
          playTabSwitchSfx();
          setOpen(false);
        },
      },
      {
        id: "act-compact",
        labelEn: compactWindow ? "Disable Compact Side-Window" : "Enable Compact Side-Window",
        labelVi: compactWindow ? "Tắt chế độ Cửa sổ Thu gọn" : "Bật chế độ Cửa sổ Thu gọn",
        keywords: "compact window mini side mode",
        icon: Maximize2,
        run: () => {
          toggleCompact();
          pushRecent("compact");
          setOpen(false);
        },
      },
    ],
    [compactWindow, pushRecent, router, toggleCompact],
  );

  const matchingActions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return quickActions.slice(0, 3);
    return quickActions.filter(
      (a) =>
        a.keywords.includes(q) ||
        a.labelEn.toLowerCase().includes(q) ||
        a.labelVi.toLowerCase().includes(q),
    );
  }, [query, quickActions]);

  const matchingRoutes = useMemo(() => filterCommandRoutes(query), [query]);
  const quickTask = useMemo(() => parseQuickTaskQuery(query), [query]);

  const flatSelectable = useMemo(() => {
    const list: Array<{ key: string; run: () => void }> = [];
    for (const act of matchingActions) {
      list.push({ key: act.id, run: act.run });
    }
    for (const route of matchingRoutes) {
      list.push({
        key: route.id,
        run: () => {
          pushRecent(isVi ? route.labelVi : route.labelEn);
          playTabSwitchSfx();
          setOpen(false);
          router.push(route.href);
        },
      });
    }
    return list;
  }, [matchingActions, matchingRoutes, isVi, pushRecent, router]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  async function createQuickTask() {
    if (!quickTask || submitting) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/agent/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: quickTask.title,
          kind: quickTask.kind,
          requiredFocusMinutes: 0,
          addToTodayPlan: true,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; addedToPlan?: boolean };
      if (!res.ok) {
        throw new Error(data.error || (isVi ? "Không thể tạo nhiệm vụ." : "Could not create task."));
      }
      pushRecent(`+ ${quickTask.title}`);
      toast.push(
        "success",
        data.addedToPlan
          ? isVi
            ? `Đã thêm "${quickTask.title}" vào kế hoạch hôm nay.`
            : `Added "${quickTask.title}" to today's plan.`
          : isVi
            ? `Đã lưu "${quickTask.title}" vào danh sách nhiệm vụ.`
            : `Saved "${quickTask.title}" to your task list.`,
      );
      setOpen(false);
      router.refresh();
    } catch (error) {
      toast.push(
        "error",
        error instanceof Error ? error.message : isVi ? "Có lỗi xảy ra." : "Something went wrong.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  function handleKeyNavigation(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (flatSelectable.length > 0) {
        setActiveIndex((prev) => (prev + 1) % flatSelectable.length);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (flatSelectable.length > 0) {
        setActiveIndex((prev) => (prev - 1 + flatSelectable.length) % flatSelectable.length);
      }
    }
  }

  return (
    <>
      {open && typeof document !== "undefined"
        ? createPortal(
            <div
              className="fixed inset-0 z-[110] flex items-start justify-center bg-black/55 px-4 pt-[11vh] backdrop-blur-sm"
              onClick={() => setOpen(false)}
            >
              <div
                ref={dialogRef}
                id="command-palette-dialog"
                role="dialog"
                aria-modal="true"
                aria-label={isVi ? "Bảng lệnh nhanh FocusGate" : "FocusGate command palette"}
                onKeyDown={handleDialogKeyDown}
                className="fg-animate-in w-full max-w-lg overflow-hidden rounded-2xl border border-line/90 bg-surface/95 shadow-2xl ring-1 ring-white/15 backdrop-blur-2xl"
                onClick={(e) => e.stopPropagation()}
              >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const isExplicitTask =
                  query.trim().startsWith("+") ||
                  query.trim().startsWith("*") ||
                  query.trim().startsWith("!");
                if (!isExplicitTask && flatSelectable[activeIndex]) {
                  flatSelectable[activeIndex].run();
                  return;
                }
                void createQuickTask();
              }}
              className="flex items-center gap-2.5 border-b border-line px-4 py-3"
            >
              <Search className="size-4 shrink-0 text-muted" aria-hidden="true" />
              <input
                ref={inputRef}
                aria-label={isVi ? "Tìm lệnh hoặc trang" : "Search commands or pages"}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleKeyNavigation}
                placeholder={
                  isVi
                    ? "Gõ `theme matcha`, `focus 25`, `compact`, hoặc `+ Tên việc`…"
                    : "Type `theme matcha`, `focus 25`, `compact`, or `+ Task title`…"
                }
                className="w-full bg-transparent text-[13.5px] text-ink outline-none placeholder:text-muted"
              />
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="flex size-10 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                aria-label={isVi ? "Đóng bảng lệnh" : "Close command palette"}
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </form>

            <div className="max-h-[400px] overflow-y-auto p-2">
              {!query.trim() && recentCmds.length > 0 ? (
                <div className="mb-2 flex flex-wrap items-center gap-1.5 px-2 pt-1">
                  <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                    <History className="size-3" />
                    {isVi ? "Gần đây:" : "Recent:"}
                  </span>
                  {recentCmds.map((cmd) => (
                    <button
                      key={cmd}
                      type="button"
                      onClick={() => setQuery(cmd)}
                      className="rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[11px] text-ink-soft hover:border-accent/40 hover:text-ink"
                    >
                      {cmd}
                    </button>
                  ))}
                </div>
              ) : null}

              {quickTask ? (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void createQuickTask()}
                  className="flex w-full items-center justify-between gap-3 rounded-xl border border-accent/25 bg-accent-soft/50 px-3 py-2.5 text-left text-[13px] font-medium text-ink transition-colors hover:bg-accent-soft"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    {submitting ? (
                      <Loader2 className="size-4 shrink-0 animate-spin text-accent" />
                    ) : (
                      <Plus className="size-4 shrink-0 text-accent" />
                    )}
                    <span className="truncate">
                      {isVi
                        ? `Thêm vào hôm nay: "${quickTask.title}"`
                        : `Add to today: "${quickTask.title}"`}
                    </span>
                  </span>
                  <span className="shrink-0 rounded-md bg-surface px-2 py-0.5 text-[10.5px] text-accent">
                    {quickTask.kind === "bonus"
                      ? isVi ? "Thưởng" : "Bonus"
                      : isVi ? "Bắt buộc" : "Must-do"}
                  </span>
                </button>
              ) : null}

              {matchingActions.length > 0 ? (
                <div className="mt-2">
                  <p className="px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted">
                    {isVi ? "Lệnh tức thì" : "Instant actions"}
                  </p>
                  <div className="space-y-0.5">
                    {matchingActions.map((act, idx) => {
                      const Icon = act.icon;
                      const isActive = activeIndex === idx;
                      return (
                        <button
                          key={act.id}
                          type="button"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={act.run}
                          className={cn(
                            "flex w-full items-center justify-between rounded-xl px-3 py-2 text-[13px] transition-colors",
                            isActive
                              ? "bg-accent-soft/70 font-medium text-ink"
                              : "text-ink-soft hover:bg-surface-2 hover:text-ink",
                          )}
                        >
                          <span className="flex items-center gap-2">
                            {act.swatch ? (
                              <span
                                aria-hidden="true"
                                className="inline-flex size-4 shrink-0 items-center justify-center rounded-full border border-line/80 shadow-xs"
                                style={{ backgroundColor: act.swatch.bg }}
                              >
                                <span
                                  className="size-2 rounded-full"
                                  style={{ backgroundColor: act.swatch.accent }}
                                />
                              </span>
                            ) : (
                              <Icon className="size-3.5 text-accent" />
                            )}
                            {isVi ? act.labelVi : act.labelEn}
                          </span>
                          <ArrowRight className="size-3.5 text-muted" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {matchingRoutes.length > 0 ? (
                <div className="mt-2">
                  <p className="px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted">
                    {isVi ? "Điều hướng nhanh" : "Quick navigation"}
                  </p>
                  <div className="space-y-0.5">
                    {matchingRoutes.map((route, idx) => {
                      const flatIdx = matchingActions.length + idx;
                      const isActive = activeIndex === flatIdx;
                      return (
                        <button
                          key={route.id}
                          type="button"
                          onMouseEnter={() => setActiveIndex(flatIdx)}
                          onClick={() => {
                            pushRecent(isVi ? route.labelVi : route.labelEn);
                            playTabSwitchSfx();
                            setOpen(false);
                            router.push(route.href);
                          }}
                          className={cn(
                            "flex w-full items-center justify-between rounded-xl px-3 py-2 text-[13px] transition-colors",
                            isActive
                              ? "bg-accent-soft/70 font-medium text-ink"
                              : "text-ink-soft hover:bg-surface-2 hover:text-ink",
                          )}
                        >
                          <span>{isVi ? route.labelVi : route.labelEn}</span>
                          <ArrowRight className="size-3.5 text-muted" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              <div className="mt-2 border-t border-line pt-2">
                <button
                  type="button"
                  onClick={toggleSfx}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-[12.5px] text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink"
                >
                  <span className="flex items-center gap-2">
                    {sfxEnabled ? (
                      <Volume2 className="size-3.5 text-accent" />
                    ) : (
                      <VolumeX className="size-3.5 text-muted" />
                    )}
                    {isVi ? "Âm thanh nghi thức & phản hồi" : "Ritual & tactile sound effects"}
                  </span>
                  <span className="text-[11px] font-medium text-muted">
                    {sfxEnabled ? (isVi ? "Đang bật" : "On") : isVi ? "Đang tắt" : "Off"}
                  </span>
                </button>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/80 bg-surface-2/60 px-4 py-2 text-[10.5px] text-muted">
              <div className="flex items-center gap-3">
                <span>
                  <kbd className="rounded border border-line bg-surface px-1 py-0.5 font-mono text-[9.5px] text-ink">↑↓</kbd>{" "}
                  {isVi ? "Di chuyển" : "Navigate"}
                </span>
                <span>
                  <kbd className="rounded border border-line bg-surface px-1 py-0.5 font-mono text-[9.5px] text-ink">↵</kbd>{" "}
                  {isVi ? "Chọn" : "Select"}
                </span>
                <span>
                  <kbd className="rounded border border-line bg-surface px-1 py-0.5 font-mono text-[9.5px] text-ink">Esc</kbd>{" "}
                  {isVi ? "Đóng" : "Close"}
                </span>
              </div>
              <span className="font-medium text-accent">
                {isVi ? "Gõ + để tạo việc nhanh" : "Type + for quick task"}
              </span>
            </div>
          </div>
        </div>,
            document.body,
          )
        : null}
    </>
  );
}
