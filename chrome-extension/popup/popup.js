// SlabVault extension — popup
const $ = (id) => document.getElementById(id);
const usd = (n) => (typeof n === "number" ? n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }) : "—");
const VAULT_LABELS = { psa_vault: "PSA Vault", courtyard: "Courtyard", ebay_vault: "eBay Vault", fanatics: "Fanatics", physical: "Safe" };
function showMsg(text, kind) {
  const el = $("msg");
  el.textContent = text;
  el.className = `msg ${kind}`;
  el.hidden = false;
}

function setStatus(connected, label) {
  const s = $("status");
  s.textContent = label || (connected ? "Connected" : "Not connected");
  s.className = `status ${connected ? "on" : "off"}`;
}

function normalizeUrl(raw) {
  const u = new URL(raw.trim());
  if (u.protocol !== "https:" && !(u.protocol === "http:" && u.hostname === "localhost")) throw new Error("App URL must start with https://");
  return u.origin;
}

/** Custom domains need an extra host permission (asked once, on Save). */
async function ensureHostPermission(origin) {
  const perm = { origins: [`${origin}/*`] };
  if (await chrome.permissions.contains(perm)) return true;
  return chrome.permissions.request(perm);
}

async function renderRecent() {
  const { recent = [] } = await chrome.storage.local.get("recent");
  const ul = $("recent");
  if (!recent.length) {
    ul.innerHTML = '<li class="empty">Nothing yet. Visit a psacard.com/cert page.</li>';
    return;
  }
  ul.innerHTML = "";
  for (const r of recent) {
    const li = document.createElement("li");
    const left = document.createElement("div");
    const t = document.createElement("div");
    t.className = "t";
    t.textContent = r.title || `PSA ${r.certNumber}`;
    const s = document.createElement("div");
    s.className = "s";
    s.textContent = `#${r.certNumber} · ${VAULT_LABELS[r.vault] || r.vault}${r.alreadyOwned ? " · already owned" : ""}`;
    left.append(t, s);
    const v = document.createElement("div");
    v.className = "v";
    v.textContent = r.netPayout != null ? `${usd(r.netPayout)} net` : usd(r.marketValue);
    li.append(left, v);
    ul.appendChild(li);
  }
}

async function test() {
  const res = await chrome.runtime.sendMessage({ type: "ping" });
  if (res && res.ok && res.data && res.data.ok) {
    setStatus(true, `${(res.data.tier || "free").replace(/^./, (c) => c.toUpperCase())} · ${res.data.slabCount} slabs`);
    return res;
  }
  setStatus(false, res && res.status === 401 ? "Bad token" : "Not connected");
  return res;
}

async function init() {
  const { baseUrl = "", token = "" } = await chrome.storage.local.get(["baseUrl", "token"]);
  $("baseUrl").value = baseUrl;
  $("token").value = token;
  $("openApp").href = baseUrl || "#";
  if (baseUrl && token) test();
  renderRecent();

  $("save").addEventListener("click", async () => {
    $("msg").hidden = true;
    let origin;
    try {
      origin = normalizeUrl($("baseUrl").value);
    } catch (e) {
      return showMsg(e.message || "Enter a valid App URL", "err");
    }
    const token = $("token").value.trim();
    if (!/^sv_[A-Za-z0-9_-]{20,}$/.test(token)) return showMsg("Token should start with sv_ — create one in SlabVault → Extension.", "err");
    if (!(await ensureHostPermission(origin))) return showMsg("Permission to reach your app's domain was declined.", "err");

    await chrome.storage.local.set({ baseUrl: origin, token });
    $("baseUrl").value = origin;
    $("openApp").href = origin;
    const res = await test();
    if (res && res.ok && res.data && res.data.ok) showMsg(`Connected as ${res.data.email || "your account"}.`, "ok");
    else showMsg((res && res.data && res.data.error) || "Couldn't connect.", "err");
  });

  $("disconnect").addEventListener("click", async () => {
    await chrome.storage.local.remove(["token"]);
    $("token").value = "";
    setStatus(false);
    showMsg("Token removed from this browser.", "ok");
  });
}

document.addEventListener("DOMContentLoaded", init);
