import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FEES_LAST_CHECKED, PLATFORM_FEES, PSA_WITHDRAWAL_CHECKED, PSA_WITHDRAWAL_SCHEDULE, withdrawalNote, withdrawalQuote } from "../config/fees";
import { DEFAULT_FEE_RULES } from "../lib/constants";
import {
  calculateNetLiquidation,
  feePctFor,
  findOptimalExitVault,
  transferCost,
} from "../lib/services/fee-engine";

describe("fee-engine", () => {
  it("calculates net = gross − gross×fee% − flat − shipping (PSA 8% under $1,000)", () => {
    const r = calculateNetLiquidation(500, "psa_vault", DEFAULT_FEE_RULES);
    assert.equal(r.feePct, 0.08);
    assert.equal(r.feeAmount, 40);
    assert.equal(r.flatDeductions, 0);
    assert.equal(r.netPayout, 460);
    assert.equal(r.effectiveTakeHomePct, 92);
  });

  it("uses the high-value fee bracket at or above the threshold", () => {
    assert.equal(feePctFor(999.99, DEFAULT_FEE_RULES.find((r) => r.vault_code === "psa_vault")!), 0.08);
    const r = calculateNetLiquidation(1000, "psa_vault", DEFAULT_FEE_RULES);
    assert.equal(r.feePct, 0.06);
    assert.equal(r.feeAmount, 60);
    assert.equal(r.netPayout, 940);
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
    assert.equal(rec.best.netAfterTransfer, 928); // PSA Vault 6% − $12 (tied with Fanatics 6% − $12)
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

  it("PSA seller fees are unchanged (8% / 6%) and still carry the estimate label", () => {
    const psa = PLATFORM_FEES.psa_vault;
    assert.equal(psa.sellerFeePct, 0.08);
    assert.equal(psa.highValueFeePct, 0.06);
    assert.equal(psa.highValueThreshold, 1000);
    assert.equal(psa.estimateLabel, "Estimate, verify with PSA");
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
    assert.equal(by.psa_vault!.netAfterTransfer, 940); // selling at PSA: unchanged, no withdrawal
    assert.equal(by.psa_vault!.transferCost, 0);
    assert.equal(by.fanatics!.netAfterTransfer, 898.02); // 940 - 29.98 - 12
    assert.equal(by.ebay_vault!.netAfterTransfer, 878.02); // 920 - 29.98 - 12
    assert.equal(by.physical!.netAfterTransfer, 822.52); // 852.50 - 29.98
    assert.equal(rec.best.vaultCode, "psa_vault");
    assert.equal(rec.shouldMove, false);
    // moved-to options explain what is in the number; the current one has no note
    assert.match(by.fanatics!.transferNote ?? "", /After 90 days: \$24\.99/);
    assert.equal(by.psa_vault!.transferNote, null);
  });

  it("slab starting in the safe: nothing about PSA withdrawal changes (still $928 through PSA, same headline)", () => {
    const rec = findOptimalExitVault(1000, "physical", DEFAULT_FEE_RULES);
    const by = Object.fromEntries(rec.options.map((o) => [o.vaultCode, o]));
    assert.equal(by.psa_vault!.netAfterTransfer, 928);
    assert.equal(by.fanatics!.netAfterTransfer, 928);
    assert.equal(by.ebay_vault!.netAfterTransfer, 908);
    assert.equal(by.physical!.netAfterTransfer, 852.5);
    assert.ok(rec.options.every((o) => o.transferNote == null));
  });

  it("a stale database withdrawal_fee for PSA is ignored (no data update needed)", () => {
    const stale = DEFAULT_FEE_RULES.map((r) => (r.vault_code === "psa_vault" ? { ...r, withdrawal_fee: 5 } : r));
    assert.equal(transferCost("psa_vault", "physical", stale, undefined, 1000), 29.98);
    assert.equal(findOptimalExitVault(1000, "psa_vault", stale).options.find((o) => o.vaultCode === "fanatics")!.netAfterTransfer, 898.02);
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
