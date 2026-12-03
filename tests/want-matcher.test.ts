import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { alertThreshold, matchListing, whyText, type WantForMatch } from "../lib/pricing/matcher";
import { wantListCapMessage } from "../lib/tiers";

const want: WantForMatch = {
  id: "w1",
  subjectName: "Victor Wembanyama",
  brandSet: "Panini Prizm",
  cardNumber: "136",
  variant: "",
  grader: "PSA",
  gradeMin: 10,
  gradeMax: 10,
  maxPrice: 500,
};
const listing = (title: string, price = 400, shipping = 5) => ({ url: "https://www.ebay.com/itm/123456789012", title, price, shipping });
const GOOD = "2023 Panini Prizm Victor Wembanyama #136 Rookie RC PSA 10 Gem Mint";

describe("want-list matcher", () => {
  it("matches the right card and explains why", () => {
    const r = matchListing(want, listing(GOOD), null);
    assert.equal(r.matched, true, r.reason ?? "");
    assert.equal(r.allIn, 405);
    assert.match(whyText(r.why), /Name ✓/);
    assert.match(whyText(r.why), /\$405 ≤ \$500 \(your max price\)/);
  });
  it("rejects the wrong grade, grader, number, parallels and lots", () => {
    assert.equal(matchListing(want, listing(GOOD.replace("PSA 10 Gem Mint", "PSA 9 Mint")), null).reason, "grade");
    assert.equal(matchListing(want, listing(GOOD.replace("PSA 10", "BGS 9.5")), null).reason, "grader");
    assert.equal(matchListing(want, listing(GOOD.replace("#136", "#137")), null).reason, "card number");
    assert.equal(matchListing(want, listing(GOOD.replace("Rookie", "Silver Prizm Rookie")), null).reason, "variant / parallel");
    assert.equal(matchListing(want, listing(GOOD.replace("Rookie", "Rookie /99")), null).reason, "variant / parallel");
    assert.equal(matchListing(want, listing(`Lot of 3 ${GOOD}`), null).reason, "lot, reprint or raw listing");
    assert.equal(matchListing(want, listing(GOOD.replace("Wembanyama", "Henderson")), null).reason, "name");
  });
  it("a grade of 10 never passes for card #10", () => {
    const w10 = { ...want, cardNumber: "10" };
    assert.equal(matchListing(w10, listing(GOOD), null).reason, "card number");
  });
  it("grade range edges are inclusive", () => {
    const range = { ...want, gradeMin: 9, gradeMax: 10 };
    assert.equal(matchListing(range, listing(GOOD.replace("PSA 10 Gem Mint", "PSA 9")), null).matched, true);
    assert.equal(matchListing(range, listing(GOOD), null).matched, true);
    assert.equal(matchListing(range, listing(GOOD.replace("PSA 10 Gem Mint", "PSA 8")), null).reason, "grade");
  });
  it("price counts shipping", () => {
    assert.equal(matchListing(want, listing(GOOD, 498, 5), null).reason, "price");
  });
  it("threshold is the lower of max price and fair value − %, only at Medium/High", () => {
    assert.equal(alertThreshold(500, { value: 400, confidence: "medium" }, 10).threshold, 360);
    assert.equal(alertThreshold(300, { value: 400, confidence: "high" }, 10).threshold, 300);
    assert.equal(alertThreshold(500, { value: 400, confidence: "low" }, 10).threshold, 500);
    assert.equal(alertThreshold(null, { value: 400, confidence: "low" }, 10).threshold, null);
    assert.equal(alertThreshold(null, { value: 400, confidence: "high" }, 20).threshold, 320);
    const r = matchListing(want, listing(GOOD, 370, 0), { value: 400, confidence: "high" }, 10);
    assert.equal(r.reason, "price");
    assert.match(whyText(r.why), /fair value \$400 − 10%, High/);
  });
  it("no max price and a Low-confidence value never alerts", () => {
    assert.equal(matchListing({ ...want, maxPrice: null }, listing(GOOD, 1, 0), { value: 400, confidence: "low" }).matched, false);
  });
});

describe("want-list limit message", () => {
  it("Play mode never mentions plans, prices or upgrades", () => {
    const m = wantListCapMessage(3, "play");
    assert.doesNotMatch(m, /upgrade|pro\b|flipper|\$|plan/i);
    assert.match(wantListCapMessage(3, "web"), /Upgrade/);
  });
});
