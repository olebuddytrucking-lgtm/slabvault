import { NextResponse, type NextRequest } from "next/server";
import type Stripe from "stripe";
import { env } from "@/lib/env";
import { getSystemStore } from "@/lib/data";
import { customerIdOf, getStripe, tierForPriceId, type PaidTier } from "@/lib/stripe";
import { errorMessage } from "@/lib/utils";
import type { Tier } from "@/types/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const isPaidTier = (t: unknown): t is PaidTier => t === "pro" || t === "flipper";

/** Tier for a checkout: metadata first (our Checkout Sessions), else the line item price (Payment Links). */
async function tierForCheckout(stripe: Stripe, s: Stripe.Checkout.Session): Promise<PaidTier | null> {
  // Price ID on the paid line item is the source of truth. Metadata is only a
  // fallback when no recognized price is present (e.g. some Payment Links).
  const items = await stripe.checkout.sessions.listLineItems(s.id, { limit: 5 });
  for (const item of items.data) {
    const t = tierForPriceId(item.price?.id);
    if (t) return t;
  }
  if (isPaidTier(s.metadata?.tier)) return s.metadata.tier;
  return null;
}

function tierForSubscription(sub: Stripe.Subscription): Tier | "unchanged" {
  switch (sub.status) {
    case "active":
    case "trialing":
      return tierForPriceId(sub.items.data[0]?.price.id) ?? "unchanged";
    case "past_due":
      return "unchanged"; // grace period while Stripe retries the card
    default:
      return "free"; // canceled, unpaid, incomplete_expired, paused
  }
}

/**
 * Stripe → profiles.tier / profiles.stripe_customer_id sync.
 * Events: checkout.session.completed, customer.subscription.updated, customer.subscription.deleted, invoice.payment_failed
 * Endpoint: POST /api/webhooks/stripe
 */
export async function POST(req: NextRequest) {
  const stripe = getStripe();
  const secret = env().STRIPE_WEBHOOK_SECRET;
  if (!stripe || !secret) {
    return NextResponse.json({ error: "Stripe webhook not configured (STRIPE_SECRET_KEY / STRIPE_WEBHOOK_SECRET)." }, { status: 503 });
  }

  const signature = req.headers.get("stripe-signature");
  if (!signature) return NextResponse.json({ error: "Missing stripe-signature header" }, { status: 400 });

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(await req.text(), signature, secret);
  } catch (err) {
    return NextResponse.json({ error: `Signature verification failed: ${errorMessage(err)}` }, { status: 400 });
  }

  const store = getSystemStore();
  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const s = event.data.object;
        if (s.mode !== "subscription") break;
        const userId = s.client_reference_id ?? s.metadata?.user_id ?? null;
        const tier = await tierForCheckout(stripe, s);
        const customerId = customerIdOf(s.customer);
        if (!userId || !tier) {
          console.warn(`[stripe] checkout ${s.id} missing user (${userId}) or tier (${tier}); skipped`);
          break;
        }
        await store.setTier(userId, tier, customerId);
        console.info(`[stripe] ${userId} → ${tier} (customer ${customerId})`);
        break;
      }
      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        const sub = event.data.object;
        const customerId = customerIdOf(sub.customer);
        const tier = event.type === "customer.subscription.deleted" ? "free" : tierForSubscription(sub);
        if (tier === "unchanged" || !customerId) break;
        const userId = sub.metadata?.user_id;
        if (userId) await store.setTier(userId, tier, customerId);
        else await store.setTierByStripeCustomer(customerId, tier);
        console.info(`[stripe] customer ${customerId} → ${tier} (${event.type})`);
        break;
      }
      case "invoice.payment_failed": {
        // Plan stays during Stripe's retry window (subscription goes past_due → "unchanged").
        // If every retry fails Stripe cancels it and subscription.deleted moves the user to free.
        const inv = event.data.object;
        console.warn(`[stripe] payment failed for customer ${customerIdOf(inv.customer)} (attempt ${inv.attempt_count}); plan kept during retries`);
        break;
      }
      default:
        break;
    }
  } catch (err) {
    // 500 makes Stripe retry with backoff.
    console.error("[stripe] webhook handler error:", err);
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
