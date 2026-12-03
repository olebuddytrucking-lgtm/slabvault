import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_FEE_RULES } from "../lib/constants";
import { evaluateArbitrage, scanArbitrage } from "../lib/services/arbitrage-scanner";
import type { CardSpec, MarketQuote, QuoteSource, QuoteType } from "../types/database";
import type { LatestQuoteMap } from "../lib/services/quotes";

const spec: CardSpec = {
  id: "spec-1",
  category: "sports",
  sport_or_game: "Basketball",
  year: 2023,
  brand_set: "Panini Prizm",
  card_number: "136",
  subject_name: "Victor Wembanyama",
  variant: "Silver Prizm",
  grader: "PSA",
  grade: 10,
  pop_count: null,
  pop_higher: null,
  last_synced_at: new Date().toISOString(),
  created_at: new Date().toISOString(),
};

function quote(source: QuoteSource, quote_type: QuoteType, price: number, shipping_cost = 0): MarketQuote {
  return {
    id: source,
    card_spec_id: spec.id,
    source,
    quote_type,
    price,
    shipping_cost,
    listing_url: "https://www.ebay.com/itm/1",
    external_item_id: "1",
    recorded_at: new Date().toISOString(),
  };
}

const feeOpts = { feeRules: DEFAULT_FEE_RULES };

describe("arbitrage-scanner", () => {
  it("does not treat same-venue eBay BIN → eBay median-ask as a qualifying spread", () => {
    const latest: LatestQuoteMap = {
      ebay_lowest_bin: quote("ebay_lowest_bin", "buy_listing", 200),
      ebay_median_comp: quote("ebay_median_comp", "comp", 400),
    };
    const opp = evaluateArbitrage(spec, latest, { ...feeOpts, includeBelowThreshold: true });
    assert.equal(opp, null);
  });

  it("still flags a genuine cross-platform spread (eBay BIN vs Courtyard buyback)", () => {
    const latest: LatestQuoteMap = {
      ebay_lowest_bin: quote("ebay_lowest_bin", "buy_listing", 200),
      courtyard_buyback: quote("courtyard_buyback", "instant_buyback", 400),
    };
    const opp = evaluateArbitrage(spec, latest, feeOpts);
    assert.ok(opp);
    assert.equal(opp!.bestExit.source, "courtyard_buyback");
    assert.equal(opp!.bestExit.exitVault, "courtyard");
    assert.ok(opp!.qualifies);
    assert.equal(opp!.confidence, "high");
    // 400 − 0% Courtyard fee (refreshed 2026-12-03) − $12 inbound − $200 all-in buy
    assert.equal(opp!.netSpread, 188);
  });

  it("ignores a higher same-venue median and picks the cross-platform exit instead", () => {
    const latest: LatestQuoteMap = {
      ebay_lowest_bin: quote("ebay_lowest_bin", "buy_listing", 200),
      ebay_median_comp: quote("ebay_median_comp", "comp", 800),
      courtyard_buyback: quote("courtyard_buyback", "instant_buyback", 250),
    };
    const opp = evaluateArbitrage(spec, latest, feeOpts);
    assert.ok(opp);
    assert.equal(opp!.bestExit.source, "courtyard_buyback");
    // 250 − 0% fee − 12 − 200 = 38
    assert.equal(opp!.netSpread, 38);
    assert.equal(opp!.qualifies, true);
  });

  it("ranks only cross-platform opportunities in scanArbitrage", () => {
    const sameVenue: LatestQuoteMap = {
      ebay_lowest_bin: quote("ebay_lowest_bin", "buy_listing", 200),
      ebay_median_comp: quote("ebay_median_comp", "comp", 500),
    };
    const cross: LatestQuoteMap = {
      ebay_lowest_bin: quote("ebay_lowest_bin", "buy_listing", 200),
      psa_offer: quote("psa_offer", "instant_buyback", 400),
    };
    const results = scanArbitrage(
      [spec, { ...spec, id: "spec-2" }],
      { "spec-1": sameVenue, "spec-2": cross },
      { ...feeOpts, includeBelowThreshold: true },
    );
    assert.equal(results.length, 1);
    assert.equal(results[0]!.cardSpecId, "spec-2");
    assert.equal(results[0]!.bestExit.source, "psa_offer");
  });
});
