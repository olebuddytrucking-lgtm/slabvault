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

export function seatsLeftFrom(foundingCount: number, seats = FOUNDING_MEMBER_SEATS) {
  return Math.max(0, seats - foundingCount);
}

