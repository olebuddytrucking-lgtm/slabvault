import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FEATURE_CARDS, WATCHLIST_DEFINITION, WANT_LIST_DEFINITION } from "../config/features";
import { EBAY_SELLER_CENTER_FEES_URL, EBAY_SELL_FEES_CHECKED, EBAY_SELLING_FEES_URL, FANATICS_BUY_NOW_ASSUMPTION, MOVE_IN_ESTIMATE_LABEL, withdrawalNote } from "../config/fees";
import { formatPlanPriceLabel, planIntervalSuffix } from "../lib/price-copy";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

describe("evening review Dec 3: eBay source is rendered", () => {
  const src = read("components/fees/EbayFeeSource.tsx");
  it("links both official eBay pages and shows the last-checked date", () => {
    assert.ok(EBAY_SELLING_FEES_URL.endsWith("selling-fees?id=4822"));
    assert.ok(EBAY_SELLER_CENTER_FEES_URL.endsWith("/seller-fees"));
    assert.equal(EBAY_SELL_FEES_CHECKED, "2026-12-03");
    assert.ok(src.includes("href={EBAY_SELLING_FEES_URL}") && src.includes("href={EBAY_SELLER_CENTER_FEES_URL}"));
    assert.ok(src.includes("Last checked {fmtChecked(EBAY_SELL_FEES_CHECKED)}"));
  });
  it("is used on the homepage sell section and the calculator page", () => {
    assert.ok(read("components/home/SellSection.tsx").includes("<EbayFeeSource"));
    assert.ok(read("app/calculator/page.tsx").includes("<EbayFeeSource"));
  });
});

describe("evening review Dec 3: Fanatics Best badge carries the 120% condition", () => {
  it("badge text includes the assumption on the homepage and in the calculator headline, cards and table", () => {
    assert.equal(FANATICS_BUY_NOW_ASSUMPTION, "assumes a Buy Now listing under 120% of market value");
    assert.equal((read("components/home/SellSection.tsx").match(/data-best-badge/g) ?? []).length, 1);
    assert.equal((read("components/calculator/PublicFeeCalculator.tsx").match(/data-best-badge/g) ?? []).length, 3);
  });
  it("no longer glues the assumption to the fee percentage", () => {
    assert.ok(read("components/home/SellSection.tsx").includes('{" "}<span className="block text-[11px] text-[#9BA7B4]">'));
  });
});

describe("evening review Dec 3: Watchlist = price alerts only; want-list alerts live under Want list", () => {
  const watch = FEATURE_CARDS.find((c) => c.id === "alerts")!;
  const want = FEATURE_CARDS.find((c) => c.id === "want-list")!;
  it("Watchlist card does not mention the want list", () => {
    assert.ok(watch.line.startsWith(WATCHLIST_DEFINITION));
    assert.ok(!/want/i.test(watch.line));
    assert.ok(/price alert/i.test(watch.line));
  });
  it("Want list card carries the want-list alert sentence", () => {
    assert.ok(want.line.startsWith(WANT_LIST_DEFINITION));
    assert.ok(/Want list alerts/.test(want.line));
  });
});

describe("evening review Dec 3: shipping labels", () => {
  it("PSA withdrawal shipping is 'published by PSA'", () => {
    assert.match(withdrawalNote("psa_vault", 1000)!, /\$24\.99 insured shipping \(published by PSA, /);
    assert.ok(read("app/calculator/page.tsx").includes("PSA insured shipping (published by PSA)"));
  });
  it("move-in shipping is labeled an estimate", () => {
    assert.match(MOVE_IN_ESTIMATE_LABEL, /^Estimate: ~\$12 insured shipping/);
    assert.match(MOVE_IN_ESTIMATE_LABEL, /our estimate, not a published rate/);
    assert.ok(read("components/calculator/PublicFeeCalculator.tsx").includes('"(estimate)"'));
  });
});

describe("evening review Dec 3: $14.99/mo price style", () => {
  it("formats every interval as a suffix", () => {
    assert.equal(planIntervalSuffix("month"), "/mo");
    assert.equal(formatPlanPriceLabel("$14.99", "month"), "$14.99/mo");
    assert.equal(formatPlanPriceLabel("$49", "month"), "$49/mo");
  });
  it("pricing cards and the upgrade modal no longer say 'per month' or '/month'", () => {
    const pricing = read("components/home/Pricing.tsx");
    assert.ok(!pricing.includes("per ${"));
    assert.ok(pricing.includes("planIntervalSuffix("));
    assert.ok(!read("components/dashboard/UpgradeModal.tsx").includes("/month"));
  });
});

describe("evening review Dec 3: spacing", () => {
  it("plan feature notes are separated from the feature text", () => {
    assert.ok(read("components/ui/plan-features.tsx").includes('{f.note && <>{" "}<span'));
  });
});

describe("Dec 4 triple check: remaining fixes", () => {
  it("Fanatics Best badge says '(Buy Now under 120% of market value)' on the homepage and calculator", async () => {
    const { FANATICS_BEST_LABEL } = await import("../config/fees");
    assert.equal(FANATICS_BEST_LABEL, "(Buy Now under 120% of market value)");
    assert.ok(read("components/home/SellSection.tsx").includes("{FANATICS_BEST_LABEL}"));
    assert.equal((read("components/calculator/PublicFeeCalculator.tsx").match(/\{FANATICS_BEST_LABEL\}/g) ?? []).length, 3);
  });
  it("eBay self-ship $15 is labeled an estimate", async () => {
    const { EBAY_SHIPPING_ESTIMATE_LABEL, PLATFORM_FEES } = await import("../config/fees");
    assert.equal(PLATFORM_FEES.physical.estimateLabel, EBAY_SHIPPING_ESTIMATE_LABEL);
    assert.match(EBAY_SHIPPING_ESTIMATE_LABEL, /^Estimate: ~\$15/);
    assert.ok(read("components/calculator/PublicFeeCalculator.tsx").includes('" (estimate)"'));
    assert.ok(read("components/home/SellSection.tsx").includes('" (estimate)"'));
  });
  it("PSA 'published' and move-in 'estimate' labels do not contradict each other", () => {
    assert.ok(!MOVE_IN_ESTIMATE_LABEL.includes("published by"));
    assert.ok(!/not published by platform/.test(MOVE_IN_ESTIMATE_LABEL));
  });
  const terms = read("app/terms/page.tsx");
  it("Terms section 1 matches section 4 on where values come from", () => {
    assert.ok(terms.includes("VALUE_SOURCE_SENTENCE_SHARED"));
    assert.ok(read("lib/value-source.ts").includes("what you paid, a value you set, or sales you and other collectors add"));
  });
  it("Terms: Founding price lock is an explicit exception to the price-change clause", () => {
    assert.ok(terms.includes("The one exception is Founding Member pricing"));
  });
  it("Terms: sections 11 and 12 survive termination", () => {
    assert.ok(terms.includes("Sections 5, 7, 8, 9, 10, 11 and 12 survive termination."));
  });
  it("README uses $/mo", () => {
    assert.ok(!/\/month recurring/.test(read("README.md")));
  });
});
