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
