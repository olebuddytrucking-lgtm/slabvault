import "server-only";
import Stripe from "stripe";
import { env } from "@/lib/env";
import type { Tier } from "@/types/database";

export type PaidTier = Exclude<Tier, "free">;

let client: Stripe | null = null;

/**
 * Lazy Stripe client. Nothing touches Stripe at import time, so `next build`
 * succeeds even when STRIPE_SECRET_KEY is missing.
 */
export function getStripe(): Stripe | null {
  const key = env().STRIPE_SECRET_KEY;
  if (!key) return null;
  return (client ??= new Stripe(key, { appInfo: { name: "SlabVault", url: env().NEXT_PUBLIC_APP_URL } }));
}

export function priceIdForTier(tier: PaidTier): string | undefined {
  return tier === "pro" ? env().STRIPE_PRICE_PRO : env().STRIPE_PRICE_FLIPPER;
}

export function paymentLinkForTier(tier: PaidTier): string | undefined {
  return tier === "pro" ? env().STRIPE_PAYMENT_LINK_PRO : env().STRIPE_PAYMENT_LINK_FLIPPER;
}

/** Accepts a Stripe Price ID or a plan code ("pro" / "flipper"). */
export function tierForPriceId(priceId: string | null | undefined): PaidTier | null {
  if (!priceId) return null;
  if (priceId === "pro" || priceId === "flipper") return priceId;
  if (priceId === env().STRIPE_PRICE_PRO) return "pro";
  if (priceId === env().STRIPE_PRICE_FLIPPER) return "flipper";
  if (env().FOUNDING_PRICE_ID && priceId === env().FOUNDING_PRICE_ID) return "pro";
  return null;
}

/** Payment Link URL with the user pre-attached so the webhook can map the payment back to them. */
export function buildPaymentLinkUrl(link: string, userId: string, email: string | null) {
  const url = new URL(link);
  url.searchParams.set("client_reference_id", userId);
  if (email) url.searchParams.set("prefilled_email", email);
  return url.toString();
}

export const customerIdOf = (c: string | Stripe.Customer | Stripe.DeletedCustomer | null | undefined) =>
  c == null ? null : typeof c === "string" ? c : c.id;
