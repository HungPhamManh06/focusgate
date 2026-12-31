const sceneColors: Record<string, string> = {
  dusk: "#ffc4bb", forest: "#bee68c", cyberpunk: "#e585ce", lofi: "#eca368",
  epic: "#f3cb70", fantasy: "#c49bef", pastel: "#8895f7",
};

export function studioAccent(accent: string, scene: string) {
  return /^#[0-9a-f]{6}$/i.test(accent) ? accent : sceneColors[scene] ?? "#8895f7";
}

let current: string | undefined;
const listeners = new Set<(color: string) => void>();

export function publishStudioAccent(color: string) {
  current = color;
  listeners.forEach(listener => listener(color));
}

export function subscribeStudioAccent(listener: (color: string) => void) {
  // The floating pill can open PiP before the Studio component mounts.
  if (!current) {
    try {
      current = studioAccent(JSON.parse(localStorage.getItem("studio:accent") ?? "null"),
        JSON.parse(localStorage.getItem("studio:scene") ?? "null"));
    } catch {
      current = studioAccent("auto", "pastel");
    }
  }
  listener(current);
  listeners.add(listener);
  return () => listeners.delete(listener);
}
