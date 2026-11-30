import "server-only";
import { unstable_cache } from "next/cache";
import { TIER_PRICING } from "@/lib/constants";
import { env, isBillingConfigured } from "@/lib/env";
import { foundingSeatsLeftNow } from "@/lib/founding";
import { getStripe } from "@/lib/stripe";

export interface PlanPrice {
  amount: string; // "$14.99"
  interval: string; // "month"
  live: boolean; // read from Stripe (vs. fallback constant)
}

export interface PublicPricing {
  pro: PlanPrice;
  flipper: PlanPrice;
  billingEnabled: boolean;
  /** Founding seats left (null = couldn't read Stripe → offer hidden, never guessed). */
  foundingSeatsLeft: number | null;
  /** When the seat count was read from Stripe (ISO). Shows the cache age on the live page. */
  foundingCheckedAt: string | null;
}

export const PRICING_CACHE_TAG = "public-pricing";

const fallback = (tier: "pro" | "flipper"): PlanPrice => ({ amount: TIER_PRICING[tier].price.replace("/mo", ""), interval: "month", live: false });

const fmt = (cents: number | null | undefined, currency: string) =>
  cents == null ? null : new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase(), minimumFractionDigits: cents % 100 === 0 ? 0 : 2 }).format(cents / 100);

/**
 * Live plan prices + Founding Member seats left, cached for 5 minutes and
 * revalidated by the Stripe webhook. Seats count only live subscriptions
 * flagged founding_member (see lib/founding.ts), so a cancel reopens a spot.
 */
export const getPublicPricing = unstable_cache(
  async (): Promise<PublicPricing> => {
    const out: PublicPricing = { pro: fallback("pro"), flipper: fallback("flipper"), billingEnabled: isBillingConfigured(), foundingSeatsLeft: null, foundingCheckedAt: null };
    const stripe = getStripe();
    if (stripe) {
      try {
        for (const tier of ["pro", "flipper"] as const) {
          const id = tier === "pro" ? env().STRIPE_PRICE_PRO : env().STRIPE_PRICE_FLIPPER;
          if (!id) continue;
          const p = await stripe.prices.retrieve(id);
          const amount = fmt(p.unit_amount, p.currency);
          if (amount && p.active) out[tier] = { amount, interval: p.recurring?.interval ?? "month", live: true };
        }
      } catch (err) {
        console.error("[pricing] Stripe price read failed, using defaults:", err instanceof Error ? err.message : err);
      }
      out.foundingSeatsLeft = await foundingSeatsLeftNow();
      if (out.foundingSeatsLeft != null) out.foundingCheckedAt = new Date().toISOString();
    }
    return out;
  },
  ["public-pricing-v3"],
  { revalidate: 300, tags: [PRICING_CACHE_TAG] },
);
