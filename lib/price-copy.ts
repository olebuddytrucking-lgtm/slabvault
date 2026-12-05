import { TIER_PRICING } from "@/lib/constants";

/** Display a plan price like "$14.99/mo" from a Stripe (or fallback) amount and interval. */
export function planIntervalSuffix(interval: string): string {
  if (interval === "month") return "/mo";
  if (interval === "year") return "/yr";
  if (interval === "week") return "/wk";
  if (interval === "day") return "/day";
  return ` per ${interval}`;
}

export function formatPlanPriceLabel(amount: string, interval: string): string {
  return `${amount}${planIntervalSuffix(interval)}`;
}

/** Fallback labels from code constants when live Stripe prices aren't in hand. */
export const DEFAULT_PRO_PRICE_LABEL = TIER_PRICING.pro.price;
export const DEFAULT_FLIPPER_PRICE_LABEL = TIER_PRICING.flipper.price;

/**
 * Founding Member is not its own SKU: checkout uses the Collector Pro or Flipper
 * price, and the founding_member flag locks that plan's then-current price.
 */
export function foundingPriceLockSentence(proLabel: string, flipperLabel: string): string {
  return `Founding Members lock in the price of the plan they choose — Collector Pro at ${proLabel} or Flipper at ${flipperLabel} — for as long as they stay subscribed.`;
}
