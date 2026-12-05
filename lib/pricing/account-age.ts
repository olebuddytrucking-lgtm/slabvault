import { MIN_ACCOUNT_AGE_DAYS } from "@/config/pricing-pool";

/** Accounts at least MIN_ACCOUNT_AGE_DAYS old (by auth.users.created_at; the database computes it for the Supabase store, this is the demo-mode / test mirror) count toward shared values. */
export const accountOldEnough = (createdAtIso: string | null | undefined, now = Date.now()) =>
  createdAtIso != null && Number.isFinite(Date.parse(createdAtIso)) && Date.parse(createdAtIso) <= now - MIN_ACCOUNT_AGE_DAYS * 86_400_000;
