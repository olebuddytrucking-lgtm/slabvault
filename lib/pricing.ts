import "server-only";
import { unstable_cache } from "next/cache";
import { FOUNDING_MEMBER_SEATS, TIER_PRICING } from "@/lib/constants";
import { env, isBillingConfigured } from "@/lib/env";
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
  foundingSeatsLeft: number | null;
}

const fallback = (tier: "pro" | "flipper"): PlanPrice => ({ amount: TIER_PRICING[tier].price.replace("/mo", ""), interval: "month", live: false });

const fmt = (cents: number | null | undefined, currency: string) =>
  cents == null ? null : new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase(), minimumFractionDigits: cents % 100 === 0 ? 0 : 2 }).format(cents / 100);

/** Live plan prices + Founding Member seats left, read from Stripe and cached for an hour. */
export const getPublicPricing = unstable_cache(
  async (): Promise<PublicPricing> => {
    const out: PublicPricing = { pro: fallback("pro"), flipper: fallback("flipper"), billingEnabled: isBillingConfigured(), foundingSeatsLeft: null };
    const stripe = getStripe();
    const ids = { pro: env().STRIPE_PRICE_PRO, flipper: env().STRIPE_PRICE_FLIPPER };
    if (!stripe) return out;
    try {
      let paid = 0;
      for (const tier of ["pro", "flipper"] as const) {
        const id = ids[tier];
        if (!id) continue;
        const p = await stripe.prices.retrieve(id);
        const amount = fmt(p.unit_amount, p.currency);
        if (amount && p.active) out[tier] = { amount, interval: p.recurring?.interval ?? "month", live: true };
        const subs = await stripe.subscriptions.list({ price: id, status: "all", limit: 100 });
        paid += subs.data.filter((s) => ["active", "trialing", "past_due"].includes(s.status)).length;
      }
      out.foundingSeatsLeft = Math.max(0, FOUNDING_MEMBER_SEATS - paid);
    } catch (err) {
      console.error("[pricing] Stripe read failed, using defaults:", err instanceof Error ? err.message : err);
    }
    return out;
  },
  ["public-pricing-v1"],
  { revalidate: 3600 },
);
