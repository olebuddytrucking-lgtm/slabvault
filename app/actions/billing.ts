"use server";

import { z } from "zod";
import { returnOrigin } from "@/lib/site";
import { FOUNDING_METADATA_KEY, foundingSeatsLeftNow } from "@/lib/founding";
import { requireSession } from "@/lib/data";
import { buildPaymentLinkUrl, getStripe, paymentLinkForTier, priceIdForTier, tierForPriceId } from "@/lib/stripe";
import { errorMessage } from "@/lib/utils";
import type { ActionResult } from "@/types/database";
import { TWA_PURCHASE_UNAVAILABLE, isTwaFromCookies } from "@/lib/twa";

const CheckoutSchema = z.object({
  priceId: z.string().min(2).max(100),
  userId: z.string().uuid(),
  userEmail: z.string().email().or(z.literal("")),
});

/** Stripe success/cancel/portal return base: NEXT_PUBLIC_SITE_URL on Production, the preview host on Preview. */
async function appOrigin() {
  const { headers } = await import("next/headers");
  let h: Headers | null = null;
  try {
    h = await headers();
  } catch {
    h = null;
  }
  return returnOrigin(h);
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
): Promise<ActionResult<{ url: string; via: "checkout" | "payment_link" }>> {
  const parsed = CheckoutSchema.safeParse({ priceId, userId, userEmail });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid checkout request" };

  try {
    if (await isTwaFromCookies()) return { ok: false, error: TWA_PURCHASE_UNAVAILABLE };
    const session = await requireSession();
    if (session.userId !== parsed.data.userId) return { ok: false, error: "You can only start checkout for your own account." };

    const tier = tierForPriceId(parsed.data.priceId);
    if (!tier) return { ok: false, error: "Unknown plan." };

    const profile = await session.store.getProfile(session.userId, session.email);
    if (profile.tier === tier) return { ok: false, error: "You're already on this plan." };
    const email = session.email ?? (parsed.data.userEmail || null);

    const stripe = getStripe();
    const price = priceIdForTier(tier);
    let checkoutError: string | null = null;

    if (stripe && price) {
      try {
        const origin = await appOrigin();
        // Founding Member: flag the subscription while seats are left (read-only count first).
        const seatsLeft = await foundingSeatsLeftNow();
        const founding: Record<string, string> = seatsLeft != null && seatsLeft > 0 ? { [FOUNDING_METADATA_KEY]: "true" } : {};
        const checkout = await stripe.checkout.sessions.create({
          mode: "subscription",
          line_items: [{ price, quantity: 1 }],
          client_reference_id: session.userId,
          metadata: { user_id: session.userId, tier },
          subscription_data: { metadata: { user_id: session.userId, tier, ...founding } },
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
    if (await isTwaFromCookies()) return { ok: false, error: TWA_PURCHASE_UNAVAILABLE };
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
