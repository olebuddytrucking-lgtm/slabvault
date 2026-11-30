import "server-only";
import type { DataStore } from "@/lib/data/store";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env";
import { getStripe } from "@/lib/stripe";

/**
 * "Delete my account and data": cancels any active subscription (so they're not
 * billed again), removes Grade Check photos + rows, then deletes the auth user —
 * which cascades to profiles, user_slabs, watchlist, extension tokens, etc.
 */
export async function deleteAccountAndData(store: DataStore, userId: string, email: string | null): Promise<void> {
  const profile = await store.getProfile(userId, email);
  const stripe = getStripe();
  if (stripe && profile.stripe_customer_id) {
    const subs = await stripe.subscriptions.list({ customer: profile.stripe_customer_id, status: "all", limit: 20 });
    for (const sub of subs.data) {
      if (["active", "trialing", "past_due", "unpaid"].includes(sub.status)) await stripe.subscriptions.cancel(sub.id);
    }
  }
  await store.deleteAllGradeData(userId);
  if (!isSupabaseConfigured()) return; // demo mode: nothing else to delete
  const admin = createSupabaseAdminClient();
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) throw new Error(`Couldn't delete the account: ${error.message}`);
}
