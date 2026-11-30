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

  it("only blocks the checkout route, not the website homepage or settings", () => {
    assert.equal(isTwaPurchasePath("/checkout"), true);
    assert.equal(isTwaPurchasePath("/checkout/"), true);
    assert.equal(isTwaPurchasePath("/"), false);
    assert.equal(isTwaPurchasePath("/settings"), false);
    assert.equal(isTwaPurchasePath("/login"), false);
    assert.equal(TWA_PURCHASE_UNAVAILABLE.includes("website"), false);
    assert.equal(/upgrade|stripe|checkout\.com/i.test(TWA_PURCHASE_UNAVAILABLE), false);
  });
});
