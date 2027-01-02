import type { CompanionPrefs } from "@/lib/domain/companion";

// Only known UI keys may travel through the portable JSON backup in either direction.
const portableSettings = new Set([
  "theme", "preset", "accent", "density", "font", "radius", "texture", "contrast", "motion",
  "text-size", "compact-window", "sidebar-collapsed", "auto-sunset", "quick-focus-collapsed",
  "zen-view", "chime-muted", "ambient-volume", "ambient-preset", "preferred-minutes", "preferred-sound",
].map(key => "focusgate-" + key).concat([
  "focusgate:glass-v1", "focusgate:island:v1", "focusgate:sound-favs",
  "focusgate:dashboard-hidden", "focusgate:day-pulse-tab",
]));

export function canBackupSetting(key: string) {
  return portableSettings.has(key);
}

export function chatContext(
  prefs: Pick<CompanionPrefs, "sync"> | undefined,
  privateMode: boolean,
  conversationId?: string,
  selectedTaskId?: string,
) {
  return {
    privateMode,
    ...(!privateMode && prefs?.sync && conversationId ? { conversationId } : {}),
    ...(selectedTaskId ? { selectedTaskId } : {}),
  };
}

export function allowReminder(
  prefs: Pick<CompanionPrefs, "disabled" | "quietStart" | "quietEnd"> | undefined,
  hour: number,
  active: boolean,
  privateMode: boolean,
) {
  if (!prefs || active || privateMode || prefs.disabled.includes("mascot")) return false;
  const { quietStart: start, quietEnd: end } = prefs;
  return start === end || (start < end ? hour < start || hour >= end : hour >= end && hour < start);
}
