"use server";

import { z } from "zod";
import { env } from "@/lib/env";
import { requireSession } from "@/lib/data";
import { buildPaymentLinkUrl, getStripe, paymentLinkForTier, priceIdForTier, tierForPriceId } from "@/lib/stripe";
import { errorMessage } from "@/lib/utils";
import type { ActionResult } from "@/types/database";

const CheckoutSchema = z.object({
  priceId: z.string().min(2).max(100),
  userId: z.string().uuid(),
  userEmail: z.string().email().or(z.literal("")),
});

async function appOrigin() {
  const configured = env().NEXT_PUBLIC_APP_URL;
  if (configured) return configured.replace(/\/$/, "");
  const { headers } = await import("next/headers");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/**
 * Creates a Stripe Checkout Session (subscription) and returns its URL.
 * Falls back to a Stripe Payment Link when the API path isn't configured or fails.
 *
 * `priceId` may be a Stripe Price ID (price_…) or a plan code ("pro" / "flipper").
 * `userId` must match the signed-in user — the server never trusts it blindly.
 */
export async function createCheckoutSession(
  priceId: string,
  userId: string,
  userEmail: string,
  opts: { founding?: boolean } = {},
): Promise<ActionResult<{ url: string; via: "checkout" | "payment_link" }>> {
  const parsed = CheckoutSchema.safeParse({ priceId, userId, userEmail });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid checkout request" };

  try {
    const session = await requireSession();
    if (session.userId !== parsed.data.userId) return { ok: false, error: "You can only start checkout for your own account." };

    const tier = tierForPriceId(parsed.data.priceId);
    if (!tier) return { ok: false, error: "Unknown plan." };

    const profile = await session.store.getProfile(session.userId, session.email);
    if (profile.tier === tier) return { ok: false, error: "You're already on this plan." };
    const email = session.email ?? (parsed.data.userEmail || null);

    const stripe = getStripe();
    // Founding Member price (Pro features) when configured; otherwise the normal plan price.
    const foundingPrice = opts.founding && tier === "pro" ? env().FOUNDING_PRICE_ID : undefined;
    const price = foundingPrice ?? priceIdForTier(tier);
    let checkoutError: string | null = null;

    if (stripe && price) {
      try {
        const origin = await appOrigin();
        const checkout = await stripe.checkout.sessions.create({
          mode: "subscription",
          line_items: [{ price, quantity: 1 }],
          client_reference_id: session.userId,
          metadata: { user_id: session.userId, tier },
          subscription_data: { metadata: { user_id: session.userId, tier } },
          ...(profile.stripe_customer_id ? { customer: profile.stripe_customer_id } : email ? { customer_email: email } : {}),
          allow_promotion_codes: true,
          billing_address_collection: "auto",
          success_url: `${origin}/?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
          cancel_url: `${origin}/?checkout=cancelled`,
        });
        if (checkout.url) return { ok: true, data: { url: checkout.url, via: "checkout" } };
        checkoutError = "Stripe returned no checkout URL.";
      } catch (err) {
        checkoutError = errorMessage(err);
        console.error("[billing] checkout session failed, trying payment link:", checkoutError);
      }
    }

    const link = paymentLinkForTier(tier);
    if (link) return { ok: true, data: { url: buildPaymentLinkUrl(link, session.userId, email), via: "payment_link" } };

    return {
      ok: false,
      error: checkoutError ?? "Billing isn't configured yet. Add STRIPE_SECRET_KEY + STRIPE_PRICE_* or a STRIPE_PAYMENT_LINK_* to .env.local.",
    };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/** Stripe Customer Portal: change plan, update card, cancel. */
export async function createBillingPortalSession(): Promise<ActionResult<{ url: string }>> {
  try {
    const session = await requireSession();
    const stripe = getStripe();
    if (!stripe) return { ok: false, error: "Billing isn't configured." };
    const profile = await session.store.getProfile(session.userId, session.email);
    if (!profile.stripe_customer_id) return { ok: false, error: "No subscription found for this account yet." };
    const portal = await stripe.billingPortal.sessions.create({ customer: profile.stripe_customer_id, return_url: `${await appOrigin()}/` });
    return { ok: true, data: { url: portal.url } };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}
