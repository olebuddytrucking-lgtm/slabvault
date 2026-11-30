import "server-only";
import type Stripe from "stripe";
import { env } from "@/lib/env";
import { getStripe, tierForPriceId } from "@/lib/stripe";

// ─────────────────────────────────────────────────────────────────────────────
// Founding Members: the flag lives on the Stripe subscription
// (metadata.founding_member = "true"), set at checkout while seats are left.
// A seat is "taken" only while that subscription is live, so a spot reopens
// automatically when a founding member cancels (status → canceled).
// Read-only: nothing here writes to Stripe.
// ─────────────────────────────────────────────────────────────────────────────

import { FOUNDING_METADATA_KEY, holdsFoundingSeat, LIVE_SUB_STATUSES, seatsLeftFrom } from "@/lib/founding-rules";
export { FOUNDING_METADATA_KEY, holdsFoundingSeat, LIVE_SUB_STATUSES, seatsLeftFrom };

const legacyCutoff = (): Date | null => {
  const raw = env().FOUNDING_LEGACY_BEFORE;
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
};

export interface PaidSubscriptionRow {
  id: string;
  customerEmail: string | null;
  plan: "pro" | "flipper" | "unknown";
  status: string;
  startedAt: string; // ISO
  founding: boolean;
  cancelAtPeriodEnd: boolean;
}

/** All live paid subscriptions (read-only). Null when Stripe isn't configured or can't be read. */
export async function listPaidSubscriptions(): Promise<PaidSubscriptionRow[] | null> {
  const stripe = getStripe();
  if (!stripe) return null;
  const opts = { foundingPriceId: env().FOUNDING_PRICE_ID, legacyBefore: legacyCutoff() };
  const rows: PaidSubscriptionRow[] = [];
  try {
    for await (const sub of stripe.subscriptions.list({ status: "all", limit: 100, expand: ["data.customer"] })) {
      if (!(LIVE_SUB_STATUSES as readonly string[]).includes(sub.status)) continue;
      const priceIds = sub.items.data.map((i) => i.price.id);
      const tier = priceIds.map((p) => tierForPriceId(p)).find(Boolean) ?? null;
      const customer = typeof sub.customer === "object" && sub.customer && !("deleted" in sub.customer && sub.customer.deleted) ? (sub.customer as Stripe.Customer) : null;
      rows.push({
        id: sub.id,
        customerEmail: customer?.email ?? null,
        plan: tier ?? "unknown",
        status: sub.status,
        startedAt: new Date((sub.start_date ?? sub.created) * 1000).toISOString(),
        founding: holdsFoundingSeat({ status: sub.status, created: sub.created, metadata: sub.metadata, priceIds }, opts),
        cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end),
      });
    }
  } catch (err) {
    console.error("[founding] Stripe read failed:", err instanceof Error ? err.message : err);
    return null;
  }
  return rows.sort((a, b) => a.startedAt.localeCompare(b.startedAt));
}

/** Founding seats left right now (uncached). Null when Stripe can't be read. */
export async function foundingSeatsLeftNow(): Promise<number | null> {
  const stripe = getStripe();
  if (!stripe) return null;
  const opts = { foundingPriceId: env().FOUNDING_PRICE_ID, legacyBefore: legacyCutoff() };
  const prices = [env().STRIPE_PRICE_PRO, env().STRIPE_PRICE_FLIPPER, env().FOUNDING_PRICE_ID].filter((p): p is string => Boolean(p));
  if (!prices.length) return null;
  try {
    const seen = new Set<string>();
    let count = 0;
    for (const price of new Set(prices)) {
      for await (const sub of stripe.subscriptions.list({ price, status: "all", limit: 100 })) {
        if (seen.has(sub.id)) continue;
        seen.add(sub.id);
        const priceIds = sub.items.data.map((i) => i.price.id);
        if (holdsFoundingSeat({ status: sub.status, created: sub.created, metadata: sub.metadata, priceIds }, opts)) count++;
      }
    }
    return seatsLeftFrom(count);
  } catch (err) {
    console.error("[founding] seat count failed:", err instanceof Error ? err.message : err);
    return null;
  }
}
