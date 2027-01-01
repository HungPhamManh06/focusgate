(() => {
  function enabled() {
    try {
      return (
        JSON.parse(localStorage.getItem("focusgate:island:v1") || "{}")
          .external === true
      );
    } catch {
      return false;
    }
  }
  chrome.runtime.onMessage.addListener((m) => {
    if (enabled() && m.type === "island-update")
      window.postMessage(
        { type: "fg-media-state", payload: m.payload },
        location.origin,
      );
  });
  window.addEventListener("message", (event) => {
    if (
      !enabled() ||
      event.source !== window ||
      event.origin !== location.origin ||
      event.data?.type !== "fg-media-control"
    )
      return;
    chrome.runtime
      .sendMessage({
        type: "island-media",
        command: event.data.command,
        value: event.data.value,
      })
      .catch(() => {});
  });
})();
