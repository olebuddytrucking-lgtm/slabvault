import "server-only";
import { unstable_cache } from "next/cache";
import { FOUNDING_MEMBER_SEATS, TIER_PRICING } from "@/lib/constants";
import { env, isBillingConfigured, isSupabaseConfigured } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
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

/** Paid members recorded in our database (profiles on a paid tier). Null if unavailable. */
async function paidMembersInDb(): Promise<number | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const { count, error } = await createSupabaseAdminClient()
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .in("tier", ["pro", "flipper"]);
    if (error) throw new Error(error.message);
    return count ?? 0;
  } catch (err) {
    console.error("[pricing] paid-member count failed:", err instanceof Error ? err.message : err);
    return null;
  }
}

/**
 * Live plan prices + Founding Member seats left, cached for 5 minutes.
 * Seats taken = the larger of (live Stripe subscriptions on the plan prices) and
 * (paid profiles in the DB), so the counter is right even if one source lags.
 * If neither source can be read, the counter is hidden rather than guessed.
 */
export const getPublicPricing = unstable_cache(
  async (): Promise<PublicPricing> => {
    const out: PublicPricing = { pro: fallback("pro"), flipper: fallback("flipper"), billingEnabled: isBillingConfigured(), foundingSeatsLeft: null };
    const stripe = getStripe();
    const ids = { pro: env().STRIPE_PRICE_PRO, flipper: env().STRIPE_PRICE_FLIPPER };
    let stripePaid: number | null = null;
    if (stripe) {
      try {
        let paid = 0;
        for (const tier of ["pro", "flipper"] as const) {
          const id = ids[tier];
          if (!id) continue;
          const p = await stripe.prices.retrieve(id);
          const amount = fmt(p.unit_amount, p.currency);
          if (amount && p.active) out[tier] = { amount, interval: p.recurring?.interval ?? "month", live: true };
          for await (const sub of stripe.subscriptions.list({ price: id, status: "all", limit: 100 })) {
            if (["active", "trialing", "past_due"].includes(sub.status)) paid++;
          }
        }
        stripePaid = paid;
      } catch (err) {
        console.error("[pricing] Stripe read failed, using defaults:", err instanceof Error ? err.message : err);
      }
    }
    const dbPaid = await paidMembersInDb();
    if (stripePaid != null || dbPaid != null) {
      out.foundingSeatsLeft = Math.max(0, FOUNDING_MEMBER_SEATS - Math.max(stripePaid ?? 0, dbPaid ?? 0));
    }
    return out;
  },
  ["public-pricing-v2"],
  { revalidate: 300 },
);
