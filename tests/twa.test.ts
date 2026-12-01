import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  TWA_PACKAGE,
  TWA_PURCHASE_UNAVAILABLE,
  isTwaPurchasePath,
  isTwaReferrer,
  isTwaRequest,
  isTwaStoreParam,
} from "../lib/twa";

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  assertCanAddSlabs,
  assertFeature,
  featureGateMessage,
  insuranceReportMessage,
  moveVaultCapMessage,
  overLimitMessage,
  playSettingsPlanLabel,
  slabCapMessage,
  spreadAlertMessage,
  vaultCapMessage,
  watchlistCapMessage,
} from "../lib/tiers";

describe("TWA detection", () => {
  it("recognizes the Play start_url query and the android-app referrer", () => {
    assert.equal(isTwaStoreParam("play"), true);
    assert.equal(isTwaStoreParam("web"), false);
    assert.equal(isTwaReferrer(`android-app://${TWA_PACKAGE}`), true);
    assert.equal(isTwaReferrer(`android-app://${TWA_PACKAGE}/https/getslabvault.com`), true);
    assert.equal(isTwaReferrer("https://getslabvault.com/"), false);
  });

  it("treats the cookie as a TWA session, and requires a real signal otherwise", () => {
    assert.equal(isTwaRequest({ cookie: "1" }), true);
    assert.equal(isTwaRequest({ storeParam: "play" }), true);
    assert.equal(isTwaRequest({ referer: `android-app://${TWA_PACKAGE}` }), true);
    assert.equal(isTwaRequest({}), false);
    assert.equal(isTwaRequest({ cookie: "", storeParam: "", referer: "" }), false);
  });

  it("blocks checkout and /go affiliate redirects, not the website homepage or settings", () => {
    assert.equal(isTwaPurchasePath("/checkout"), true);
    assert.equal(isTwaPurchasePath("/checkout/"), true);
    assert.equal(isTwaPurchasePath("/go"), true);
    assert.equal(isTwaPurchasePath("/go/"), true);
    assert.equal(isTwaPurchasePath("/go/abc-123"), true);
    assert.equal(isTwaPurchasePath("/golden"), false);
    assert.equal(isTwaPurchasePath("/"), false);
    assert.equal(isTwaPurchasePath("/settings"), false);
    assert.equal(isTwaPurchasePath("/login"), false);
    assert.equal(isTwaPurchasePath("/#deals"), false);
    assert.equal(TWA_PURCHASE_UNAVAILABLE.includes("website"), false);
    assert.equal(/upgrade|stripe|checkout\.com/i.test(TWA_PURCHASE_UNAVAILABLE), false);
  });
});


const FORBIDDEN = /upgrade|plan|price|website|getslabvault\.com/i;

describe("Play-mode limit messages", () => {
  it("keeps website wording on the web, and drops upgrade/plan/price/website wording in Play mode", () => {
    const webSlab = slabCapMessage("free", 25, 0, "web");
    const playSlab = slabCapMessage("free", 25, 0, "play");
    assert.match(webSlab, /Upgrade to Pro/);
    assert.doesNotMatch(playSlab, FORBIDDEN);
    assert.match(playSlab, /25 slabs/);

    const webVault = vaultCapMessage("free", 2, "web");
    const playVault = vaultCapMessage("free", 2, "play");
    assert.match(webVault, /Upgrade to Pro/);
    assert.doesNotMatch(playVault, FORBIDDEN);

    const webFeat = featureGateMessage("CSV tax/basis export", "Pro", "web");
    const playFeat = featureGateMessage("CSV tax/basis export", "Pro", "play");
    assert.match(webFeat, /Upgrade to unlock/);
    assert.doesNotMatch(playFeat, FORBIDDEN);

    assert.match(watchlistCapMessage(3, "web"), /Upgrade for more/);
    assert.doesNotMatch(watchlistCapMessage(3, "play"), FORBIDDEN);

    assert.match(spreadAlertMessage("web"), /upgrade/i);
    assert.doesNotMatch(spreadAlertMessage("play"), FORBIDDEN);

    assert.match(moveVaultCapMessage(2, "Your safe", "web"), /Upgrade to move/);
    assert.doesNotMatch(moveVaultCapMessage(2, "Your safe", "play"), FORBIDDEN);

    assert.match(insuranceReportMessage("web"), /Upgrade to unlock/);
    assert.doesNotMatch(insuranceReportMessage("play"), FORBIDDEN);
  });

  it("throws Play-safe TierLimitError text when audience is play", () => {
    const owned = Array.from({ length: 25 }, () => ({ vault_location: "physical" as const }));
    try {
      assertCanAddSlabs("free", owned, ["physical"], "play");
      assert.fail("expected TierLimitError");
    } catch (err) {
      assert.equal((err as Error).name, "TierLimitError");
      assert.doesNotMatch((err as Error).message, FORBIDDEN);
    }
    try {
      assertFeature("free", "csvExport", "CSV tax/basis export", "play");
      assert.fail("expected TierLimitError");
    } catch (err) {
      assert.equal((err as Error).name, "TierLimitError");
      assert.doesNotMatch((err as Error).message, FORBIDDEN);
    }
  });
});

describe("Play-mode plan names", () => {
  it("allows only the Free plan name in Settings, and never names paid tiers", () => {
    assert.equal(playSettingsPlanLabel("free"), "Free plan");
    assert.equal(playSettingsPlanLabel("pro"), null);
    assert.equal(playSettingsPlanLabel("flipper"), null);
  });

  it("describes over-limit accounts without plan names or upgrade copy in Play mode", () => {
    const play = overLimitMessage(25, 2, "Free", "play");
    assert.doesNotMatch(play, /Collector Pro|Flipper|Founding|Free plan|Upgrade|See plans/);
    assert.match(play, /25 slabs/);
    const web = overLimitMessage(25, 2, "Free", "web");
    assert.match(web, /Free plan limits/);
    assert.match(web, /upgrade/i);
  });
});

import { hideLockedExitUi, visibleExitOptions } from "../lib/play-exit-ui";

describe("Play-mode locked exit-optimizer UI", () => {
  const options = [
    { vault: "physical", isCurrent: true },
    { vault: "courtyard", isCurrent: false },
    { vault: "psa_vault", isCurrent: false },
    { vault: "ebay_vault", isCurrent: false },
    { vault: "fanatics", isCurrent: false },
  ];

  it("hides locked other-vault rows only in Play mode for accounts without the optimizer", () => {
    assert.equal(hideLockedExitUi(true, false), true);
    assert.equal(hideLockedExitUi(false, false), false);
    assert.equal(hideLockedExitUi(true, true), false);
    assert.equal(hideLockedExitUi(false, true), false);

    const playFree = visibleExitOptions(options, true, false);
    assert.deepEqual(playFree.map((o) => o.vault), ["physical"]);
    assert.equal(playFree.every((o) => o.isCurrent), true);

    const websiteFree = visibleExitOptions(options, false, false);
    assert.equal(websiteFree.length, 5);
    assert.deepEqual(websiteFree, options);

    const playPro = visibleExitOptions(options, true, true);
    assert.equal(playPro.length, 5);
  });

  it("is wired into the drawer, inventory Move / Sell column, and Best place to sell KPI", () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), "..");
    const drawer = readFileSync(join(root, "components/dashboard/SlabDetailDrawer.tsx"), "utf8");
    const inventory = readFileSync(join(root, "components/dashboard/SlabInventoryTable.tsx"), "utf8");
    const overview = readFileSync(join(root, "components/dashboard/PortfolioOverview.tsx"), "utf8");
    assert.match(drawer, /visibleExitOptions\(v\.exit\.options, twa, limits\.exitOptimizer\)/);
    assert.match(inventory, /hideLockedExitUi\(twa, limits\.exitOptimizer\)/);
    assert.match(inventory, /!hideLocked && <th className="p-3">Move \/ Sell<\/th>/);
    assert.match(overview, /hideLockedExitUi\(useTwa\(\), exitOptimizer\)/);
    assert.match(overview, /!hideLocked && <Kpi label="Best place to sell"/);
    assert.match(overview, /!hideLocked && kpis\.optimizerUpliftTotal > 0/);
    assert.match(overview, /className=\{hideLocked \? "col-span-2" : undefined\}/);
    assert.match(overview, /label="Unrealized P&L"[\s\S]*className=\{hideLocked \? "col-span-2" : undefined\}/);
  });
});


describe("Play-mode marketing pages", () => {
  it("hides the landing Best place to sell section, Where to sell nav, and the CSV tooltip phrase in Play mode", () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), "..");
    const home = readFileSync(join(root, "components/home/Home.tsx"), "utf8");
    const nav = readFileSync(join(root, "components/home/Nav.tsx"), "utf8");
    const shell = readFileSync(join(root, "components/dashboard/DashboardShell.tsx"), "utf8");
    assert.match(home, /\{!twa && <SellSection \/>\}/);
    assert.match(nav, /!hidePurchase \? \[\{ href: "\/#sell", label: "Where to sell" \}\]/);
    assert.match(shell, /title=\{twaSession \? "/);
    assert.doesNotMatch(shell, /title=\{twaSession \? "[^"]*best place to sell/i);
  });
});

describe("Play-mode landing lede", () => {
  it("uses take-home-after-fees wording in Play and keeps the website net-the-most phrase", () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), "..");
    const hero = readFileSync(join(root, "components/home/Hero.tsx"), "utf8");
    const playLede = hero.match(/\?\s*"([^"]*take home after fees\.)"/)?.[1] ?? "";
    const webLede = hero.match(/:\s*"([^"]*net the most if you sold today\.)"/)?.[1] ?? "";
    assert.match(playLede, /See your value, your profit, and what you'd take home after fees\./);
    assert.doesNotMatch(playLede, /net the most if you sold today/);
    assert.match(webLede, /See your value, your profit, and where you'd net the most if you sold today\./);
    assert.doesNotMatch(webLede, /take home after fees/);
  });
});
