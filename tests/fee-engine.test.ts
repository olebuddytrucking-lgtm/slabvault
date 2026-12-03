import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FEES_LAST_CHECKED, PLATFORM_FEES, sellerFeeBandFor, tierRuleText, PSA_SELLER_FEES_CHECKED, PSA_SELLER_FEE_BANDS, PSA_WITHDRAWAL_CHECKED, PSA_WITHDRAWAL_SCHEDULE, withdrawalNote, withdrawalQuote } from "../config/fees";
import { DEFAULT_FEE_RULES } from "../lib/constants";
import { round2 } from "../lib/utils";
import {
  calculateNetLiquidation,
  feePctFor,
  findOptimalExitVault,
  transferCost,
} from "../lib/services/fee-engine";

describe("fee-engine", () => {
  it("calculates net = gross − gross×fee% − flat − shipping (PSA consignment grid: 12% at $500)", () => {
    const r = calculateNetLiquidation(500, "psa_vault", DEFAULT_FEE_RULES);
    assert.equal(r.feePct, 0.12);
    assert.equal(r.feeAmount, 60);
    assert.equal(r.flatDeductions, 0);
    assert.equal(r.netPayout, 440);
    assert.equal(r.effectiveTakeHomePct, 88);
  });

  it("uses the next consignment band at the edge: 12% at $999.99, 10% at $1,000", () => {
    assert.equal(feePctFor(999.99, DEFAULT_FEE_RULES.find((r) => r.vault_code === "psa_vault")!), 0.12);
    const r = calculateNetLiquidation(1000, "psa_vault", DEFAULT_FEE_RULES);
    assert.equal(r.feePct, 0.1);
    assert.equal(r.feeAmount, 100);
    assert.equal(r.netPayout, 900);
  });

  it("never returns a net payout below zero", () => {
    const r = calculateNetLiquidation(10, "physical", DEFAULT_FEE_RULES);
    // 13.25% of $10 + $15 shipping deduction would go negative without the clamp
    assert.equal(r.netPayout, 0);
    assert.ok(r.flatDeductions > 10);
  });

  it("treats a same-vault transfer as free", () => {
    assert.equal(transferCost("psa_vault", "psa_vault"), 0);
  });

  it("charges withdrawal + inbound shipping when moving into another vault", () => {
    // No value passed: PSA's lowest band ($19.99 under $500) + $4.99 early fee + $12 insured inbound
    assert.equal(transferCost("psa_vault", "courtyard"), 36.98);
    // Arriving at the your safe has no inbound leg
    assert.equal(transferCost("psa_vault", "physical"), 24.98);
  });

  it("recommends a move only when uplift is at least $5 and 0.5%", () => {
    const rec = findOptimalExitVault(1000, "physical", DEFAULT_FEE_RULES);
    assert.equal(rec.currentVault, "physical");
    assert.ok(rec.shouldMove);
    // Courtyard (0% fee) would net more on paper but is not accepting new cards, so it is never the move target.
    assert.notEqual(rec.best.vaultCode, "courtyard");
    assert.equal(rec.best.vaultCode, "fanatics");
    assert.equal(rec.best.netAfterTransfer, 928); // Fanatics 6% − $12 (PSA Vault is 10% at $1,000: 888)
    assert.ok(rec.upliftVsCurrent >= 5);
    assert.ok(rec.upliftVsCurrent >= 1000 * 0.005);
  });

  it("does not recommend a move for a tiny uplift", () => {
    const rec = findOptimalExitVault(20, "courtyard", DEFAULT_FEE_RULES);
    assert.equal(rec.best.vaultCode, "courtyard");
    assert.equal(rec.shouldMove, false);
    assert.ok(rec.upliftVsCurrent < 5 || rec.best.isCurrent);
  });
});

describe("fee refresh 2026-12-03", () => {
  it("Courtyard is listed but not ranked for a slab that sits somewhere else", () => {
    for (const from of ["physical", "psa_vault", "ebay_vault", "fanatics"] as const) {
      const rec = findOptimalExitVault(1000, from, DEFAULT_FEE_RULES);
      const c = rec.options.find((o) => o.vaultCode === "courtyard")!;
      assert.equal(c.available, false, from);
      assert.equal(c.unavailableReason, "Not accepting new cards right now");
      assert.notEqual(rec.best.vaultCode, "courtyard", from);
      // listed after every ranked option
      assert.equal(rec.options[rec.options.length - 1]!.vaultCode, "courtyard", from);
    }
  });

  it("a slab already at Courtyard can still sell there: 0% fee, ranked, nothing to move", () => {
    const rec = findOptimalExitVault(1000, "courtyard", DEFAULT_FEE_RULES);
    const c = rec.options.find((o) => o.vaultCode === "courtyard")!;
    assert.equal(c.available, true);
    assert.equal(c.isCurrent, true);
    assert.equal(c.netAfterTransfer, 1000);
    assert.equal(rec.best.vaultCode, "courtyard");
    assert.equal(rec.shouldMove, false);
  });

  it("Fanatics: 6% Buy Now fee with no invented higher band", () => {
    const r = calculateNetLiquidation(1000, "fanatics", DEFAULT_FEE_RULES);
    assert.equal(r.feePct, 0.06);
    assert.equal(r.netPayout, 940);
    const big = calculateNetLiquidation(5000, "fanatics", DEFAULT_FEE_RULES);
    assert.equal(big.feePct, 0.06); // the fee at or above 120% of market value is not published, so no second band
  });

  it("Fanatics retrieval: 3% of value to take a slab out (conservative early rate), plus the $12 move in", () => {
    assert.equal(transferCost("fanatics", "psa_vault", DEFAULT_FEE_RULES, undefined, 1000), 42); // 3% × 1,000 + 12
    assert.equal(transferCost("fanatics", "physical", DEFAULT_FEE_RULES, undefined, 1000), 30);
    assert.equal(PLATFORM_FEES.fanatics.withdrawalFeePctAfterEarlyWindow, 0.01);
    // existing callers that don't pass a value get no %-fee (unchanged behavior)
    assert.equal(transferCost("fanatics", "psa_vault"), 12);
  });

  it("PSA seller fee is PSA's official consignment grid, with no estimate label on it", () => {
    const psa = PLATFORM_FEES.psa_vault;
    assert.equal(psa.estimateLabel, null);
    assert.equal(psa.sellerFeeBands, PSA_SELLER_FEE_BANDS);
    assert.equal(PLATFORM_FEES.ebay_vault.sellerFeeBands, PSA_SELLER_FEE_BANDS); // eBay Vault sells through PSA consignment
    assert.equal(PSA_SELLER_FEES_CHECKED, "2026-12-03");
    assert.ok(psa.sources.some((s) => s.url === "https://www.psacard.com/info/consignment-rates" && /USED/.test(s.note)));
    // the move-in shipping stays an estimate
    assert.equal(psa.moveInEstimated, true);
  });

  it("fees are checked 2026-12-03 and every changed platform keeps its source URLs in config", () => {
    assert.equal(FEES_LAST_CHECKED, "2026-12-03");
    for (const code of ["courtyard", "fanatics", "psa_vault"] as const) {
      assert.ok(PLATFORM_FEES[code].sources.length > 0, code);
      for (const s of PLATFORM_FEES[code].sources) assert.match(s.url, /^https:\/\//);
    }
  });

  it("a rule row without the new fields still gets availability + retrieval from config (DB rows stay valid)", () => {
    const dbStyle = DEFAULT_FEE_RULES.map(({ accepting_new_cards: _a, withdrawal_fee_pct: _w, ...rest }) => rest);
    const rec = findOptimalExitVault(1000, "physical", dbStyle);
    assert.equal(rec.options.find((o) => o.vaultCode === "courtyard")!.available, false);
    assert.equal(transferCost("fanatics", "physical", dbStyle, undefined, 1000), 30);
  });
});

describe("PSA withdrawal table (checked 2026-12-03)", () => {
  const SHIP = [
    [0, 19.99], [499.99, 19.99], [500, 24.99], [1000, 24.99], [4999.99, 24.99], [5000, 42.99],
    [24999.99, 42.99], [25000, 57.99], [74999.99, 57.99], [75000, 139.99], [299999.99, 139.99],
  ] as const;

  it("config holds PSA's official U.S. Premium Insured Shipping bands, the $4.99 early fee, and the source URLs", () => {
    assert.deepEqual(PSA_WITHDRAWAL_SCHEDULE.bands.map((b) => b.fee), [19.99, 24.99, 42.99, 57.99, 139.99, null]);
    assert.equal(PSA_WITHDRAWAL_SCHEDULE.earlyFeePerItem, 4.99);
    assert.equal(PSA_WITHDRAWAL_SCHEDULE.earlyWindowDays, 90);
    assert.equal(PSA_WITHDRAWAL_CHECKED, "2026-12-03");
    assert.ok(PLATFORM_FEES.psa_vault.sources.some((s) => s.url === "https://www.psacard.com/info/psa-vault"));
    assert.equal(PLATFORM_FEES.psa_vault.withdrawalSchedule, PSA_WITHDRAWAL_SCHEDULE);
  });

  it("looks up shipping by the slab's own value, bands start exactly at $500 / $5,000 / $25,000 / $75,000", () => {
    for (const [v, ship] of SHIP) assert.equal(withdrawalQuote("psa_vault", v)!.shipping, ship, `$${v}`);
  });

  it("a $1,000 slab: $24.99 shipping, $29.98 with the early fee, $24.99 after 90 days", () => {
    const q = withdrawalQuote("psa_vault", 1000)!;
    assert.equal(q.shipping, 24.99);
    assert.equal(q.earlyFee, 4.99);
    assert.equal(q.total, 29.98);
    assert.equal(q.afterWindowTotal, 24.99);
    assert.equal(q.customQuote, false);
    assert.match(withdrawalNote("psa_vault", 1000)!, /\$24\.99 insured shipping.*\$4\.99 early-withdrawal fee.*under 90 days.*After 90 days: \$24\.99 \(shipping only\)/);
  });

  it("only applies when leaving PSA Vault: selling there is $0, moving in from the safe has no withdrawal", () => {
    assert.equal(transferCost("psa_vault", "psa_vault", DEFAULT_FEE_RULES, undefined, 1000), 0);
    assert.equal(transferCost("physical", "psa_vault", DEFAULT_FEE_RULES, undefined, 1000), 12); // move-in only
    assert.equal(withdrawalQuote("physical", 1000), null);
    assert.equal(withdrawalQuote("fanatics", 1000), null);
  });

  it("slab at PSA, $1,000: to your safe = $29.98, to Fanatics = $29.98 + $12", () => {
    assert.equal(transferCost("psa_vault", "physical", DEFAULT_FEE_RULES, undefined, 1000), 29.98);
    assert.equal(transferCost("psa_vault", "fanatics", DEFAULT_FEE_RULES, undefined, 1000), 41.98);
    const rec = findOptimalExitVault(1000, "psa_vault", DEFAULT_FEE_RULES);
    const by = Object.fromEntries(rec.options.map((o) => [o.vaultCode, o]));
    assert.equal(by.psa_vault!.netAfterTransfer, 900); // selling at PSA: 10% grid fee, no withdrawal
    assert.equal(by.psa_vault!.transferCost, 0);
    assert.equal(by.fanatics!.netAfterTransfer, 898.02); // 940 - 29.98 - 12
    assert.equal(by.ebay_vault!.netAfterTransfer, 858.02); // 900 - 29.98 - 12 (eBay Vault = PSA consignment grid)
    assert.equal(by.physical!.netAfterTransfer, 822.52); // 852.50 - 29.98
    assert.equal(rec.best.vaultCode, "psa_vault");
    assert.equal(rec.shouldMove, false);
    // moved-to options explain what is in the number; the current one has no note
    assert.match(by.fanatics!.transferNote ?? "", /After 90 days: \$24\.99/);
    assert.equal(by.psa_vault!.transferNote, null);
  });

  it("slab starting in the safe: no withdrawal anywhere ($888 through PSA, $928 best at Fanatics, headline unchanged)", () => {
    const rec = findOptimalExitVault(1000, "physical", DEFAULT_FEE_RULES);
    const by = Object.fromEntries(rec.options.map((o) => [o.vaultCode, o]));
    assert.equal(by.psa_vault!.netAfterTransfer, 888); // 900 - 12 move-in
    assert.equal(by.fanatics!.netAfterTransfer, 928);
    assert.equal(by.ebay_vault!.netAfterTransfer, 888);
    assert.equal(rec.best.vaultCode, "fanatics");
    assert.equal(round2(rec.best.netAfterTransfer - by.physical!.netAfterTransfer), 75.5); // "Up to $75 more"
    assert.equal(by.physical!.netAfterTransfer, 852.5);
    assert.ok(rec.options.every((o) => o.transferNote == null));
  });

  it("a stale database withdrawal_fee for PSA is ignored (no data update needed)", () => {
    const stale = DEFAULT_FEE_RULES.map((r) => (r.vault_code === "psa_vault" ? { ...r, withdrawal_fee: 5 } : r));
    assert.equal(transferCost("psa_vault", "physical", stale, undefined, 1000), 29.98);
    assert.equal(findOptimalExitVault(1000, "psa_vault", stale).options.find((o) => o.vaultCode === "fanatics")!.netAfterTransfer, 898.02);
    // ...and so is a stale database seller fee (8% / 6%): the grid in config decides
    const staleFee = DEFAULT_FEE_RULES.map((r) => (r.vault_code === "psa_vault" ? { ...r, seller_fee_pct: 0.08, high_value_threshold: 1000, high_value_fee_pct: 0.06 } : r));
    assert.equal(calculateNetLiquidation(1000, "psa_vault", staleFee).netPayout, 900);
  });

  it("the other bands: $400 slab $19.99 + $4.99, $6,000 slab $42.99 + $4.99", () => {
    assert.equal(withdrawalQuote("psa_vault", 400)!.total, 24.98);
    assert.equal(withdrawalQuote("psa_vault", 6000)!.total, 47.98);
    assert.equal(withdrawalQuote("psa_vault", 100000)!.total, 144.98);
  });

  it("$300,000+ is a custom quote: no invented number, and moving it out is not ranked", () => {
    const q = withdrawalQuote("psa_vault", 300000)!;
    assert.equal(q.customQuote, true);
    const rec = findOptimalExitVault(350000, "psa_vault", DEFAULT_FEE_RULES);
    for (const o of rec.options) {
      if (o.vaultCode === "psa_vault") continue;
      assert.equal(o.available, false, o.vaultCode);
      assert.match(o.unavailableReason ?? "", /quotes withdrawals over \$300,000 individually/);
    }
    assert.equal(rec.best.vaultCode, "psa_vault");
    assert.equal(rec.shouldMove, false);
  });
});

describe("PSA consignment grid (checked 2026-12-03): every band edge", () => {
  // [sale price, fee %, flat $, fee $ (pct × price), payout]
  const EDGES: [number, number, number, number, number][] = [
    [99.99, 0.13, 3, 13, 83.99], // under $100: 13% + $3
    [100, 0.13, 0, 13, 87], // $100–$499: 13%
    [499.99, 0.13, 0, 65, 434.99],
    [500, 0.12, 0, 60, 440], // $500–$999: 12%
    [999.99, 0.12, 0, 120, 879.99],
    [1000, 0.1, 0, 100, 900], // $1,000–$2,499: 10%
    [2499.99, 0.1, 0, 250, 2249.99],
    [2500, 0.09, 0, 225, 2275], // $2,500–$4,999: 9%
    [4999.99, 0.09, 0, 450, 4549.99],
    [5000, 0.07, 0, 350, 4650], // $5,000–$19,999: 7%
    [19999.99, 0.07, 0, 1400, 18599.99],
    [20000, 0.07, 0, 1400, 18600], // $20,000+: 7% (no limited-time offer)
  ];
  for (const [price, pct, flat, fee, payout] of EDGES) {
    it(`$${price}: ${pct * 100}%${flat ? ` + $${flat}` : ""} → payout $${payout}`, () => {
      for (const code of ["psa_vault", "ebay_vault"] as const) {
        const r = calculateNetLiquidation(price, code, DEFAULT_FEE_RULES);
        assert.equal(r.feePct, pct, `${code} pct`);
        assert.equal(r.feeAmount, fee, `${code} fee`);
        assert.equal(r.flatDeductions, flat, `${code} flat`);
        assert.equal(r.netPayout, payout, `${code} payout`);
      }
      const b = sellerFeeBandFor("psa_vault", price)!;
      assert.equal(b.pct, pct);
      assert.equal(b.flat, flat);
    });
  }

  it("the grid is exactly PSA's seven bands and the page's $200 / 13% / $26 / $174 example holds", () => {
    assert.deepEqual(PSA_SELLER_FEE_BANDS.map((b) => [b.minValue, b.maxValue, b.pct, b.flat]), [
      [0, 100, 0.13, 3], [100, 500, 0.13, 0], [500, 1000, 0.12, 0], [1000, 2500, 0.1, 0], [2500, 5000, 0.09, 0], [5000, 20000, 0.07, 0], [20000, null, 0.07, 0],
    ]);
    const r = calculateNetLiquidation(200, "psa_vault", DEFAULT_FEE_RULES);
    assert.equal(r.feeAmount, 26);
    assert.equal(r.netPayout, 174);
  });

  it("text summary lists every band; platforms without a grid are unchanged", () => {
    assert.equal(tierRuleText("psa_vault"), "13% + $3 under $100 · 13% $100 to $499 · 12% $500 to $999 · 10% $1,000 to $2,499 · 9% $2,500 to $4,999 · 7% $5,000 to $19,999 · 7% $20,000+");
    assert.equal(tierRuleText("ebay_vault"), tierRuleText("psa_vault"));
    assert.equal(tierRuleText("fanatics"), "6%");
    assert.equal(sellerFeeBandFor("fanatics", 1000), null);
    assert.equal(calculateNetLiquidation(1000, "fanatics", DEFAULT_FEE_RULES).netPayout, 940); // unchanged
    assert.equal(calculateNetLiquidation(1000, "physical", DEFAULT_FEE_RULES).netPayout, 852.5); // unchanged
  });

  it("never lets the $3 flat fee push a tiny sale below zero", () => {
    assert.equal(calculateNetLiquidation(2, "psa_vault", DEFAULT_FEE_RULES).netPayout, 0);
  });
});
