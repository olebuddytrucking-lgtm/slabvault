import { randomUUID, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { env, isEbayConfigured } from "@/lib/env";
import { getSystemStore } from "@/lib/data";
import { ebayCallsRemaining } from "@/lib/services/ebay-api";
import { sleep } from "@/lib/services/rate-limit";
import { evaluateWatchAlerts, syncSpecQuotes } from "@/lib/services/quote-sync";
import { notifyTriggeredAlerts } from "@/lib/services/email-alerts";

/**
 * Scheduled price & arbitrage refresh.
 *
 *   GET /api/cron/sync-quotes
 *   Authorization: Bearer $CRON_SECRET     (Vercel Cron sends this automatically)
 *
 * Schedule lives in vercel.json: "0 *\/6 * * *" (every 6h, UTC).
 * Vercel Hobby only allows daily crons → use "0 6 * * *" there.
 *
 * Safety:
 *  • strict bearer auth (401 when CRON_SECRET is unset or wrong)
 *  • whole-job lock  → overlapping invocations exit immediately
 *  • per-row claim   → card_specs.sync_in_progress, oldest last_synced_at first (NULLS FIRST)
 *  • hard batch cap  → 25 specs per run, plus a 50s wall-clock budget under maxDuration=60
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const JOB = "sync-quotes";
const MAX_BATCH = 25;
const LOCK_TTL_SECONDS = 300; // longer than maxDuration, so a crashed run self-heals
const TIME_BUDGET_MS = 50_000;

function authorized(req: NextRequest): boolean {
  const secret = env().CRON_SECRET;
  if (!secret) return false;
  const header = req.headers.get("authorization") ?? "";
  if (!header.startsWith("Bearer ")) return false;
  const a = Buffer.from(header.slice(7));
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

function log(summary: Record<string, unknown>) {
  console.log(JSON.stringify({ event: "cron.sync_quotes", at: new Date().toISOString(), ...summary }));
}

export async function GET(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const started = Date.now();
  const runId = randomUUID();
  const e = env();
  const store = getSystemStore();

  if (!(await store.acquireJobLock(JOB, runId, LOCK_TTL_SECONDS))) {
    const summary = { runId, skipped: "already_running", processed: 0, updated: 0, alertsTriggered: 0, durationMs: Date.now() - started };
    log(summary);
    return NextResponse.json(summary, { status: 409 });
  }

  let processed = 0;
  let updated = 0;
  let alertsTriggered = 0;
  let emails = { sent: 0, skipped: 0, failed: 0 };
  const failed: { specId: string; error: string }[] = [];
  let claimedCount = 0;

  try {
    const staleBefore = new Date(Date.now() - e.CRON_STALE_HOURS * 3_600_000).toISOString();
    const remaining = ebayCallsRemaining();
    const limit = Math.max(0, Math.min(MAX_BATCH, e.CRON_BATCH_SIZE, Number.isFinite(remaining) ? remaining : MAX_BATCH));
    const claimed = limit > 0 ? await store.claimStaleSpecs(staleBefore, limit, LOCK_TTL_SECONDS) : [];
    claimedCount = claimed.length;

    const synced = [];
    for (const spec of claimed) {
      if (Date.now() - started > TIME_BUDGET_MS) {
        await store.releaseSpecClaim(spec.id); // leave it for the next run
        continue;
      }
      processed++;
      const res = await syncSpecQuotes(store, spec); // markSpecSynced clears the claim on success
      if (res.ok) {
        if (res.inserted > 0) updated++;
        synced.push(spec);
      } else {
        failed.push({ specId: spec.id, error: res.error ?? "unknown" });
        await store.releaseSpecClaim(spec.id);
      }
      if (isEbayConfigured()) await sleep(250); // stay polite with the Browse API
    }

    const triggered = await evaluateWatchAlerts(store, synced, await store.listFeeRules());
    alertsTriggered = triggered.length;
    for (const t of triggered) {
      console.log(JSON.stringify({ event: "watchlist.triggered", watchId: t.watch.id, userId: t.watch.user_id, reason: t.reason, lowestAsk: t.lowestAsk, spread: t.spread }));
    }
    emails = await notifyTriggeredAlerts(triggered, runId);
  } catch (err) {
    const summary = { runId, error: err instanceof Error ? err.message : String(err), processed, updated, alertsTriggered, durationMs: Date.now() - started };
    log(summary);
    return NextResponse.json(summary, { status: 500 });
  } finally {
    await store.releaseJobLock(JOB, runId).catch(() => {});
  }

  const summary = {
    runId,
    mode: store.mode,
    ebayLive: isEbayConfigured(),
    claimed: claimedCount,
    processed,
    updated,
    failed,
    alertsTriggered,
    emailsSent: emails.sent,
    emailsSkipped: emails.skipped,
    emailsFailed: emails.failed,
    ebayCallsRemaining: Number.isFinite(ebayCallsRemaining()) ? ebayCallsRemaining() : null,
    durationMs: Date.now() - started,
  };
  log(summary);
  return NextResponse.json(summary);
}
