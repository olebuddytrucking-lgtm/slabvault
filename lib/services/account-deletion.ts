import "server-only";
import { deleteWaitlistRowsForAccount } from "@/lib/services/account-deletion-shared";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { getStripe } from "@/lib/stripe";

/** Per-user tables, deleted child-first. All are keyed by user_id except profiles (id). No schema changes. */
const USER_TABLES = ["watchlist_alerts", "extension_tokens", "portfolio_snapshots", "user_slabs"] as const;

/** Legacy Mode tables (child-first). */
export const LEGACY_TABLES = ["legacy_slab_entries", "legacy_heirs", "legacy_settings"] as const;

export interface DeletionResult {
  cancelledSubscriptions: number;
}

/**
 * Self-serve "Delete my account":
 * 1. Cancels any live Stripe subscription so the person isn't billed again.
 * 2. Deletes the user's rows (watchlist, extension tokens, snapshots, slabs, profile, Play tester and Grade Check waitlist entries) with the service role.
 * 3. Deletes the Supabase auth user.
 * Shared catalog rows (card_specs, market_quotes) hold no personal data and are kept.
 * Stripe keeps its own payment records, which we're required to retain for tax and payment law.
 */
export async function deleteAccountAndData(userId: string): Promise<DeletionResult> {
  const admin = createSupabaseAdminClient();

  const { data: profile, error: profileErr } = await admin.from("profiles").select("stripe_customer_id, email").eq("id", userId).maybeSingle();
  if (profileErr) throw new Error(`Couldn't read the account: ${profileErr.message}`);

  let cancelledSubscriptions = 0;
  const customer = (profile?.stripe_customer_id as string | null | undefined) ?? null;
  const stripe = getStripe();
  if (stripe && customer) {
    const subs = await stripe.subscriptions.list({ customer, status: "all", limit: 20 });
    for (const sub of subs.data) {
      if (["active", "trialing", "past_due", "unpaid", "incomplete"].includes(sub.status)) {
        await stripe.subscriptions.cancel(sub.id);
        cancelledSubscriptions++;
      }
    }
  }

  // Legacy Mode (migration 011). Removed only here, when the person deletes their account.
  // Missing tables (migration not applied yet) are skipped. FK cascades are the backstop.
  for (const table of LEGACY_TABLES) {
    const { error } = await admin.from(table).delete().eq("user_id", userId);
    if (error && !/does not exist|schema cache|PGRST205|42P01/i.test(`${error.code ?? ""} ${error.message}`)) {
      throw new Error(`Couldn't delete ${table.replace(/_/g, " ")}: ${error.message}`);
    }
  }
  for (const table of USER_TABLES) {
    const { error } = await admin.from(table).delete().eq("user_id", userId);
    if (error) throw new Error(`Couldn't delete ${table.replace(/_/g, " ")}: ${error.message}`);
  }
  // Waitlists (migrations 006 + 007) and deal_clicks.user_id (on delete set null).
  // Manual privacy@ requests should call deleteWaitlistRowsForAccount the same way.
  const email = (profile?.email as string | null | undefined)?.trim().toLowerCase() ?? null;
  await deleteWaitlistRowsForAccount(admin, { userId, email });
  const { error: pErr } = await admin.from("profiles").delete().eq("id", userId);
  if (pErr) throw new Error(`Couldn't delete the profile: ${pErr.message}`);

  const { error: authErr } = await admin.auth.admin.deleteUser(userId);
  if (authErr) throw new Error(`Couldn't delete the login: ${authErr.message}`);

  return { cancelledSubscriptions };
}
