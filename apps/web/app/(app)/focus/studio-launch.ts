const key = "focusgate:open-studio-after-start";

// Keep the intent across the server action's workspace revalidation.
export function requestStudioLaunch() {
  try { sessionStorage.setItem(key, String(Date.now())); } catch {}
}

export function clearStudioLaunch() {
  try { sessionStorage.removeItem(key); } catch {}
}

export function consumeStudioLaunch() {
  try {
    const value = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    const age = Date.now() - Number(value);
    return !!value && age >= 0 && age < 60_000;
  } catch { return false; }
}
