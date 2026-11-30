"use server";

import { z } from "zod";
import { requireSession, getSystemStore } from "@/lib/data";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env";
import { deleteAccountAndData } from "@/lib/services/account-deletion";
import { getStripe, tierForPriceId } from "@/lib/stripe";
import { errorMessage } from "@/lib/utils";
import type { ActionResult, Tier } from "@/types/database";

/** Settings → "Delete my account and data". Requires typing DELETE. */
export async function deleteMyAccount(confirm: string): Promise<ActionResult<null>> {
  try {
    if (z.literal("DELETE").safeParse(confirm.trim().toUpperCase()).success === false) return { ok: false, error: 'Type DELETE to confirm.' };
    const s = await requireSession();
    await deleteAccountAndData(s.store, s.userId, s.email);
    if (isSupabaseConfigured()) {
      const client = await createSupabaseServerClient();
      await client.auth.signOut().catch(() => undefined);
    }
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/**
 * "Restore purchase": re-reads the subscription from Stripe (by saved customer,
 * else by account email) and re-syncs the plan. Read-only on Stripe.
 */
export async function restorePurchase(): Promise<ActionResult<{ tier: Tier }>> {
  try {
    const s = await requireSession();
    const stripe = getStripe();
    if (!stripe) return { ok: false, error: "Billing isn't configured." };
    const profile = await s.store.getProfile(s.userId, s.email);
    let customerIds: string[] = profile.stripe_customer_id ? [profile.stripe_customer_id] : [];
    if (!customerIds.length && s.email) customerIds = (await stripe.customers.list({ email: s.email, limit: 5 })).data.map((c) => c.id);
    for (const customer of customerIds) {
      const subs = await stripe.subscriptions.list({ customer, status: "all", limit: 10 });
      const live = subs.data.find((x) => ["active", "trialing", "past_due"].includes(x.status));
      const tier = live ? (tierForPriceId(live.items.data[0]?.price.id) ?? (live.metadata?.tier === "flipper" ? "flipper" : live.metadata?.tier === "pro" ? "pro" : null)) : null;
      if (tier) {
        await getSystemStore().setTier(s.userId, tier, customer);
        return { ok: true, data: { tier } };
      }
    }
    return { ok: false, error: "We couldn't find an active subscription for this account's email." };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}
