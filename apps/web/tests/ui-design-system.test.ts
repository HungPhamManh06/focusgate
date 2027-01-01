import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  PRIMARY_THEME_PRESETS,
  THEME_PRESETS,
  getThemePreset,
} from "../lib/theme-presets.ts";
import {
  isNavActive,
  itemsInNavGroup,
  mobilePrimaryNavItems,
  mobileSecondaryNavItems,
  navGroupsMeta,
  navItems,
} from "../components/shell/nav-items.ts";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

type Rgba = { r: number; g: number; b: number; a: number };

function readBlock(selector: string): Record<string, string> {
  const trimmed = css.trimStart();
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match =
    (trimmed.startsWith(selector + " {") ? trimmed.match(new RegExp(`^${escaped}\\s*\\{([^}]*)\\}`)) : null) ??
    css.match(new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`));
  if (!match) throw new Error(`CSS block not found: ${selector}`);
  const tokens: Record<string, string> = {};
  for (const declaration of match[1]!.split(";")) {
    const colon = declaration.indexOf(":");
    if (colon < 0) continue;
    const key = declaration.slice(0, colon).trim();
    if (key.startsWith("--")) tokens[key] = declaration.slice(colon + 1).trim();
  }
  return tokens;
}

function parseColor(value: string): Rgba {
  const raw = value.trim();
  const hex = raw.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    let h = hex[1]!;
    if (h.length === 3) h = h.split("").map((c) => c + c).join("");
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
      a: 1,
    };
  }
  const rgba = raw.match(
    /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)$/i,
  );
  if (rgba) {
    return {
      r: Number(rgba[1]),
      g: Number(rgba[2]),
      b: Number(rgba[3]),
      a: rgba[4] === undefined ? 1 : Number(rgba[4]),
    };
  }
  throw new Error(`Unsupported CSS color: ${raw}`);
}

function composite(foreground: Rgba, background: Rgba): Rgba {
  if (foreground.a >= 1) return foreground;
  const a = foreground.a;
  return {
    r: foreground.r * a + background.r * (1 - a),
    g: foreground.g * a + background.g * (1 - a),
    b: foreground.b * a + background.b * (1 - a),
    a: 1,
  };
}

function channel(value: number): number {
  const normalized = value / 255;
  return normalized <= 0.04045 ? normalized / 12.92 : Math.pow((normalized + 0.055) / 1.055, 2.4);
}

function luminance(color: Rgba): number {
  return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
}

function contrast(foreground: Rgba, background: Rgba): number {
  const a = luminance(foreground);
  const b = luminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

const root = readBlock(":root");
const dark = readBlock(".dark");
const DARK_PRESET_IDS = new Set(["espresso", "obsidian", "wellness", "velvet", "smarthome"]);

function paletteFor(presetId: string): Record<string, string> {
  const isDark = presetId === "mono-dark" || DARK_PRESET_IDS.has(presetId);
  const tokens: Record<string, string> = { ...root, ...(isDark ? dark : {}) };
  if (presetId === "mono-dark") {
    Object.assign(tokens, readBlock(':root.dark[data-preset="mono"]'));
  } else if (presetId !== "crimson" && presetId !== "espresso") {
    Object.assign(tokens, readBlock(`:root[data-preset="${presetId}"]`));
  }
  return tokens;
}

function alphaTokens(presetId: string) {
  const tokens = paletteFor(presetId);
  const get = (name: string): Rgba => parseColor(tokens[name]!);
  const canvas = get("--canvas");
  const surface = composite(get("--surface"), canvas);
  const surface2 = composite(get("--surface-2"), canvas);
  const accentSoft = composite(get("--accent-soft"), surface);
  const successSoft = composite(get("--success-soft"), surface);
  const warningSoft = composite(get("--warning-soft"), surface);
  const dangerSoft = composite(get("--danger-soft"), surface);
  return {
    canvas,
    surface,
    surface2,
    accent: get("--accent"),
    accentStrong: get("--accent-strong"),
    accentInk: get("--accent-ink"),
    accentSoft,
    ink: get("--ink"),
    inkSoft: get("--ink-soft"),
    muted: get("--muted"),
    success: get("--success"),
    successSoft,
    warning: get("--warning"),
    warningSoft,
    danger: get("--danger"),
    dangerSoft,
  };
}

test("theme presets are unique, bilingual and curated into core + experimental", () => {
  assert.equal(THEME_PRESETS.length, 9);
  assert.equal(new Set(THEME_PRESETS.map((preset) => preset.id)).size, 9);
  assert.equal(PRIMARY_THEME_PRESETS.length, 3);
  for (const preset of THEME_PRESETS) {
    assert.ok(preset.label.length > 0, `${preset.id} needs a Vietnamese label`);
    assert.ok(preset.labelEn.length > 0, `${preset.id} needs an English label`);
    assert.equal(getThemePreset(preset.id)?.id, preset.id);
    assert.match(preset.bg, /^#[0-9a-f]{6}$/i);
    assert.match(preset.accent, /^#[0-9a-f]{6}$/i);
  }
});

for (const preset of [...THEME_PRESETS, { id: "mono-dark" }]) {
  test(`${preset.id} preset keeps readable text and action contrast`, () => {
    const colors = alphaTokens(preset.id);
    const checks: Array<[string, Rgba, Rgba]> = [
      ["ink on surface", colors.ink, colors.surface],
      ["ink-soft on surface", colors.inkSoft, colors.surface],
      ["muted on surface", colors.muted, colors.surface],
      ["muted on surface-2", colors.muted, colors.surface2],
      ["accent on surface", colors.accent, colors.surface],
      ["accent-ink on accent", colors.accentInk, colors.accent],
      ["accent on accent-soft", colors.accent, colors.accentSoft],
      ["success on success-soft", colors.success, colors.successSoft],
      ["warning on warning-soft", colors.warning, colors.warningSoft],
      ["danger on danger-soft", colors.danger, colors.dangerSoft],
    ];
    if (preset.id !== "matcha") {
      // Matcha uses an art-directed full-viewport video behind translucent cards;
      // all content surfaces are the light glass card tokens checked above.
      checks.push(["ink on canvas", colors.ink, colors.canvas]);
    }
    for (const [label, foreground, background] of checks) {
      const ratio = contrast(foreground, background);
      assert.ok(
        ratio >= 4.5,
        `${preset.id}: ${label} contrast ${ratio.toFixed(2)} is below 4.5:1`,
      );
    }
  });
}

test("custom accent overrides keep button text readable in light and dark", () => {
  for (const accentId of ["ruby", "emerald", "sapphire", "amethyst", "amber"]) {
    const light = readBlock(`:root[data-accent="${accentId}"]`);
    assert.ok(light["--accent"] && light["--accent-strong"], `${accentId} light tokens`);
    assert.ok(light["--accent-strong"], `${accentId} needs its own hover token`);
    const lightContrast = contrast(parseColor(light["--accent-strong"]!), {
      r: 255,
      g: 255,
      b: 255,
      a: 1,
    });
    assert.ok(
      lightContrast >= 4.5,
      `${accentId}: white button text on accent hover ${lightContrast.toFixed(2)} is below 4.5:1`,
    );
    const darkBlock = readBlock(`:root.dark[data-accent="${accentId}"]`);
    const darkInk = parseColor(dark["--accent-ink"]!);
    const darkContrast = contrast(parseColor(darkBlock["--accent"]!), darkInk);
    assert.ok(
      darkContrast >= 4.5,
      `${accentId}: dark accent button text ${darkContrast.toFixed(2)} is below 4.5:1`,
    );
  }
});

test("mobile dock exposes four primary destinations plus More, desktop keeps all grouped", () => {
  assert.deepEqual(
    mobilePrimaryNavItems.map((item) => item.href),
    ["/", "/tasks", "/focus", "/planner"],
  );
  assert.equal(mobileSecondaryNavItems.length, 6);
  assert.equal(navGroupsMeta.length, 3);
  const grouped = navGroupsMeta.flatMap((group) => itemsInNavGroup(group.id).map((item) => item.href));
  assert.equal(grouped.length, navItems.length);
  assert.deepEqual([...grouped].sort(), navItems.map((item) => item.href).sort());
  const dashboard = navItems.find((item) => item.href === "/")!;
  assert.equal(isNavActive(dashboard, "/"), true);
  assert.equal(isNavActive(dashboard, "/tasks"), false);
  assert.equal(isNavActive(navItems.find((item) => item.href === "/discover")!, "/discover/replay"), true);
});

test("label-xs utility meets the 12px caption floor", () => {
  const utility = css.match(/@utility label-xs\s*\{([^}]*)\}/);
  assert.ok(utility, "label-xs utility missing");
  const size = utility[1]!.match(/font-size:\s*([\d.]+)px/);
  assert.ok(size && Number(size[1]) >= 12, "label-xs should not render below 12px");
});
