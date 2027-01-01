export type ThemePresetId =
  | "mono"
  | "crimson"
  | "espresso"
  | "obsidian"
  | "matcha"
  | "nordic"
  | "wellness"
  | "velvet"
  | "smarthome";

export interface ThemePreset {
  id: ThemePresetId;
  /** Vietnamese display name (primary app locale). */
  label: string;
  /** English display name. */
  labelEn: string;
  isDark: boolean;
  bg: string;
  accent: string;
  /** Curated default set surfaced first; the rest live under "Experimental". */
  primary: boolean;
}

export const THEME_PRESETS: ReadonlyArray<ThemePreset> = [
  { id: "mono", label: "Đen trắng · Hệ thống", labelEn: "Monochrome · System", isDark: false, bg: "#eeeeef", accent: "#19191c", primary: true },
  { id: "crimson", label: "Giấy Ấm & Đỏ", labelEn: "Warm Paper & Crimson", isDark: false, bg: "#f4efee", accent: "#b91c1c", primary: true },
  { id: "espresso", label: "Xanh Lá Nhạt Đêm", labelEn: "Soft Leaf Night", isDark: true, bg: "#060a07", accent: "#86efac", primary: true },
  { id: "nordic", label: "Bắc Âu Tối Giản", labelEn: "Nordic Slate", isDark: false, bg: "#f3f6fa", accent: "#2563eb", primary: false },
  { id: "obsidian", label: "Đen Thuần OLED", labelEn: "Midnight OLED", isDark: true, bg: "#050507", accent: "#f43f5e", primary: false },
  { id: "matcha", label: "Trà Đạo Kyoto", labelEn: "Kyoto Matcha", isDark: false, bg: "#eef5ea", accent: "#2d6a4f", primary: false },
  { id: "wellness", label: "Kính Mờ Liquid", labelEn: "Liquid Glass", isDark: true, bg: "#133c8a", accent: "#facc15", primary: false },
  { id: "velvet", label: "Khiên Đêm Nhung", labelEn: "Velvet Shield", isDark: true, bg: "#14182a", accent: "#8b8dff", primary: false },
  { id: "smarthome", label: "Kính Khói VisionOS", labelEn: "VisionOS Glass", isDark: true, bg: "#040507", accent: "#2dd4bf", primary: false },
];

export const PRIMARY_THEME_PRESETS = THEME_PRESETS.filter((preset) => preset.primary);

export function getThemePreset(id: string | null | undefined): ThemePreset | undefined {
  if (!id) return undefined;
  return THEME_PRESETS.find((preset) => preset.id === id);
}

export function readCurrentThemePreset(): ThemePresetId {
  if (typeof document === "undefined") return "mono";
  const attr = document.documentElement.getAttribute("data-preset");
  if (attr && getThemePreset(attr)) return attr as ThemePresetId;
  return document.documentElement.classList.contains("dark") ? "espresso" : "crimson";
}

export function applyThemePreset(presetId: ThemePresetId): void {
  const spec = getThemePreset(presetId);
  if (!spec || typeof document === "undefined") return;
  const dark = spec.id === "mono" ? window.matchMedia("(prefers-color-scheme: dark)").matches : spec.isDark;
  document.documentElement.classList.toggle("dark", dark);
  if (spec.id === "crimson" || spec.id === "espresso") {
    document.documentElement.removeAttribute("data-preset");
  } else {
    document.documentElement.setAttribute("data-preset", spec.id);
  }
  try {
    window.localStorage.setItem("focusgate-theme", dark ? "dark" : "light");
    window.localStorage.setItem("focusgate-preset", spec.id);
    window.localStorage.setItem("focusgate-auto-sunset", "0");
  } catch {
    // ignore storage errors in private mode
  }
  window.dispatchEvent(new CustomEvent("focusgate:preset-change", { detail: { preset: spec.id } }));
}
