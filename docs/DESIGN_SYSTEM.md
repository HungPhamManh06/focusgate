# FocusGate Design System

Modern Productivity SaaS: quiet canvas, editorial type, one decisive accent, and
dense-but-breathable data. The interface should feel like a well-made tool, not a
dashboard template.

Source of truth: `apps/web/app/globals.css` (tokens, presets, utilities),
`apps/web/lib/theme-presets.ts` (theme catalog) and `apps/web/components/ui/*`
(primitives). All screens compose these primitives; no screen invents its own
button, input, badge or surface. `apps/web/tests/ui-design-system.test.ts` guards
the contrast ratios, preset catalog, 12 px label floor and mobile navigation
contract.

## 1. Principles

1. **One gate, one action.** Every screen has a primary next step. Secondary
   actions are outlined or ghosted.
2. **Calm over colour.** Warm paper canvas, white cards, near-black ink. The
   community accent is reserved for action and focus, never decoration.
3. **Editorial hierarchy.** Newsreader carries page titles and large numbers.
   Inter carries everything operational.
4. **Numbers are honest.** Money-like figures use tabular numerals; reward state
   always shows source, expiry and remaining minutes.
5. **Quiet motion.** `--motion-fast` 120 ms for feedback, `--motion-base` 200 ms
   for panels, up to 700 ms for progress transitions. No looping decoration
   except the live-focus pulse, and everything honours `prefers-reduced-motion`.
6. **Glanceable by default.** Dashboard secondary widgets are marked
   `data-zen-hide="true"` and disappear in Compact (Zen) view, leaving the gate,
   today's mission, wallet and next move.

## 2. Colour tokens

Defined as CSS custom properties in `:root` / `.dark`, exposed to Tailwind via
`@theme inline`. The default light theme is **Warm Paper & Crimson**; the
default dark theme is **Soft Leaf Night**.

| Token | Light | Dark | Use |
|---|---|---|---|
| `canvas` | `#f4efee` | `#060a07` | App background |
| `surface` | `#ffffff` | `rgba(12, 20, 14, 0.70)` | Cards, inputs, sidebar |
| `surface-2` | `#faf7f6` | `rgba(20, 34, 24, 0.58)` | Inset panels, hover fills |
| `ink` | `#181213` | `#f1faf3` | Primary text, primary button |
| `ink-soft` | `#3f3335` | `#d5ebd9` | Secondary text |
| `muted` | `#625355` | `#9ab8a1` | Meta text, labels |
| `line` | `#e5dada` | `rgba(134, 239, 172, 0.16)` | Borders, dividers, tracks |
| `accent` | `#b91c1c` | `#86efac` | Primary action, focus, links |
| `accent-strong` | `#991b1b` | `#4ade80` | Accent hover / pressed |
| `accent-soft` | `#fdeaea` | `rgba(134, 239, 172, 0.16)` | Selected nav, tinted callouts |
| `accent-ink` | `#ffffff` | `#062011` | Text/icons drawn on `accent` |
| `success` | `#0d7a58` | `#4ade80` | Valid focus, completed, earned |
| `success-soft` | `#e2f3ec` | `rgba(74, 222, 128, 0.16)` | Success fills |
| `warning` | `#9a5b08` | `#e2b857` | Draft, below-minimum, expiring |
| `warning-soft` | `#fbf0de` | `rgba(226, 184, 87, 0.16)` | Warning fills |
| `danger` | `#b91c1c` | `#fb7185` | Destructive actions, errors |
| `danger-soft` | `#fbe9e7` | `rgba(251, 113, 133, 0.16)` | Error fills |

Rules:

- Body text is `ink`; supporting copy uses `ink-soft`; `muted` is only for
  secondary meta. Every text/surface pair above is contrast-tested ≥ 4.5:1.
- Text and icons on an accent fill use `accent-ink`, never hard-coded white.
  Every preset defines `accent-ink`; dark presets set a dark ink because their
  accents are light.
- Never place `accent` text on `accent`; use `accent-soft` surfaces.
- `::selection` uses `accent` + `accent-ink`.

### Theme presets

`apps/web/lib/theme-presets.ts` is the single catalog (`THEME_PRESETS`):

| Preset | Name (VI / EN) | Mode | Tier |
|---|---|---|---|
| `crimson` | Giấy Ấm & Đỏ / Warm Paper & Crimson | light | Core |
| `espresso` | Xanh Lá Nhạt Đêm / Soft Leaf Night | dark | Core |
| `nordic` | Bắc Âu Tối Giản / Nordic Slate | light | Core |
| `obsidian` | Đen Thuần OLED / Midnight OLED | dark | Experimental |
| `matcha` | Trà Đạo Kyoto / Kyoto Matcha | light glass over video | Experimental |
| `wellness` | Kính Mờ Liquid / Liquid Glass | dark glass | Experimental |
| `velvet` | Khiên Đêm Nhung / Velvet Shield | dark glass | Experimental |
| `smarthome` | Kính Khói VisionOS / VisionOS Glass | dark glass | Experimental |

- Core presets are surfaced directly (sidebar quick dots, top of the
  `ThemeToggle` menu, mobile More sheet); all eight remain available under
  “Experimental”. Applying a preset writes `focusgate-preset` /
  `focusgate-theme`, toggles `.dark`, sets `data-preset` on `<html>` and emits
  `focusgate:preset-change` so every switcher stays in sync.
- Presets may restyle surfaces, shadows and glass, but must keep their
  foreground/background token pairs at AA contrast (covered by the test).
- Orthogonal preferences: `data-accent` (`ruby`, `emerald`, `sapphire`,
  `amethyst`, `amber` — each with light and dark `accent-strong`),
  `data-radius="sharp"`, `data-texture="dots|paper|…"`.

## 3. Typography

- UI / body: **Inter Variable**, feature settings `cv11`, `ss01`, tabular
  numerals, base line-height 1.5.
- Display: **Newsreader Variable** 400. Used only for page titles, hero headings
  and large metric values.
- Both are self-hosted via Fontsource; no runtime font requests.

| Role | Family | Size / line-height | Notes |
|---|---|---|---|
| Display XL | Newsreader | 38 → 46 px / 1.02 | Page titles |
| Display L | Newsreader | 34–36 px / 1 | Section heroes, metric cards |
| Display metric | Newsreader | 46–60 px / 0.95 | Wallet and timer numbers |
| Card title | Inter | 15 px / 1.3 | Semibold, `-0.01em` |
| Body | Inter | 13.5 px / 1.5–1.6 | Default reading size |
| Small | Inter | 12–13 px / 1.45 | Helper copy, meta |
| `label-xs` | Inter | 12 px / 1.35 | Uppercase, `0.1em`, 600 |
| Micro / badges | Inter | 11 px floor | Never below 11 px (`--type-caption: 12px`) |

- `label-xs` is the eyebrow utility and is pinned at 12 px.
- Do not introduce arbitrary `text-[9px]` / `text-[10px]` sizes; the whole app
  was swept to an 11 px minimum, with 12 px as the normal caption size.
- Never use Newsreader for body copy or buttons.

## 4. Spacing, radius, elevation

- Base unit: **4 px**. Common steps: 8, 12, 16, 20, 24, 32, 40, 48.
- Page frame: `max-width: 1180px`; padding 20 px mobile, 32 px from `sm`;
  vertical padding 32–40 px.
- Section rhythm: 16 px between related cards, 24–32 px between sections.
- Radii: inputs/buttons 12 px (controls are pills at full height); cards
  `--radius-card: 20px`; dialogs 22–28 px; badges and progress tracks 999 px.
- Elevation: `shadow-card` for resting cards, `shadow-lift` for dialogs and
  toasts, plus a glass inset highlight on translucent presets. Borders carry
  most separation; shadows stay subtle.

## 5. Components

### Buttons (`components/ui/button.tsx`)

| Variant | Surface | Text | Use |
|---|---|---|---|
| `primary` | `ink` | `canvas` | Default transactional action |
| `accent` | `accent` | `accent-ink` | Main CTA / start focus / claim |
| `outline` | `surface` + `line` | `ink` | Secondary action |
| `ghost` | transparent | `ink-soft` | Tertiary / cancel |
| `subtle` | `accent-soft` | `accent` | Inline emphasis |
| `danger` | `danger-soft` | `danger` | Delete / reversible destructive |

Sizes: `sm` 36 px, `md` 40 px, `lg` 48 px, `icon` 40 px square. Under
`@media (pointer: coarse)` every size grows to a ≥ 44 px hit target
(`pointer-coarse:h-11`). All buttons have pill radii, a visible `:focus-visible`
ring using `accent`, and disable with 45% opacity plus a spinner when pending.
Icon-only controls always carry `aria-label`.

### Cards

`surface-card` = surface + 1 px line + 20 px radius + `shadow-card`. Use
`CardHeader` / `CardContent` / `CardFooter` for rhythm. Cards never nest inside
other cards except tinted inset blocks with `surface-2`. Decorative icons are
Lucide with `aria-hidden="true"`; emoji are not used as UI chrome.

### Inputs

Height 44 px, 12 px radius, 1 px `line`, `surface` background, accent focus
ring. Labels are 12 px medium; hints are 12 px muted. On viewports below 768 px
inputs/selects/textareas render at **16 px** to prevent iOS focus zoom. Selects
use the same shell with a chevron; textareas share the field styles and resize
vertically.

### Badges

Pill, 11 px, 600. Tones: neutral, accent, success, warning, danger, outline.
Domain mapping: Must-do = accent, Should-do = neutral, Bonus = warning, Draft =
warning, Confirmed = accent, Active = success with dot, Completed = neutral.

### Progress

- Linear: 6 px track, rounded, `accent` / `success` / `warning` / `ink`.
- Ring: SVG, 7–9 px stroke, used for daily gate progress and the live focus timer.
- Values are clamped 0–100 and exposed with `role="progressbar"`.

### Stat cards

`label-xs` label, 34 px display value, 12 px hint, optional 28 px tinted icon.
Three across on the Dashboard Daily Overview (`Focus Today`, `Open Tasks`,
`Plan Progress` — avoiding duplicate `Unlocked Time` metrics that already live
in the Sidebar and Reward Wallet card); four across at `xl` on analytical
screens such as Statistics.

### Domain composition components (`components/domain/*`)

- `DailyMissionCard`: Centerpiece of the Dashboard (~66% desktop width).
  Visualizes the five-stage FocusGate journey
  (`Plan → Commit → Focus → Complete → Unlock`) with live progress, verified
  focus coverage, committed task checklist, and a single state-appropriate
  primary CTA.
- `RewardWalletCard`: Companion card (~34% desktop width) showing authoritative
  `availableMinutes`, a three-part ledger breakdown (`Earned`, `Spent`,
  `Expired`), next grant expiration timestamp, and a link to wallet history.
- `NextMoveCard`: Recommends the single highest-leverage open task with a clear
  rationale and non-duplicate navigation action.
- `GateBuddy`, `GameLoopHub`, `GuardIntegrityCard`, `MoodRecoveryHub` and friends
  are secondary dashboard widgets marked `data-zen-hide="true"`.

### Empty, loading and error states

- `EmptyState`: dashed border, 44 px accent-tinted icon, title, one-sentence
  explanation, optional primary action.
- `PageSkeleton`: page-shaped shimmer used by every route `loading.tsx`.
- `app/(app)/error.tsx`: client error boundary with retry and dashboard escape.
- Toasts: bottom-right desktop / above mobile nav; success, error and info; max
  three, auto-dismiss 4.8 s.

### Navigation

Config lives in `components/shell/nav-items.ts` (groups, labels, shortcuts,
`mobilePrimary` flag).

- **Desktop (≥ `lg`)**: 250 px sticky sidebar. Three grouped sections —
  *Workspace* (Dashboard, Tasks, Planner, Focus), *Rewards & stats* (Wallet,
  Rank, Statistics), *Discover* (Discover, Chill Lounge) — plus *System*
  (Devices, Settings). Includes the live unlocked-time card, user identity with
  rank frame, core theme quick dots (with an indicator that experimental themes
  exist in the palette menu) and collapse toggle.
- **Mobile top bar (< `lg`)**: 64 px sticky bar with only the FocusGate logo,
  the quick-command search trigger, and the avatar/rank link. Balance, theme,
  Explore shortcuts and duplicate launchers were removed to reduce clutter;
  those live in the dock, More sheet or dashboard.
- **Mobile bottom dock (< `lg`)**: 5 slots — **Today** (`/`), **Tasks**
  (`/tasks`), **Focus** (`/focus`), **Discover** (`/discover`) and **More**.
  All slots are ≥ 56 px tall with 12 px labels. **More** opens an accessible
  bottom sheet (`DialogShell`) with Planner, Wallet, Rank, Chill Lounge,
  Statistics, Devices, Settings and all eight theme presets. Safe-area padding
  is respected and content bottom padding leaves room for the dock.
- Every icon-only link/button has an `aria-label`; the current route uses
  `aria-current="page"`.
- On desktop the sidebar shows shortcut hints (`G D`, `G T`, …); keyboard
  shortcuts live in `shell/keyboard-shortcuts.tsx`.

### Compact (Zen) view

`shell/zen-view-toggle.tsx` is a visible labelled control in the Dashboard
header (icon + text, not an unlabeled glyph). Toggling it (or pressing
`Shift+Z`) sets `data-zen-mode="true"` on `<html>`, persisted in
`focusgate-zen-view`. CSS hides every `[data-zen-hide="true"]` section with
`display: none !important`. Essential sections (Daily Mission, wallet/next move,
activity) stay visible; Dashboard Bento customisation remains functional.

### Dialogs and overlays

`components/ui/dialog-shell.tsx` is the shared primitive:

- Portals to `document.body`, renders `role="dialog"` + `aria-modal="true"`
  with `aria-label` or `aria-labelledby`.
- Traps Tab/Shift+Tab, focuses the preferred/initial control, restores focus to
  the trigger on close, closes on Escape and backdrop click, and locks body
  scroll with nested-dialog reference counting.
- `useDialogA11y` provides the same behaviour for custom overlay shells.
- Bottom sheet on mobile (`items-end`, rounded top, `max-h-[85dvh]`), centred
  card from `sm`; max width 560 px for forms. Overlay is `ink/50` with light
  blur. Errors render inline above fields.
- Migrated overlays: onboarding tour, evening wrap-up, session debrief, loot
  crate, task inspector, activity bell drawer, AI assistant drawer, brain-dump
  drawer; `ConfirmDialog` retains its own accessible implementation.

## 6. Responsive breakpoints

| Name | Width | Behaviour |
|---|---|---|
| base | 0–639 | Single column, mobile top/bottom nav, bottom-sheet dialog, 16 px inputs |
| `sm` | ≥ 640 | Two-column stat grids, two-up forms, centred dialog |
| `lg` | ≥ 1024 | Sidebar appears, two/three-column screen grids, sticky aside |
| `xl` | ≥ 1280 | Four stat cards per row, full content width |

The page frame is fluid below 1180 px. Charts scroll horizontally only when the
period is 90 days; cards never force horizontal page scroll.
`prefers-reduced-transparency: reduce` removes backdrop blur; `(pointer: coarse)` reduces blur
work and adds `touch-action: manipulation` to interactive controls.

## 7. Screen compositions

| Screen | Primary block | Supporting blocks |
|---|---|---|
| Dashboard | `DailyMissionCard` (5-stage journey + single primary CTA) | Daily Overview stats, `RewardWalletCard`, `NextMoveCard`, Due soon, Recent focus; secondary widgets hidden in Zen view |
| Tasks | Grouped must-do / should-do / bonus list | Counts, status tabs, type filters, search |
| Planner | Plan tasks + gate lifecycle stepper | Gate summary, backlog add, event history |
| Focus | Live timer or session starter | Today's focus stats, plan coverage, session log |
| Wallet | Available balance + active grants | Earned/spent stats, spend form, ledger, usage |
| Statistics | Focus rhythm chart | Period selector, 4 stats, consistency, entertainment, daily table |

Every data screen implements: loading (route skeleton), empty (filtered or
zero-state with an action), error (shared boundary) and populated states.

## 8. Motion

- `--motion-fast: 120ms`, `--motion-base: 200ms`, `--motion-ease:
  cubic-bezier(0.22, 1, 0.36, 1)`.
- Progress width and ring: 500–700 ms ease-out.
- Live focus dot: the only infinite animation.
- Shared enter animations (`fg-animate-in`, `fg-animate-panel`) and the
  reduced-motion kill switch live in `globals.css`. Backdrop videos pause and
  transitions are removed under `prefers-reduced-motion: reduce`.
- Page navigation uses native View Transitions where supported
  (`@view-transition`) with no custom choreography.

## 9. Accessibility

- Semantic landmarks (`aside`, `header`, `main`, `nav`), one `h1` per page, a
  skip-to-content link on every app page.
- Visible `:focus-visible` ring using `accent`; `scroll-margin-top/bottom` on
  focusable elements keeps them clear of the sticky header and mobile dock
  (WCAG 2.2 2.4.11).
- Icon-only controls always carry `aria-label`; icon buttons without text use
  `aria-hidden="true"` on the glyph. Toggle states expose `aria-pressed` /
  `aria-checked`; dialogs expose modal semantics; progress uses
  `role="progressbar"`.
- Colour is never the only signal: badges pair tone with text; focus validity has
  a label; errors include text.
- Contrast: all text/token pairs tested at ≥ 4.5:1 across the 8 presets and 5
  custom accents (`tests/ui-design-system.test.ts`). `muted` is reserved for
  secondary meta.
- Touch: coarse-pointer hit targets ≥ 44 px; mobile inputs 16 px to avoid iOS
  zoom; safe-area insets on the dock and sheets.
- Copy is bilingual (VI default, EN toggle) via `LanguageProvider` / settings;
  Android onboarding mirrors this with an in-flow language toggle while keeping
  English defaults for existing tests.

## 10. File map

```
apps/web/app/globals.css              tokens, presets, themes, motion/reduced-motion,
                                      coarse-pointer and reduced-transparency rules
apps/web/lib/theme-presets.ts         preset catalog + apply/read helpers
apps/web/components/ui/               button, card, input, badge, progress,
                                      stat-card, empty-state, skeleton, toast,
                                      dialog-shell, action-button, page-header,
                                      logo, theme-toggle
apps/web/components/shell/            sidebar, mobile nav + More sheet, nav config,
                                      zen view toggle, command palette, drawers
apps/web/components/domain/           domain cards, overlays, GateBuddy, rank,
                                      discover and relax features
apps/web/components/charts/           bar chart, tiny bars
apps/web/app/(app)/                   workspace screens + loading/error states
apps/web/tests/ui-design-system.test.ts  contrast, presets, label floor, nav contract
```
