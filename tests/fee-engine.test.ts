import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FEES_LAST_CHECKED, PLATFORM_FEES } from "../config/fees";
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
    // PSA retrieval $5 + $12 insured inbound
    assert.equal(transferCost("psa_vault", "courtyard"), 17);
    // Arriving at the your safe has no inbound leg
    assert.equal(transferCost("psa_vault", "physical"), 5);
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

  it("PSA numbers are unchanged and carry the estimate label", () => {
    const psa = PLATFORM_FEES.psa_vault;
    assert.equal(psa.sellerFeePct, 0.08);
    assert.equal(psa.highValueFeePct, 0.06);
    assert.equal(psa.highValueThreshold, 1000);
    assert.equal(psa.withdrawalFee, 5);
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
