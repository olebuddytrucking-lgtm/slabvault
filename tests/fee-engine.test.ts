import assert from "node:assert/strict";
import { describe, it } from "node:test";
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
    // Arriving at the physical safe has no inbound leg
    assert.equal(transferCost("psa_vault", "physical"), 5);
  });

  it("recommends a move only when uplift is at least $5 and 0.5%", () => {
    const rec = findOptimalExitVault(1000, "physical", DEFAULT_FEE_RULES);
    assert.equal(rec.currentVault, "physical");
    assert.ok(rec.shouldMove);
    assert.equal(rec.best.vaultCode, "courtyard");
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
