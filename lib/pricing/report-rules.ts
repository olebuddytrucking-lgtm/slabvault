// Pure report rules for "Report this sale" (no server-only import, so tests can run them against a fake store).
//  - One report per user per sale (the database enforces it with a unique constraint; this is the API check).
//  - You can't report your own sale.
//  - MAX_REPORTS_PER_DAY reports per account in any rolling 24 hours.
//  - Only TRUSTED reporters count toward hiding: an account at least MIN_ACCOUNT_AGE_DAYS old that has added at
//    least one sale or slab. Reports from anyone else are stored for admin review (counted = false) but never hide.
//  - REPORTS_TO_HIDE different trusted users reporting a sale hides it from every value until an admin restores or
//    removes it (or it is restored automatically after UNREVIEWED_RESTORE_DAYS). Reports from the same user never
//    add up, and automatic out-of-range flags don't count.
import { MAX_REPORTS_PER_DAY, REPORTS_TO_HIDE } from "@/config/pricing-pool";
import { accountOldEnough } from "@/lib/pricing/account-age";

/**
 * Trusted reporter: account old enough AND at least one sale or slab added (activityCount = sales + slabs).
 * The database computes the same thing in the price_comp_flags trigger (migration 014) and stores it as
 * price_comp_flags.counted; this mirror is used by demo mode and the tests.
 */
export const isTrustedReporter = (accountCreatedAtIso: string | null | undefined, activityCount: number, now = Date.now()) =>
  accountOldEnough(accountCreatedAtIso, now) && activityCount >= 1;

/** An admin's decision on a sale. null means no decision yet. */
export type ReviewStatus = "restored" | "removed" | null;

/** Why a sale is hidden from values, or null when it isn't. */
export type HiddenReason = "review" | "removed" | null;

/** `countedReports` = different TRUSTED users who reported the sale. */
export function hiddenReason(countedReports: number, review: ReviewStatus): HiddenReason {
  if (review === "removed") return "removed";
  if (review === "restored") return null; // an admin looked and put it back: more reports don't hide it again
  return countedReports >= REPORTS_TO_HIDE ? "review" : null;
}

/** `counted` says whether the report came from a trusted reporter (decided by the database, not by the caller). */
export type FlagResult = { status: "ok"; counted: boolean } | { status: "duplicate" | "unavailable" | "own_sale" | "daily_limit" };

export interface ReportStore {
  getCompPool(compId: string): Promise<{ addedBy: string | null } | null>;
  countReportsBy(userId: string, sinceIso: string): Promise<number>;
  flagComp(compId: string, reason: "user_report", reportedBy: string, note: string | null): Promise<FlagResult>;
  /** Different users who reported the sale (all, and trusted-only), and the admin decision if any. */
  compReportState(compId: string): Promise<{ countedReports: number; totalReports: number; review: ReviewStatus }>;
}

export type ReportOutcome =
  | { ok: true; reports: number; hidden: boolean; counted: boolean }
  | { ok: false; code: "not_found" | "own_sale" | "daily_limit" | "duplicate" | "unavailable"; error: string };

export const REPORT_MESSAGES = {
  not_found: "Sale not found.",
  own_sale: "That's your own sale. You can delete it instead.",
  daily_limit: `You've sent ${MAX_REPORTS_PER_DAY} reports in the last 24 hours, which is the limit. Please try again later.`,
  duplicate: "You've already reported this sale.",
  unavailable: "Reporting isn't switched on yet. Please email support instead.",
} as const;

export async function submitReport(store: ReportStore, input: { compId: string; reporterId: string; note?: string | null; now?: number }): Promise<ReportOutcome> {
  const fail = (code: keyof typeof REPORT_MESSAGES): ReportOutcome => ({ ok: false, code, error: REPORT_MESSAGES[code] });
  const comp = await store.getCompPool(input.compId);
  if (!comp) return fail("not_found");
  if (comp.addedBy != null && comp.addedBy === input.reporterId) return fail("own_sale");
  const since = new Date((input.now ?? Date.now()) - 86_400_000).toISOString();
  if ((await store.countReportsBy(input.reporterId, since)) >= MAX_REPORTS_PER_DAY) return fail("daily_limit");
  const res = await store.flagComp(input.compId, "user_report", input.reporterId, input.note ?? null);
  if (res.status !== "ok") return fail(res.status);
  const state = await store.compReportState(input.compId);
  return { ok: true, reports: state.countedReports, hidden: hiddenReason(state.countedReports, state.review) != null, counted: res.counted };
}
