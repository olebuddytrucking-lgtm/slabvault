// Pure report rules for "Report this sale" (no server-only import, so tests can run them against a fake store).
//  - One report per user per sale (the database enforces it with a unique constraint; this is the API check).
//  - You can't report your own sale.
//  - MAX_REPORTS_PER_DAY reports per account in any rolling 24 hours.
//  - REPORTS_TO_HIDE different users reporting a sale hides it from every value until an admin restores or
//    removes it. Reports from the same user never add up, and automatic out-of-range flags don't count.
import { MAX_REPORTS_PER_DAY, REPORTS_TO_HIDE } from "@/config/pricing-pool";

/** An admin's decision on a sale. null means no decision yet. */
export type ReviewStatus = "restored" | "removed" | null;

/** Why a sale is hidden from values, or null when it isn't. */
export type HiddenReason = "review" | "removed" | null;

export function hiddenReason(userReports: number, review: ReviewStatus): HiddenReason {
  if (review === "removed") return "removed";
  if (review === "restored") return null; // an admin looked and put it back: more reports don't hide it again
  return userReports >= REPORTS_TO_HIDE ? "review" : null;
}

export interface ReportStore {
  getCompPool(compId: string): Promise<{ addedBy: string | null } | null>;
  countReportsBy(userId: string, sinceIso: string): Promise<number>;
  flagComp(compId: string, reason: "user_report", reportedBy: string, note: string | null): Promise<"ok" | "duplicate" | "unavailable">;
  /** Distinct users who reported the sale, and the admin decision if any. */
  compReportState(compId: string): Promise<{ userReports: number; review: ReviewStatus }>;
}

export type ReportOutcome =
  | { ok: true; reports: number; hidden: boolean }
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
  if (res === "unavailable") return fail("unavailable");
  if (res === "duplicate") return fail("duplicate");
  const state = await store.compReportState(input.compId);
  return { ok: true, reports: state.userReports, hidden: hiddenReason(state.userReports, state.review) != null };
}
