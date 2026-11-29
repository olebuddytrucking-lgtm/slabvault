// SlabVault extension — background service worker (Manifest V3)
// All network calls to the SlabVault app happen here, so content scripts never
// see the token and aren't subject to the host page's CORS rules.

const RECENT_MAX = 15;

async function getSettings() {
  const { baseUrl = "", token = "" } = await chrome.storage.local.get(["baseUrl", "token"]);
  return { baseUrl: baseUrl.replace(/\/+$/, ""), token };
}

async function api(path, { method = "GET", body } = {}) {
  const { baseUrl, token } = await getSettings();
  if (!baseUrl || !token) {
    return { ok: false, status: 0, data: { error: "Not connected. Click the SlabVault toolbar icon and add your App URL and token." } };
  }
  let res;
  try {
    res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    return { ok: false, status: 0, data: { error: `Can't reach ${baseUrl} (${err && err.message ? err.message : "network error"}).` } };
  }
  let data;
  try {
    data = await res.json();
  } catch {
    data = { error: `Unexpected response (${res.status}).` };
  }
  return { ok: res.ok, status: res.status, data };
}

async function rememberImport(entry) {
  const { recent = [] } = await chrome.storage.local.get("recent");
  const next = [entry, ...recent.filter((r) => r.certNumber !== entry.certNumber)].slice(0, RECENT_MAX);
  await chrome.storage.local.set({ recent: next });
}

async function handle(message) {
  switch (message && message.type) {
    case "ping":
      return api("/api/extension/import");

    case "import": {
      const result = await api("/api/extension/import", { method: "POST", body: message.payload });
      if (result.ok && result.data && result.data.ok) {
        const d = result.data;
        await rememberImport({
          certNumber: d.certNumber,
          title: d.title,
          vault: message.payload.vaultLocation,
          marketValue: d.marketValue,
          netPayout: d.net ? d.net.netPayout : null,
          alreadyOwned: Boolean(d.alreadyOwned),
          at: new Date().toISOString(),
        });
        chrome.action.setBadgeBackgroundColor({ color: "#10b981" });
        chrome.action.setBadgeText({ text: "✓" });
        setTimeout(() => chrome.action.setBadgeText({ text: "" }), 4000);
      }
      return result;
    }

    case "check":
      return api("/api/extension/check", { method: "POST", body: message.payload });

    case "settings":
      return { ok: true, data: await getSettings() };

    default:
      return { ok: false, status: 400, data: { error: "Unknown message" } };
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  handle(message).then(sendResponse, (err) => sendResponse({ ok: false, status: 0, data: { error: String(err) } }));
  return true; // keep the channel open for the async response
});

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  if (reason === "install") {
    const { baseUrl } = await chrome.storage.local.get("baseUrl");
    if (!baseUrl) chrome.action.openPopup?.().catch(() => {});
  }
});
