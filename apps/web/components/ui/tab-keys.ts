import type { KeyboardEvent } from "react";

/**
 * WAI-ARIA APG Tabs keyboard support: ArrowLeft / ArrowRight wrap around,
 * Home / End jump to the first / last tab. Focus moves and the target tab is
 * activated, so tab panels that render instantly stay in sync.
 *
 * Usage: put `onKeyDown={handleTabListKeyDown}` on every button with
 * `role="tab"` inside a `role="tablist"` container.
 */
export function handleTabListKeyDown(event: KeyboardEvent<HTMLButtonElement>): void {
  const { key } = event;
  if (key !== "ArrowRight" && key !== "ArrowLeft" && key !== "Home" && key !== "End") return;

  const list = event.currentTarget.closest('[role="tablist"]');
  if (!list) return;
  const tabs = Array.from(list.querySelectorAll<HTMLButtonElement>('[role="tab"]')).filter(
    (tab) => !tab.disabled,
  );
  const currentIndex = tabs.indexOf(event.currentTarget);
  if (currentIndex < 0 || tabs.length === 0) return;

  let nextIndex = currentIndex;
  if (key === "ArrowRight") nextIndex = (currentIndex + 1) % tabs.length;
  else if (key === "ArrowLeft") nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
  else if (key === "Home") nextIndex = 0;
  else nextIndex = tabs.length - 1;

  event.preventDefault();
  const target = tabs[nextIndex];
  target?.focus();
  target?.click();
}
