(() => {
  let enabled = false,
    last = "",
    timer;
  const send = (payload) =>
    chrome.runtime
      .sendMessage({ type: "island-media", payload })
      .catch(() => {});
  function read(force = false) {
    if (!enabled) return;
    const el = document.querySelector("video, audio");
    const meta = navigator.mediaSession?.metadata;
    const playing = el
      ? !el.paused && !el.ended
      : navigator.mediaSession?.playbackState === "playing";
    if (!playing && !last) return;
    const title = (
      meta?.title || document.title.replace(/ - YouTube( Music)?$/, "")
    ).slice(0, 160);
    const payload = {
      title,
      artist: (meta?.artist || "").slice(0, 100),
      playing,
      duration: Number.isFinite(el?.duration) ? el.duration : 0,
      position: el?.currentTime || 0,
      volume: el ? el.volume : null,
      artwork: meta?.artwork?.[0]?.src || "",
      source: location.hostname,
    };
    const key = JSON.stringify({ ...payload, position: 0 });
    if (force || key !== last) {
      last = key;
      send(payload);
    }
  }
  function toggle(value) {
    enabled = !!value;
    clearInterval(timer);
    last = "";
    if (enabled) {
      read();
      timer = setInterval(() => read(), 2500);
    }
  }
  chrome.storage.local.get("islandMusic").then((v) => toggle(v.islandMusic));
  chrome.storage.onChanged.addListener((c) => {
    if (c.islandMusic) toggle(c.islandMusic.newValue);
  });
  for (const event of ["playing", "pause", "seeked", "volumechange", "ended"])
    document.addEventListener(event, () => read(event === "seeked"), true);
  chrome.runtime.onMessage.addListener((m) => {
    if (!enabled || m.type !== "island-command") return;
    const el = document.querySelector("video, audio");
    if (m.command === "read") return read(true);
    if (m.command === "toggle") {
      if (el) {
        if (el.paused) void el.play().catch(() => {});
        else el.pause();
      } else
        document
          .querySelector('[data-testid="control-button-playpause"]')
          ?.click();
    }
    if (m.command === "next")
      document
        .querySelector(
          '.ytp-next-button,.next-button,[data-testid="control-button-skip-forward"]',
        )
        ?.click();
    if (m.command === "prev")
      document
        .querySelector(
          '.ytp-prev-button,.previous-button,[data-testid="control-button-skip-back"]',
        )
        ?.click();
    if (el && Number.isFinite(m.value)) {
      if (m.command === "volume") el.volume = Math.min(1, Math.max(0, m.value));
      if (m.command === "seek" && Number.isFinite(el.duration))
        el.currentTime = Math.max(0, Math.min(el.duration, m.value));
    }
  });
})();
