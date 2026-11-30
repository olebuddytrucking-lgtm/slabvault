import { DEFAULT_FEE_RULES } from "@/lib/constants";
import { findOptimalExitVault } from "@/lib/services/fee-engine";
import type { VaultCode } from "@/types/database";

/** Example used by the homepage "Best place to sell" section: a $1,000 sports slab sitting in your own safe. */
export const SELL_EXAMPLE = { price: 1000, from: "physical" as VaultCode };

/**
 * Same engine and fee config as /calculator. Returns the full recommendation plus the spread between the
 * best and worst net payout (after move-in cost). The headline uses the spread rounded DOWN to whole dollars,
 * so "up to $X more" never claims more than the math shows.
 */
export function sellExample(price = SELL_EXAMPLE.price, from = SELL_EXAMPLE.from, rules = DEFAULT_FEE_RULES) {
  const rec = findOptimalExitVault(price, from, rules);
  const nets = rec.options.map((o) => o.netAfterTransfer);
  const best = Math.max(...nets);
  const worst = Math.min(...nets);
  const spread = Math.round((best - worst) * 100) / 100;
  return { rec, best, worst, spread, headlineDollars: Math.floor(spread) };
}
