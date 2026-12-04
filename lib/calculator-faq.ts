// FAQ copy for /calculator. Every dollar figure here comes from config/fees.ts and the same fee engine the
// table uses (findOptimalExitVault), so the FAQ and the table cannot drift apart.
import { FEES_LAST_CHECKED, PLATFORM_FEES, sellerFeeBandsText, withdrawalQuote } from "@/config/fees";
import { findOptimalExitVault } from "@/lib/services/fee-engine";
import { formatUsd } from "@/lib/utils";
import type { VaultCode, VaultFeeRule } from "@/types/database";

/** The example sale price used by the table's "Net on $1,000 from your safe" column and the FAQ. */
export const FAQ_EXAMPLE_PRICE = 1000;

export function feeSummary(r: VaultFeeRule): string {
  // PSA / eBay Vault: PSA's consignment grid from config (not the database row).
  const grid = sellerFeeBandsText(r.vault_code);
  if (grid) return grid;
  const base = `${(r.seller_fee_pct * 100).toFixed(2).replace(/\.00$/, "")}%`;
  const tier =
    r.high_value_threshold != null && r.high_value_fee_pct != null
      ? `, ${(r.high_value_fee_pct * 100).toFixed(2).replace(/\.00$/, "")}% at ${formatUsd(r.high_value_threshold, { whole: true })}+`
      : "";
  const extras = [r.flat_fee > 0 && `${formatUsd(r.flat_fee)} flat fee`, r.shipping_deduction > 0 && `${formatUsd(r.shipping_deduction)} shipping`, r.withdrawal_fee > 0 && !PLATFORM_FEES[r.vault_code]?.withdrawalSchedule && `${formatUsd(r.withdrawal_fee)} to withdraw`]
    .filter(Boolean)
    .join(", ");
  return `${base}${tier}${extras ? `; ${extras}` : ""}`;
}

/** Net after fees AND move costs for a slab starting in `from`, sold through each platform (same as the table). */
export function netByExit(rules: VaultFeeRule[], from: VaultCode = "physical", price = FAQ_EXAMPLE_PRICE) {
  const rec = findOptimalExitVault(price, from, rules);
  return Object.fromEntries(rec.options.map((o) => [o.vaultCode, o])) as Record<VaultCode, (typeof rec.options)[number]>;
}

const fmtChecked = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

export function buildCalculatorFaqs(rules: VaultFeeRule[]): { q: string; a: string }[] {
  const byCode = Object.fromEntries(rules.map((r) => [r.vault_code, r])) as Record<VaultCode, VaultFeeRule | undefined>;
  const price = formatUsd(FAQ_EXAMPLE_PRICE, { whole: true });
  const fromSafe = netByExit(rules, "physical");
  const fromPsa = netByExit(rules, "psa_vault");
  const fromCourtyard = netByExit(rules, "courtyard");
  const move = formatUsd(PLATFORM_FEES.psa_vault.moveInCost);
  // PSA withdrawal comes from PSA's published insured-shipping table for this slab's value, not a flat number.
  const psaQuote = withdrawalQuote("psa_vault", FAQ_EXAMPLE_PRICE)!;
  const psaWithdraw = formatUsd(psaQuote.total);
  const psaWithdrawDetail = `${formatUsd(psaQuote.shipping)} PSA insured shipping (published by PSA) plus ${formatUsd(psaQuote.earlyFee)} if it was vaulted under ${psaQuote.earlyWindowDays} days ago; ${formatUsd(psaQuote.afterWindowTotal)} after that`;
  const net = (m: typeof fromSafe, c: VaultCode) => formatUsd(m[c].netAfterTransfer);

  return [
    {
      q: "What are PSA Vault seller fees vs eBay Vault fees?",
      a: `In SlabVault's current schedule, PSA Vault charges ${byCode.psa_vault ? feeSummary(byCode.psa_vault) : "a tiered seller fee"}, and eBay Vault charges ${byCode.ebay_vault ? feeSummary(byCode.ebay_vault) : "a tiered final value fee"}. Example: a ${price} slab starting in your safe nets about ${net(fromSafe, "psa_vault")} through PSA Vault vs ${net(fromSafe, "ebay_vault")} through eBay Vault, after a ${move} estimate for insured shipping to move it in (the same numbers as the table). If the slab is already in PSA Vault, selling there nets ${net(fromPsa, "psa_vault")} with nothing to move; sending it to eBay Vault instead nets ${net(fromPsa, "ebay_vault")} after the ${psaWithdraw} PSA withdrawal (${psaWithdrawDetail}) and the ${move} move. Non-USD payouts carry Stripe's 1% currency-conversion fee. PSA changes its fees, so check PSA before you sell. eBay Vault sells through PSA consignment, so it uses the same grid; the ${move} move-in is an estimate.`,
    },
    {
      q: "How much does Courtyard take when I sell a slab?",
      a: `Courtyard charges ${byCode.courtyard ? feeSummary(byCode.courtyard) : "its marketplace fee"} on sales between collectors (Courtyard's marketplace guide, checked ${fmtChecked(FEES_LAST_CHECKED)}). Courtyard is not accepting new cards into its vault right now, so SlabVault does not rank it as a place to move a slab and sell. If a slab is already at Courtyard, a ${price} sale nets about ${net(fromCourtyard, "courtyard")} with nothing to move. Courtyard's instant buyback is a separate offer and is not included here.`,
    },
    {
      q: "Is it cheaper to sell a slab from my safe on eBay?",
      a: `Selling it yourself on eBay is modeled at ${byCode.physical ? feeSummary(byCode.physical) : "eBay's standard trading card fee plus shipping"}, about ${net(fromSafe, "physical")} net on ${price}, with no move cost because the slab is already with you. Vault platforms often net more on higher-value cards, but moving a slab costs a ${move} estimate for insured shipping (plus ${psaWithdraw} to take it out of PSA Vault: ${psaWithdrawDetail}), so check the table for your price.`,
    },
    {
      q: "Do these fees differ for Pokémon cards vs sports cards?",
      a: "Not in the schedules this calculator uses: graded Pokémon / TCG slabs and graded sports cards are charged the same seller fee tiers on these platforms. Always confirm current terms with each platform before you sell.",
    },
  ];
}

