(() => {
  const hosts = [
    "https://focusgate-blue.vercel.app",
    "http://localhost:3100",
    "http://localhost:3000",
  ];
  const sources = [
    "https://www.youtube.com",
    "https://music.youtube.com",
    "https://open.spotify.com",
  ];
  async function publish(payload) {
    const tabs = (await chrome.tabs.query({})).filter(
      (t) => t.url && hosts.includes(new URL(t.url).origin),
    );
    await Promise.all(
      tabs.map((t) =>
        chrome.tabs
          .sendMessage(t.id, { type: "island-update", payload })
          .catch(() => {}),
      ),
    );
  }
  async function clear(tabId) {
    const { islandTab } = await chrome.storage.session.get("islandTab");
    if (tabId !== undefined && islandTab !== tabId) return;
    await chrome.storage.session.remove("islandTab");
    await publish(null);
  }
  chrome.tabs.onRemoved.addListener((id) => void clear(id));
  chrome.tabs.onUpdated.addListener((id, change) => {
    if (change.url && !sources.includes(new URL(change.url).origin))
      void clear(id);
  });
  chrome.storage.onChanged.addListener((c) => {
    if (c.islandMusic && !c.islandMusic.newValue) void clear();
  });
  chrome.runtime.onMessage.addListener((msg, sender) => {
    if (msg.type !== "island-media" || !sender.tab || sender.frameId !== 0)
      return;
    void (async () => {
      if (!(await chrome.storage.local.get("islandMusic")).islandMusic) return;
      const { islandTab } = await chrome.storage.session.get("islandTab");
      if (sources.includes(sender.origin) && msg.payload) {
        if (!msg.payload.playing && islandTab !== sender.tab.id) return;
        await chrome.storage.session.set({ islandTab: sender.tab.id });
        await publish({ ...msg.payload, stamp: Date.now() });
      } else if (
        hosts.includes(sender.origin) &&
        islandTab !== undefined &&
        ["toggle", "next", "prev", "read", "volume", "seek"].includes(
          msg.command,
        )
      ) {
        await chrome.tabs
          .sendMessage(islandTab, {
            type: "island-command",
            command: msg.command,
            value: msg.value,
          })
          .catch(() => clear(islandTab));
      }
    })();
  });
})();
