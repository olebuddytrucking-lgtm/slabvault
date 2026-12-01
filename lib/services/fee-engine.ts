// ─────────────────────────────────────────────────────────────────────────────
// Cross-Vault Net-Liquidation Fee Engine (pure, no I/O — safe on client & server)
// ─────────────────────────────────────────────────────────────────────────────
import { DEFAULT_FEE_RULES, VAULT_LABELS } from "@/lib/constants";
import { moveInCostFor } from "@/config/fees";
import { round2 } from "@/lib/utils";
import type {
  ExitVaultOption,
  ExitVaultRecommendation,
  NetLiquidationResult,
  VaultCode,
  VaultFeeRule,
} from "@/types/database";

export type FeeRuleSet = VaultFeeRule[] | Record<string, VaultFeeRule>;

function ruleFor(vaultCode: VaultCode, feeRules: FeeRuleSet): VaultFeeRule {
  const rule = Array.isArray(feeRules)
    ? feeRules.find((r) => r.vault_code === vaultCode)
    : feeRules[vaultCode];
  const fallback = DEFAULT_FEE_RULES.find((r) => r.vault_code === vaultCode);
  const resolved = rule ?? fallback;
  if (!resolved) throw new Error(`No fee rule configured for vault "${vaultCode}"`);
  return resolved;
}

/** Percentage fee for a sale price: bracketed by `high_value_threshold`. */
export function feePctFor(grossValue: number, rule: VaultFeeRule): number {
  if (rule.high_value_threshold != null && rule.high_value_fee_pct != null && grossValue >= rule.high_value_threshold) {
    return Number(rule.high_value_fee_pct);
  }
  return Number(rule.seller_fee_pct);
}

/**
 * Exact net payout if a slab with market value `grossValue` sells through `vaultCode`.
 * net = gross − gross × fee% − flat_fee − shipping_deduction   (never below 0)
 */
export function calculateNetLiquidation(
  grossValue: number,
  vaultCode: VaultCode,
  feeRules: FeeRuleSet = DEFAULT_FEE_RULES,
): NetLiquidationResult {
  const gross = Math.max(0, Number(grossValue) || 0);
  const rule = ruleFor(vaultCode, feeRules);
  const feePct = feePctFor(gross, rule);
  const feeAmount = round2(gross * feePct);
  const flatDeductions = round2(Number(rule.flat_fee) + Number(rule.shipping_deduction));
  const netPayout = gross === 0 ? 0 : round2(Math.max(0, gross - feeAmount - flatDeductions));
  return {
    grossValue: round2(gross),
    feePct,
    feeAmount,
    flatDeductions,
    netPayout,
    effectiveTakeHomePct: gross > 0 ? round2((netPayout / gross) * 100) : 0,
  };
}

/**
 * Cost to move a slab from one custody location to another before selling.
 * - Same location: free.
 * - Leaving a vault: that vault's withdrawal fee (PSA charges $5 retrieval).
 * - Arriving somewhere else: that platform's move-in cost from config/fees.ts
 *   (insured inbound shipping; $0 for your own safe). The physical rule's own
 *   $15 shipping deduction covers outbound shipping to the buyer.
 */
export function transferCost(
  from: VaultCode,
  to: VaultCode,
  feeRules: FeeRuleSet = DEFAULT_FEE_RULES,
  inboundShipping?: number,
): number {
  if (from === to) return 0;
  const withdrawal = Number(ruleFor(from, feeRules).withdrawal_fee) || 0;
  const inbound = to === "physical" ? 0 : (inboundShipping ?? moveInCostFor(to));
  return round2(withdrawal + inbound);
}

/**
 * Should the collector sell where the slab sits, or move it to the platform
 * with the highest net payout after fees AND transfer costs?
 */
export function findOptimalExitVault(
  grossValue: number,
  currentVault: VaultCode,
  allFeeRules: FeeRuleSet = DEFAULT_FEE_RULES,
): ExitVaultRecommendation {
  const rules: VaultFeeRule[] = Array.isArray(allFeeRules) ? allFeeRules : Object.values(allFeeRules);
  const vaults = rules.length > 0 ? rules : DEFAULT_FEE_RULES;

  const options: ExitVaultOption[] = vaults.map((rule) => {
    const net = calculateNetLiquidation(grossValue, rule.vault_code, vaults);
    const tCost = transferCost(currentVault, rule.vault_code, vaults);
    return {
      ...net,
      vaultCode: rule.vault_code,
      displayName: VAULT_LABELS[rule.vault_code] ?? rule.display_name,
      transferCost: tCost,
      netAfterTransfer: round2(Math.max(0, net.netPayout - tCost)),
      isCurrent: rule.vault_code === currentVault,
    };
  });

  options.sort((a, b) => b.netAfterTransfer - a.netAfterTransfer || Number(b.isCurrent) - Number(a.isCurrent));

  const current =
    options.find((o) => o.isCurrent) ??
    ({
      ...calculateNetLiquidation(grossValue, currentVault, vaults),
      vaultCode: currentVault,
      displayName: VAULT_LABELS[currentVault] ?? currentVault,
      transferCost: 0,
      netAfterTransfer: calculateNetLiquidation(grossValue, currentVault, vaults).netPayout,
      isCurrent: true,
    } satisfies ExitVaultOption);
  const best = options[0] ?? current;
  const uplift = round2(best.netAfterTransfer - current.netAfterTransfer);

  return {
    currentVault,
    current,
    best,
    options,
    upliftVsCurrent: uplift,
    // Only recommend a move when it's worth the hassle (≥ $5 and ≥ 0.5%).
    shouldMove: !best.isCurrent && uplift >= 5 && uplift >= grossValue * 0.005,
  };
}

export function bestPlaceToSell(
  slabs: { valuation: { exit: { best: { vaultCode: VaultCode; displayName: string; netAfterTransfer: number } } } }[],
  totalNet: number,
  optimizerUpliftTotal: number,
): { bestExitNet: number; bestExitLabel: string | null } {
  const totals = new Map<VaultCode, { label: string; net: number }>();
  for (const s of slabs) {
    const b = s.valuation.exit.best;
    const cur = totals.get(b.vaultCode) ?? { label: b.displayName, net: 0 };
    cur.net += b.netAfterTransfer;
    totals.set(b.vaultCode, cur);
  }
  let lead: { label: string; net: number } | null = null;
  for (const v of totals.values()) {
    if (!lead || v.net > lead.net) lead = v;
  }
  return { bestExitNet: round2(totalNet + optimizerUpliftTotal), bestExitLabel: lead?.label ?? null };
}
