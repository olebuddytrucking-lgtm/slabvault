// SlabVault extension — content script
// • psacard.com/cert/*  → floating "+ Import to SlabVault" badge
// • ebay.com/itm/*      → "Check SlabVault Net Payout & Arbitrage" pill under Buy It Now
(() => {
  if (window.__slabvaultInjected) return;
  window.__slabvaultInjected = true;

  const VAULTS = [
    ["psa_vault", "PSA Vault"],
    ["courtyard", "Courtyard"],
    ["ebay_vault", "eBay Vault"],
    ["fanatics", "Fanatics Collect"],
    ["physical", "Physical Safe"],
  ];

  const usd = (n) =>
    typeof n === "number" && isFinite(n)
      ? n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 })
      : "—";
  const pct = (n) => (typeof n === "number" ? `${n > 0 ? "+" : ""}${n.toFixed(1)}%` : "—");
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const send = (msg) =>
    new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(msg, (res) => {
          if (chrome.runtime.lastError) resolve({ ok: false, data: { error: chrome.runtime.lastError.message } });
          else resolve(res || { ok: false, data: { error: "No response" } });
        });
      } catch (e) {
        resolve({ ok: false, data: { error: "Extension was reloaded — refresh this page." } });
      }
    });

  const STYLE = `
    :host { all: initial; }
    * { box-sizing: border-box; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif; }
    .card { background:#0f172a; color:#e2e8f0; border:1px solid #1e293b; border-radius:14px; box-shadow:0 20px 40px rgba(2,6,23,.45); font-size:13px; line-height:1.35; }
    .hdr { display:flex; align-items:center; justify-content:space-between; gap:8px; padding:10px 12px; border-bottom:1px solid #1e293b; }
    .brand { display:flex; align-items:center; gap:8px; font-weight:700; color:#f8fafc; }
    .dot { width:10px; height:10px; border-radius:3px; background:#10b981; box-shadow:0 0 10px #10b98199; }
    .muted { color:#94a3b8; font-size:12px; }
    .body { padding:12px; display:grid; gap:8px; }
    label { display:block; font-size:11px; color:#94a3b8; margin-bottom:3px; }
    select, input { width:100%; height:32px; border-radius:8px; border:1px solid #334155; background:#020617; color:#f1f5f9; padding:0 8px; font-size:13px; }
    .row { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
    button { cursor:pointer; border:0; border-radius:9px; height:34px; padding:0 12px; font-weight:600; font-size:13px; }
    .primary { background:#10b981; color:#022c22; } .primary:hover { background:#34d399; }
    .ghost { background:transparent; color:#94a3b8; height:24px; padding:0 6px; } .ghost:hover { color:#f8fafc; }
    button[disabled] { opacity:.55; cursor:default; }
    .pill { display:inline-flex; align-items:center; gap:8px; background:#0f172a; color:#ecfdf5; border:1px solid #10b98199; border-radius:999px; height:40px; padding:0 16px; font-weight:700; font-size:14px; box-shadow:0 6px 16px rgba(16,185,129,.25); }
    .pill:hover { background:#111c33; }
    .stats { display:grid; grid-template-columns:1fr 1fr; gap:6px; }
    .stat { background:#020617; border:1px solid #1e293b; border-radius:9px; padding:7px 8px; }
    .stat b { display:block; font-size:14px; color:#f8fafc; margin-top:2px; }
    .gain { color:#34d399 !important; } .loss { color:#fb7185 !important; } .amber { color:#fbbf24 !important; }
    .msg { padding:8px 10px; border-radius:9px; font-size:12px; }
    .err { background:#4c05191a; border:1px solid #f43f5e66; color:#fecdd3; }
    .ok { background:#0532221a; border:1px solid #10b98166; color:#a7f3d0; }
    .lock { background:#451a031a; border:1px solid #f59e0b66; color:#fde68a; }
    table { width:100%; border-collapse:collapse; font-size:12px; color:#cbd5e1; }
    td { padding:4px 0; border-bottom:1px solid #1e293b; color:#cbd5e1; font-size:12px; } td:last-child { text-align:right; font-variant-numeric:tabular-nums; }
    a { color:#38bdf8; text-decoration:none; } a:hover { text-decoration:underline; }
    .fixed { position:fixed; right:20px; bottom:20px; width:300px; z-index:2147483646; }
    .inline { margin:10px 0; max-width:420px; }
    .tiny { font-size:10px; color:#64748b; }
  `;

  function mount(hostEl) {
    const root = hostEl.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = STYLE;
    root.appendChild(style);
    const wrap = document.createElement("div");
    root.appendChild(wrap);
    return wrap;
  }

  async function appUrl() {
    const r = await send({ type: "settings" });
    return (r && r.data && r.data.baseUrl) || "";
  }

  function arbitrageHtml(a) {
    if (!a) return `<div class="msg">No positive arbitrage spread right now.</div>`;
    if (a.locked) return `<div class="msg lock">🔒 Arbitrage spreads are a Flipper feature.</div>`;
    if (a.active === false || !(a.netSpread > 0)) return `<div class="msg">No positive arbitrage spread right now.</div>`;
    return `<div class="msg ${a.qualifies ? "ok" : ""}">⚡ ${a.qualifies ? "Live spread" : "Small spread"}: <b class="gain">+${usd(a.netSpread)}</b> (${pct(a.roiPct)}) via ${esc(a.exitVia)} · ${esc(String(a.confidence).toUpperCase())}</div>`;
  }

  // ─── PSA cert pages ─────────────────────────────────────────────────────────
  function psaCertNumber() {
    const m = location.pathname.match(/\/cert\/(\d{6,10})/i);
    if (m) return m[1];
    const text = document.body ? document.body.innerText : "";
    const t = text.match(/Cert(?:ification)?\s*(?:Number|#)\s*:?\s*(\d{6,10})/i);
    return t ? t[1] : null;
  }

  function initPsa() {
    const cert = psaCertNumber();
    if (!cert) return;
    const host = document.createElement("div");
    host.id = "slabvault-psa-badge";
    document.documentElement.appendChild(host);
    const el = mount(host);
    let collapsed = false;

    const render = (resultHtml = "") => {
      el.innerHTML = `
        <div class="card fixed">
          <div class="hdr">
            <div class="brand"><span class="dot"></span>SlabVault</div>
            <div><span class="muted">PSA #${esc(cert)}</span><button class="ghost" data-act="toggle" title="Collapse">${collapsed ? "▴" : "▾"}</button></div>
          </div>
          ${collapsed ? "" : `
          <div class="body">
            <div class="row">
              <div><label>Vault</label><select data-f="vault">${VAULTS.map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}</select></div>
              <div><label>Cost basis ($)</label><input data-f="cost" type="number" min="0" step="0.01" placeholder="0.00" /></div>
            </div>
            <button class="primary" data-act="import">+ Import to SlabVault</button>
            <div data-f="result">${resultHtml}</div>
          </div>`}
        </div>`;
      el.querySelector('[data-act="toggle"]').onclick = () => {
        collapsed = !collapsed;
        render(resultHtml);
      };
      const btn = el.querySelector('[data-act="import"]');
      if (btn) btn.onclick = () => doImport(btn);
      chrome.storage.local.get(["lastVault"]).then(({ lastVault }) => {
        const sel = el.querySelector('[data-f="vault"]');
        if (sel && lastVault) sel.value = lastVault;
      });
    };

    async function doImport(btn) {
      const vault = el.querySelector('[data-f="vault"]').value;
      const costRaw = el.querySelector('[data-f="cost"]').value;
      chrome.storage.local.set({ lastVault: vault });
      btn.disabled = true;
      btn.textContent = "Importing…";
      const res = await send({
        type: "import",
        payload: { certNumber: cert, vaultLocation: vault, costBasis: costRaw === "" ? undefined : Number(costRaw), sourceUrl: location.href },
      });
      const base = await appUrl();
      if (!res.ok || !res.data || !res.data.ok) {
        render(`<div class="msg err">${esc((res.data && res.data.error) || "Import failed")}</div>`);
        return;
      }
      const d = res.data;
      const pnl = d.pnl ? `<b class="${d.pnl.amount >= 0 ? "gain" : "loss"}">${d.pnl.amount >= 0 ? "+" : ""}${usd(d.pnl.amount)}</b>` : `<b>—</b>`;
      render(`
        <div class="msg ok">${d.alreadyOwned ? "Already in your portfolio" : "Imported"}: ${esc(d.title)}</div>
        <div class="stats">
          <div class="stat"><span class="muted">Market value</span><b>${usd(d.marketValue)}</b></div>
          <div class="stat"><span class="muted">Net in ${esc(d.net ? d.net.vaultLabel : "vault")}</span><b class="amber">${usd(d.net ? d.net.netPayout : null)}</b></div>
          <div class="stat"><span class="muted">P&amp;L (net)</span>${pnl}</div>
          <div class="stat"><span class="muted">Best exit</span><b>${d.bestExit ? (d.bestExit.shouldMove ? `${esc(d.bestExit.vaultLabel)} <span class="gain">+${usd(d.bestExit.uplift)}</span>` : "Sell here") : "🔒 Pro"}</b></div>
        </div>
        ${arbitrageHtml(d.arbitrage)}
        ${base ? `<a href="${esc(base)}/" target="_blank" rel="noopener">Open SlabVault →</a>` : ""}
        <div class="tiny">Value source: ${esc(d.valueSource)}</div>`);
    }

    render();
  }

  // ─── eBay listing pages ─────────────────────────────────────────────────────
  function itemSpecifics() {
    const out = {};
    // Current eBay layout: label/value pairs inside .ux-layout-section-evo__col
    document.querySelectorAll(".ux-layout-section-evo__col, .ux-labels-values").forEach((col) => {
      const label = col.querySelector(".ux-labels-values__labels, .ux-labels-values__labels-content");
      const value = col.querySelector(".ux-labels-values__values, .ux-labels-values__values-content");
      if (label && value) out[label.innerText.replace(/:$/, "").trim().toLowerCase()] = value.innerText.trim();
    });
    // Older layouts: <dl><dt>Label</dt><dd>Value</dd>
    document.querySelectorAll("dl").forEach((dl) => {
      const dt = dl.querySelector("dt");
      const dd = dl.querySelector("dd");
      if (dt && dd) out[dt.innerText.replace(/:$/, "").trim().toLowerCase()] = dd.innerText.trim();
    });
    return out;
  }

  function parseMoney(text) {
    if (!text) return null;
    const m = String(text).replace(/,/g, "").match(/(\d+(?:\.\d{1,2})?)/);
    return m ? Number(m[1]) : null;
  }

  function parseEbay() {
    const titleEl = document.querySelector("h1.x-item-title__mainTitle, h1[data-testid='x-item-title'], h1");
    const title = (titleEl ? titleEl.innerText : document.title).trim();
    const specs = itemSpecifics();
    const bodyText = document.body ? document.body.innerText : "";

    const graderRaw = specs["professional grader"] || specs["grader"] || "";
    const fromSpecs = (graderRaw.match(/\b(PSA|BGS|SGC|CGC)\b/i) || [])[1];
    const fromTitle = (title.match(/\b(PSA|BGS|SGC|CGC)\s*(?:GEM\s*(?:MINT|MT)\s*)?\d{1,2}(?:\.5)?\b/i) || [])[1];
    const grader = (fromSpecs || fromTitle || "").toUpperCase() || null;

    let cert = specs["certification number"] || specs["cert number"] || specs["certification #"] || "";
    cert = (cert.match(/\d{6,10}/) || [])[0] || null;
    if (!cert) {
      const m = bodyText.match(/Certification\s*(?:Number|#)\s*:?\s*(\d{6,10})/i) || title.match(/\bcert(?:ification)?\s*#?\s*:?\s*(\d{7,10})\b/i);
      cert = m ? m[1] : null;
    }

    const metaPrice = document.querySelector('meta[itemprop="price"]');
    const priceEl = document.querySelector(".x-price-primary, [data-testid='x-price-primary'], #prcIsum");
    const price = parseMoney(metaPrice ? metaPrice.getAttribute("content") : priceEl ? priceEl.innerText : null);

    let shipping = 0;
    const shipText = (bodyText.match(/Shipping:\s*\n?\s*([^\n]+)/i) || [])[1] || "";
    if (shipText && !/free/i.test(shipText)) shipping = parseMoney(shipText) || 0;

    return { title, grader, cert, price, shipping };
  }

  function insertionPoint() {
    const bin =
      document.querySelector("[data-testid='x-bin-action']") ||
      document.querySelector(".x-bin-action") ||
      (document.querySelector("#binBtn_btn") || {}).parentElement ||
      document.querySelector(".x-buybox__cta-section") ||
      document.querySelector(".x-price-section");
    return bin || null;
  }

  function initEbay() {
    const info = parseEbay();
    const host = document.createElement("div");
    host.id = "slabvault-ebay-pill";
    const anchor = insertionPoint();
    if (anchor && anchor.parentElement) anchor.insertAdjacentElement("afterend", host);
    else document.documentElement.appendChild(host);
    const el = mount(host);
    const floating = !anchor;

    const renderPill = () => {
      el.innerHTML = `<div class="${floating ? "fixed" : "inline"}"><button class="pill" data-act="open"><span class="dot"></span>Check SlabVault Net Payout &amp; Arbitrage</button></div>`;
      el.querySelector('[data-act="open"]').onclick = () => renderPanel();
    };

    const renderPanel = (resultHtml = "") => {
      el.innerHTML = `
        <div class="card ${floating ? "fixed" : "inline"}">
          <div class="hdr">
            <div class="brand"><span class="dot"></span>SlabVault check</div>
            <button class="ghost" data-act="close" title="Close">✕</button>
          </div>
          <div class="body">
            <div class="row">
              <div><label>Grader</label><select data-f="grader">${["PSA", "BGS", "SGC", "CGC"].map((g) => `<option ${g === (info.grader || "PSA") ? "selected" : ""}>${g}</option>`).join("")}</select></div>
              <div><label>Cert #</label><input data-f="cert" inputmode="numeric" value="${esc(info.cert || "")}" placeholder="not found" /></div>
            </div>
            <div class="row">
              <div><label>Price ($)</label><input data-f="price" type="number" step="0.01" value="${info.price ?? ""}" /></div>
              <div><label>Shipping ($)</label><input data-f="ship" type="number" step="0.01" value="${info.shipping ?? 0}" /></div>
            </div>
            <button class="primary" data-act="check">Check net payout &amp; spread</button>
            <div data-f="result">${resultHtml}</div>
          </div>
        </div>`;
      el.querySelector('[data-act="close"]').onclick = renderPill;
      el.querySelector('[data-act="check"]').onclick = (e) => doCheck(e.currentTarget);
    };

    async function doCheck(btn) {
      const grader = el.querySelector('[data-f="grader"]').value;
      const cert = el.querySelector('[data-f="cert"]').value.trim();
      const price = Number(el.querySelector('[data-f="price"]').value);
      const ship = Number(el.querySelector('[data-f="ship"]').value || 0);
      const out = el.querySelector('[data-f="result"]');
      if (!(price > 0)) {
        out.innerHTML = `<div class="msg err">Enter the listing price.</div>`;
        return;
      }
      btn.disabled = true;
      btn.textContent = "Checking…";
      const res = await send({
        type: "check",
        payload: { certNumber: cert || undefined, grader, listingPrice: price, shippingCost: ship, title: info.title.slice(0, 300), url: location.href },
      });
      btn.disabled = false;
      btn.textContent = "Check net payout & spread";
      if (!res.ok || !res.data || !res.data.ok) {
        out.innerHTML = `<div class="msg err">${esc((res.data && res.data.error) || "Check failed")}</div>`;
        return;
      }
      const d = res.data;
      const rows = (d.payouts || [])
        .slice(0, 5)
        .map((p, i) => `<tr><td>${i === 0 ? "★ " : ""}${esc(p.vaultLabel)}</td><td class="${i === 0 ? "gain" : ""}">${usd(p.netAfterTransfer)}</td></tr>`)
        .join("");
      out.innerHTML = `
        <div class="tiny">${esc(d.title)}</div>
        <div class="stats">
          <div class="stat"><span class="muted">You pay (all-in)</span><b>${usd(d.listing.allIn)}</b></div>
          <div class="stat"><span class="muted">Market value</span><b>${usd(d.marketValue)}</b></div>
        </div>
        ${rows ? `<div><label>If you resell at market (net, after fees + transfer)</label><table>${rows}</table></div>` : ""}
        ${arbitrageHtml(d.arbitrage)}
        <div class="tiny">Value source: ${esc(d.valueSource)} · Not financial advice.</div>`;
    }

    renderPill();
  }

  if (/(^|\.)psacard\.com$/.test(location.hostname) && /\/cert\//i.test(location.pathname)) initPsa();
  else if (/(^|\.)ebay\.com$/.test(location.hostname) && /\/itm\//.test(location.pathname)) initEbay();
})();
