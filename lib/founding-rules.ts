import { FOUNDING_MEMBER_SEATS } from "@/lib/constants";

/** Pure Founding-seat rules (no Stripe calls). A seat is held only while the subscription is live. */
export const LIVE_SUB_STATUSES = ["active", "trialing", "past_due"] as const;
export const FOUNDING_METADATA_KEY = "founding_member";

export interface SubscriptionLike {
  status: string;
  created: number; // unix seconds
  metadata?: Record<string, string> | null;
  priceIds: string[];
}

/** Pure rule (unit-tested): does this subscription hold a Founding seat right now? */
export function holdsFoundingSeat(
  sub: SubscriptionLike,
  opts: { foundingPriceId?: string; legacyBefore?: Date | null } = {},
): boolean {
  if (!(LIVE_SUB_STATUSES as readonly string[]).includes(sub.status)) return false;
  if (sub.metadata?.[FOUNDING_METADATA_KEY] === "true") return true;
  if (opts.foundingPriceId && sub.priceIds.includes(opts.foundingPriceId)) return true;
  // Subscribers from before the flag existed count as founders (Trever's rule).
  if (opts.legacyBefore && sub.created * 1000 < opts.legacyBefore.getTime()) return true;
  return false;
}

/** Minimal shape of a Stripe subscription that the seat counter reads. */
export interface StripeSubLike {
  id: string;
  status: string;
  created: number;
  metadata?: Record<string, string> | null;
  items: { data: { price: { id: string } }[] };
}

/**
 * Counts Founding seats held across one or more Stripe subscription lists (one list per price),
 * de-duplicating subscriptions that appear in several lists. Pure: the caller passes the lists,
 * so tests can feed mocked Stripe pages.
 */
export async function countFoundingSeats(
  lists: AsyncIterable<StripeSubLike>[],
  opts: { foundingPriceId?: string; legacyBefore?: Date | null } = {},
): Promise<number> {
  const seen = new Set<string>();
  let count = 0;
  for (const list of lists) {
    for await (const sub of list) {
      if (seen.has(sub.id)) continue;
      seen.add(sub.id);
      const priceIds = sub.items.data.map((i) => i.price.id);
      if (holdsFoundingSeat({ status: sub.status, created: sub.created, metadata: sub.metadata, priceIds }, opts)) count++;
    }
  }
  return count;
}

export function seatsLeftFrom(foundingCount: number, seats = FOUNDING_MEMBER_SEATS) {
  return Math.max(0, seats - foundingCount);
}

