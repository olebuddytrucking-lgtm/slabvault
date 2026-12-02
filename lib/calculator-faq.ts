// FAQ copy for /calculator. Every dollar figure here comes from config/fees.ts and the same fee engine the
// table uses (findOptimalExitVault), so the FAQ and the table cannot drift apart.
import { PLATFORM_FEES } from "@/config/fees";
import { findOptimalExitVault } from "@/lib/services/fee-engine";
import { formatUsd } from "@/lib/utils";
import type { VaultCode, VaultFeeRule } from "@/types/database";

/** The example sale price used by the table's "Net on $1,000 from your safe" column and the FAQ. */
export const FAQ_EXAMPLE_PRICE = 1000;

export function feeSummary(r: VaultFeeRule): string {
  const base = `${(r.seller_fee_pct * 100).toFixed(2).replace(/\.00$/, "")}%`;
  const tier =
    r.high_value_threshold != null && r.high_value_fee_pct != null
      ? `, ${(r.high_value_fee_pct * 100).toFixed(2).replace(/\.00$/, "")}% at ${formatUsd(r.high_value_threshold, { whole: true })}+`
      : "";
  const extras = [r.flat_fee > 0 && `${formatUsd(r.flat_fee)} flat fee`, r.shipping_deduction > 0 && `${formatUsd(r.shipping_deduction)} shipping`, r.withdrawal_fee > 0 && `${formatUsd(r.withdrawal_fee)} to withdraw`]
    .filter(Boolean)
    .join(", ");
  return `${base}${tier}${extras ? `; ${extras}` : ""}`;
}

/** Net after fees AND move costs for a slab starting in `from`, sold through each platform (same as the table). */
export function netByExit(rules: VaultFeeRule[], from: VaultCode = "physical", price = FAQ_EXAMPLE_PRICE) {
  const rec = findOptimalExitVault(price, from, rules);
  return Object.fromEntries(rec.options.map((o) => [o.vaultCode, o])) as Record<VaultCode, (typeof rec.options)[number]>;
}

export function buildCalculatorFaqs(rules: VaultFeeRule[]): { q: string; a: string }[] {
  const byCode = Object.fromEntries(rules.map((r) => [r.vault_code, r])) as Record<VaultCode, VaultFeeRule | undefined>;
  const price = formatUsd(FAQ_EXAMPLE_PRICE, { whole: true });
  const fromSafe = netByExit(rules, "physical");
  const fromPsa = netByExit(rules, "psa_vault");
  const move = formatUsd(PLATFORM_FEES.psa_vault.moveInCost);
  const psaWithdraw = formatUsd(Number(byCode.psa_vault?.withdrawal_fee ?? PLATFORM_FEES.psa_vault.withdrawalFee));
  const net = (m: typeof fromSafe, c: VaultCode) => formatUsd(m[c].netAfterTransfer);

  return [
    {
      q: "What are PSA Vault seller fees vs eBay Vault fees?",
      a: `In SlabVault's current schedule, PSA Vault charges ${byCode.psa_vault ? feeSummary(byCode.psa_vault) : "a tiered seller fee"}, and eBay Vault charges ${byCode.ebay_vault ? feeSummary(byCode.ebay_vault) : "a tiered final value fee"}. Example: a ${price} slab starting in your safe nets about ${net(fromSafe, "psa_vault")} through PSA Vault vs ${net(fromSafe, "ebay_vault")} through eBay Vault, after an estimated ${move} insured shipping to move it in (the same numbers as the table). If the slab is already in PSA Vault, selling there nets ${net(fromPsa, "psa_vault")} with nothing to move; sending it to eBay Vault instead nets ${net(fromPsa, "ebay_vault")} after the ${psaWithdraw} PSA withdrawal and the ${move} move.`,
    },
    {
      q: "How much does Courtyard take on a buyback?",
      a: `The calculator models Courtyard at ${byCode.courtyard ? feeSummary(byCode.courtyard) : "a flat marketplace fee"}, so a ${price} slab starting in your safe nets about ${net(fromSafe, "courtyard")} after the estimated ${move} insured shipping to send it in (the same number as the table). From PSA Vault it nets ${net(fromPsa, "courtyard")}, because the ${psaWithdraw} PSA withdrawal is added to the ${move} move.`,
    },
    {
      q: "Is it cheaper to sell a slab from my safe on eBay?",
      a: `Selling it yourself on eBay is modeled at ${byCode.physical ? feeSummary(byCode.physical) : "eBay's standard trading card fee plus shipping"}, about ${net(fromSafe, "physical")} net on ${price}, with no move cost because the slab is already with you. Vault platforms often net more on higher-value cards, but moving a slab costs the ${move} estimated insured shipping (plus ${psaWithdraw} to take it out of PSA Vault), so check the table for your price.`,
    },
    {
      q: "Do these fees differ for Pokémon cards vs sports cards?",
      a: "Not in the schedules this calculator uses: graded Pokémon / TCG slabs and graded sports cards are charged the same seller fee tiers on these platforms. Always confirm current terms with each platform before you sell.",
    },
  ];
}

