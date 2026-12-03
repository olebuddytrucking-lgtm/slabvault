import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { env, isSupabaseConfigured, isWantAlertEmailsEnabled, isWantAlertsLive } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { errorMessage } from "@/lib/utils";

/**
 * Want-list alert check (NOT scheduled in vercel.json yet).
 *   GET /api/cron/want-alerts   Authorization: Bearer $CRON_SECRET
 *
 * Today this is a dry run: no live listing source is connected (eBay Browse search for
 * want-list cards is the next step after the eBay developer account is approved), so it
 * only counts want-list rows and reports flags. It never writes alerts or sends email.
 * Matching rules live in lib/pricing/matcher.ts (unit tested).
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
  const flags = { alertsLive: isWantAlertsLive(), emails: isWantAlertEmailsEnabled() };
  if (!isSupabaseConfigured()) return NextResponse.json({ skipped: "no_database", ...flags });
  try {
    const { count, error } = await createSupabaseAdminClient().from("want_list").select("id", { count: "exact", head: true });
    if (error) return NextResponse.json({ skipped: "table_missing", ...flags });
    const summary = { event: "cron.want_alerts", dryRun: true, wants: count ?? 0, matches: 0, emailsSent: 0, reason: "no live listing source connected", ...flags };
    console.log(JSON.stringify({ ...summary, at: new Date().toISOString() }));
    return NextResponse.json(summary);
  } catch (e) {
    return NextResponse.json({ error: errorMessage(e) }, { status: 500 });
  }
}
