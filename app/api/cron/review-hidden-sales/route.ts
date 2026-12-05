import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { UNREVIEWED_RESTORE_DAYS } from "@/config/pricing-pool";
import { env, isSupabaseConfigured } from "@/lib/env";
import { getSystemPricingStore } from "@/lib/pricing/store";
import { notifyAdminOfHiddenSales } from "@/lib/services/admin-notify";
import { errorMessage } from "@/lib/utils";

/**
 * Daily housekeeping for auto-hidden shared sales.
 *   GET /api/cron/review-hidden-sales   Authorization: Bearer $CRON_SECRET   (Vercel Cron sends this automatically)
 *
 *  0. Safety net: a sale with 3+ counted reports, no review and no 'hidden' log row gets the row now (and so the
 *     admin email and the 14-day restore). Normally the database trigger has already done this.
 *  1. Restores every hidden sale nobody reviewed for UNREVIEWED_RESTORE_DAYS (14) days. The database function
 *     does the restore and writes the audit row (timestamp + reason) in one transaction. Safe to re-run.
 *  2. Retries the admin email for any hidden sale whose email didn't go out.
 *
 * Safe before migration 014: returns 200 { skipped: "table_missing" } and writes nothing.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorized(req: NextRequest): boolean {
  const secret = env().CRON_SECRET;
  if (!secret) return false;
  const header = req.headers.get("authorization") ?? "";
  if (!header.startsWith("Bearer ")) return false;
  const a = Buffer.from(header.slice(7));
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!isSupabaseConfigured()) return NextResponse.json({ skipped: "no_database" });
  try {
    const pricing = getSystemPricingStore();
    const backfill = await pricing.backfillHidden();
    if (!backfill.available) return NextResponse.json({ skipped: "table_missing" });
    const restore = await pricing.autoRestoreStale(UNREVIEWED_RESTORE_DAYS);
    if (!restore.available) return NextResponse.json({ skipped: "table_missing" });
    const notices = await notifyAdminOfHiddenSales();
    const summary = { event: "cron.review_hidden_sales", restoredAfterDays: UNREVIEWED_RESTORE_DAYS, backfilledHidden: backfill.backfilled.length, restored: restore.restored.length, hideEmailsPending: notices.pending, hideEmailsSent: notices.sent, hideEmailsFailed: notices.failed };
    console.log(JSON.stringify({ ...summary, at: new Date().toISOString() }));
    return NextResponse.json(summary);
  } catch (e) {
    return NextResponse.json({ error: errorMessage(e) }, { status: 500 });
  }
}
