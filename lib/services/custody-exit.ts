/**
 * Best-place-to-sell math for a custody starting point, including tracking-only
 * locations. Pack platforms are never added as sell-through destinations.
 * When fees are unknown, this does not silently apply Your-safe / eBay self-ship math.
 */
import { FEES_UNKNOWN_LABEL, displayLocationLabel, feesAreKnown, overrideHasSellerFee, publishedFeeVault, type CustodyInput, type FeeOverrideFields } from "@/lib/custody";
import { DEFAULT_FEE_RULES, VAULT_LABELS } from "@/lib/constants";
import { moveInCostFor, NOT_ACCEPTING_LABEL } from "@/config/fees";
import { calculateNetLiquidation, findOptimalExitVault, type FeeRuleSet } from "@/lib/services/fee-engine";
import { round2 } from "@/lib/utils";
import type { ExitVaultOption, ExitVaultRecommendation, VaultCode, VaultFeeRule } from "@/types/database";

export type CustodyExitRecommendation = ExitVaultRecommendation & {
  feesKnown: boolean;
  feeSourceVault: VaultCode | null;
  feesUnknownLabel: string | null;
};

function rulesList(feeRules: FeeRuleSet): VaultFeeRule[] {
  const rules = Array.isArray(feeRules) ? feeRules : Object.values(feeRules);
  return rules.length > 0 ? rules : DEFAULT_FEE_RULES;
}

function sellThroughOptions(
  grossValue: number,
  feeRules: VaultFeeRule[],
  transferFrom: (to: VaultCode) => number,
  currentVault: VaultCode | null,
): ExitVaultOption[] {
  return feeRules.map((rule) => {
    const net = calculateNetLiquidation(grossValue, rule.vault_code, feeRules);
    const isCurrent = currentVault != null && rule.vault_code === currentVault;
    const tCost = isCurrent ? 0 : transferFrom(rule.vault_code);
    const accepting = rule.accepting_new_cards !== false;
    const available = isCurrent || accepting;
    return {
      ...net,
      vaultCode: rule.vault_code,
      displayName: VAULT_LABELS[rule.vault_code] ?? rule.display_name,
      transferCost: tCost,
      netAfterTransfer: round2(Math.max(0, net.netPayout - tCost)),
      isCurrent,
      available,
      unavailableReason: available ? null : NOT_ACCEPTING_LABEL,
    };
  });
}

function sortOptions(options: ExitVaultOption[]) {
  options.sort(
    (a, b) =>
      Number(b.available) - Number(a.available) ||
      b.netAfterTransfer - a.netAfterTransfer ||
      Number(b.isCurrent) - Number(a.isCurrent),
  );
}

export function findOptimalExitForCustody(
  grossValue: number,
  start: CustodyInput,
  feeRules: FeeRuleSet = DEFAULT_FEE_RULES,
  override?: FeeOverrideFields | null,
): CustodyExitRecommendation {
  const rules = rulesList(feeRules);
  const published = publishedFeeVault(start);
  const known = feesAreKnown(start, override);

  if (published) {
    const rec = findOptimalExitVault(grossValue, published, rules);
    return { ...rec, feesKnown: true, feeSourceVault: published, feesUnknownLabel: null };
  }

  if (overrideHasSellerFee(override) && override) {
    const gross = Math.max(0, Number(grossValue) || 0);
    const feePct = Number(override.seller_fee_pct) || 0;
    const feeAmount = round2(gross * feePct);
    const flatDeductions = round2((Number(override.flat_fee) || 0) + (Number(override.shipping_deduction) || 0));
    const netPayout = gross === 0 ? 0 : round2(Math.max(0, gross - feeAmount - flatDeductions));
    const withdrawal = Number(override.withdrawal_fee) || 0;
    const options = sellThroughOptions(
      gross,
      rules,
      (to) => round2(withdrawal + (to === "physical" ? 0 : moveInCostFor(to))),
      null, // never treat Your safe as current just because the fallback column is physical
    );
    const current: ExitVaultOption = {
      grossValue: round2(gross),
      feePct,
      feeAmount,
      flatDeductions,
      netPayout,
      effectiveTakeHomePct: gross > 0 ? round2((netPayout / gross) * 100) : 0,
      vaultCode: "physical",
      displayName: displayLocationLabel(start),
      transferCost: 0,
      netAfterTransfer: netPayout,
      isCurrent: true,
      available: true,
      unavailableReason: null,
    };
    const ranked = [...options];
    sortOptions(ranked);
    const best = ranked.find((o) => o.available) ?? current;
    const uplift = round2(best.netAfterTransfer - current.netAfterTransfer);
    return {
      currentVault: "physical",
      current,
      best: uplift > 0 ? best : current,
      options: [current, ...ranked],
      upliftVsCurrent: Math.max(0, uplift),
      shouldMove: !best.isCurrent && uplift >= 5 && uplift >= gross * 0.005,
      feesKnown: true,
      feeSourceVault: null,
      feesUnknownLabel: null,
    };
  }

  // Fees unknown: list published sell-through destinations, but do not invent a
  // current-location payout and do not recommend a move.
  const gross = Math.max(0, Number(grossValue) || 0);
  const options = sellThroughOptions(
    gross,
    rules,
    (to) => (to === "physical" ? 0 : moveInCostFor(to)),
    null,
  );
  sortOptions(options);
  const current: ExitVaultOption = {
    grossValue: round2(gross),
    feePct: 0,
    feeAmount: 0,
    flatDeductions: 0,
    netPayout: 0,
    effectiveTakeHomePct: 0,
    vaultCode: "physical",
    displayName: displayLocationLabel(start),
    transferCost: 0,
    netAfterTransfer: 0,
    isCurrent: true,
    available: true,
    unavailableReason: FEES_UNKNOWN_LABEL,
  };
  return {
    currentVault: "physical",
    current,
    best: current,
    options: [current, ...options],
    upliftVsCurrent: 0,
    shouldMove: false,
    feesKnown: false,
    feeSourceVault: null,
    feesUnknownLabel: FEES_UNKNOWN_LABEL,
  };
}

