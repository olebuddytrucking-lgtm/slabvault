import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CUSTODY_PLATFORM_CODES,
  CustodyValidationError,
  FEES_UNKNOWN_LABEL,
  TRACKING_ONLY_CODES,
  displayLocationLabel,
  fallbackVaultLocation,
  feesAreKnown,
  isSellThroughDestination,
  isTrackingOnly,
  locationKey,
  publishedFeeVault,
  validateCustodyInput,
} from "../lib/custody";
import { findOptimalExitVault } from "../lib/services/fee-engine";
import { findOptimalExitForCustody } from "../lib/services/custody-exit";
import { TIER_LIMITS } from "../lib/constants";
import { assertCanAddSlabs, TierLimitError } from "../lib/tiers";
import { PLAN_FEATURES } from "../lib/plan-features";
import { DEFAULT_FEE_RULES } from "../lib/constants";

describe("custody validation", () => {
  it("Other requires a name", () => {
    assert.throws(() => validateCustodyInput({ platform: "other" }), CustodyValidationError);
    assert.throws(() => validateCustodyInput({ platform: "other", customName: "   " }), CustodyValidationError);
    const ok = validateCustodyInput({ platform: "other", customName: "  LCS shop vault  " });
    assert.equal(ok.customName, "LCS shop vault");
    assert.equal(locationKey(ok), "other:lcs shop vault");
    assert.equal(displayLocationLabel(ok), "Other (LCS shop vault)");
  });

  it("maps fallback vault_location as planned, without using it for unknown fees", () => {
    assert.equal(fallbackVaultLocation({ platform: "power_packs" }), "psa_vault");
    assert.equal(fallbackVaultLocation({ platform: "trove" }), "psa_vault");
    assert.equal(fallbackVaultLocation({ platform: "the_collectibles", underlyingVaultCode: "psa_vault" }), "psa_vault");
    assert.equal(fallbackVaultLocation({ platform: "the_collectibles", underlyingVaultCode: "fanatics" }), "fanatics");
    assert.equal(fallbackVaultLocation({ platform: "the_collectibles" }), "physical");
    assert.equal(fallbackVaultLocation({ platform: "stadium_vault" }), "physical");
    assert.equal(fallbackVaultLocation({ platform: "other", customName: "Shop" }), "physical");
    assert.equal(feesAreKnown({ platform: "stadium_vault" }), false);
    assert.equal(feesAreKnown({ platform: "other", customName: "Shop" }), false);
    assert.equal(feesAreKnown({ platform: "the_collectibles" }), false);
    assert.equal(feesAreKnown({ platform: "trove" }), false);
    assert.equal(publishedFeeVault({ platform: "power_packs" }), "psa_vault");
    assert.equal(publishedFeeVault({ platform: "trove", underlyingVaultCode: "psa_vault" }), "psa_vault");
    assert.equal(feesAreKnown({ platform: "power_packs" }), true);
  });
});

describe("pack platforms are never sell-through destinations", () => {
  it("tracking-only codes are not in the fee-engine exit list", () => {
    const rec = findOptimalExitVault(1000, "physical", DEFAULT_FEE_RULES);
    for (const code of TRACKING_ONLY_CODES) {
      assert.equal(isTrackingOnly(code), true);
      assert.equal(rec.options.some((o) => (o.vaultCode as string) === code), false);
    }
    for (const o of rec.options) {
      assert.equal(isSellThroughDestination(o.vaultCode), true);
    }
  });

  it("custody exit math also omits pack platforms as destinations", () => {
    for (const start of [
      { platform: "power_packs" as const },
      { platform: "trove" as const },
      { platform: "stadium_vault" as const },
      { platform: "the_collectibles" as const },
      { platform: "other" as const, customName: "Shop" },
    ]) {
      const rec = findOptimalExitForCustody(1000, start, DEFAULT_FEE_RULES);
      const destinations = rec.options.filter((o) => !o.isCurrent);
      assert.ok(destinations.length > 0, start.platform);
      for (const o of destinations) {
        assert.equal(isSellThroughDestination(o.vaultCode), true, `${start.platform} leaked ${o.vaultCode}`);
        assert.equal(TRACKING_ONLY_CODES.includes(o.vaultCode as (typeof TRACKING_ONLY_CODES)[number]), false);
      }
    }
  });
});

describe("fees-unknown path", () => {
  it("does not silently apply Your-safe / eBay self-ship math", () => {
    const unknown = findOptimalExitForCustody(1000, { platform: "stadium_vault" }, DEFAULT_FEE_RULES);
    const fromSafe = findOptimalExitVault(1000, "physical", DEFAULT_FEE_RULES);
    assert.equal(unknown.feesKnown, false);
    assert.equal(unknown.shouldMove, false);
    assert.equal(unknown.current.netPayout, 0);
    assert.equal(unknown.feesUnknownLabel, FEES_UNKNOWN_LABEL);
    // Self-ship from a safe $1,000 slab is $852.50 — must not appear as "net here".
    assert.notEqual(unknown.current.netAfterTransfer, fromSafe.current.netAfterTransfer);
    assert.ok(fromSafe.current.netAfterTransfer > 800);
  });

  it("uses entered override fees instead of inventing a schedule", () => {
    const rec = findOptimalExitForCustody(
      1000,
      { platform: "stadium_vault" },
      DEFAULT_FEE_RULES,
      { seller_fee_pct: 0.1, withdrawal_fee: 25 },
    );
    assert.equal(rec.feesKnown, true);
    assert.equal(rec.current.netPayout, 900);
    assert.equal(rec.current.displayName, "Stadium Vault");
    const psa = rec.options.find((o) => o.vaultCode === "psa_vault" && !o.isCurrent);
    assert.ok(psa);
    // $12 move-in + $25 override withdrawal
    assert.equal(psa!.transferCost, 37);
  });

  it("Power Packs inherit PSA fee math and can sell-through PSA with no transfer", () => {
    const rec = findOptimalExitForCustody(1000, { platform: "power_packs" }, DEFAULT_FEE_RULES);
    assert.equal(rec.feesKnown, true);
    assert.equal(rec.feeSourceVault, "psa_vault");
    const here = rec.options.find((o) => o.vaultCode === "psa_vault" && o.isCurrent);
    assert.ok(here);
    assert.equal(here!.transferCost, 0);
    // Live PSA consignment grid: 10% at $1,000 → $900 sold where it sits.
    assert.equal(here!.netAfterTransfer, 900);
    const fanatics = rec.options.find((o) => o.vaultCode === "fanatics" && !o.isCurrent);
    assert.ok(fanatics);
    // Leaving PSA: $29.98 early withdrawal ($24.99 after 90 days) + $12 Fanatics move-in.
    assert.equal(fanatics!.transferCost, 41.98);
  });
});

describe("plan limits: Free 2 distinct locations, Pro/Flipper all including Other", () => {
  it("keeps Free at 2 distinct display labels", () => {
    const psa = [{ locationKey: "psa_vault" }];
    assert.doesNotThrow(() => assertCanAddSlabs("free", psa, [{ platform: "power_packs" }]));
    assert.throws(() => assertCanAddSlabs("free", [...psa, { locationKey: "power_packs" }], [{ platform: "trove" }]), TierLimitError);
    // Two Others with different names count as two, then a third is blocked.
    assert.throws(
      () =>
        assertCanAddSlabs(
          "free",
          [{ platform: "other", customName: "Shop A" }],
          [
            { platform: "other", customName: "Shop B" },
            { platform: "physical" },
          ],
        ),
      TierLimitError,
    );
  });

  it("lets Pro and Flipper use every listed location including Other", () => {
    assert.equal(TIER_LIMITS.free.maxVaults, 2);
    assert.equal(TIER_LIMITS.pro.maxVaults, Infinity);
    assert.equal(TIER_LIMITS.flipper.maxVaults, Infinity);
    const all: { platform: (typeof CUSTODY_PLATFORM_CODES)[number]; customName?: string }[] = CUSTODY_PLATFORM_CODES.filter((c) => c !== "other").map((platform) => ({ platform }));
    all.push({ platform: "other", customName: "Shop" });
    assert.doesNotThrow(() => assertCanAddSlabs("pro", [], all));
    assert.doesNotThrow(() => assertCanAddSlabs("flipper", [], all));
    assert.ok(PLAN_FEATURES.pro.some((f) => f.text === "All vault locations, including Other"));
    assert.ok(PLAN_FEATURES.free.some((f) => f.text === "2 vault locations"));
  });
});

describe("Courtyard buyback stays hidden; pause behavior stays", () => {
  it("does not add an Instant buyback line to the sell math", async () => {
    const { readFileSync } = await import("node:fs");
    const sell = readFileSync(new URL("../components/home/SellSection.tsx", import.meta.url), "utf8");
    const calc = readFileSync(new URL("../components/calculator/PublicFeeCalculator.tsx", import.meta.url), "utf8");
    assert.doesNotMatch(sell, /Instant buyback/);
    assert.doesNotMatch(calc, /Instant buyback/);
  });

  it("still marks Courtyard not-accepting unless the slab is already there", () => {
    const fromSafe = findOptimalExitVault(1000, "physical", DEFAULT_FEE_RULES);
    const court = fromSafe.options.find((o) => o.vaultCode === "courtyard");
    assert.equal(court?.available, false);
    const already = findOptimalExitVault(1000, "courtyard", DEFAULT_FEE_RULES);
    const here = already.options.find((o) => o.vaultCode === "courtyard");
    assert.equal(here?.available, true);
    assert.equal(here?.isCurrent, true);
    assert.equal(here?.netAfterTransfer, 1000);
  });
});
