import { randomUUID, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import { getSystemStore } from "@/lib/data";
import { utcToday } from "@/lib/portfolio-math";
import { computeAllSnapshots } from "@/lib/services/portfolio-snapshots";
import { errorMessage } from "@/lib/utils";

/**
 * Daily portfolio value snapshot (one row per user per UTC day, upserted — safe to re-run).
 *
 *   GET /api/cron/portfolio-snapshots
 *   Authorization: Bearer $CRON_SECRET     (Vercel Cron sends this automatically)
 *
 * Safe before migration 005: if public.portfolio_snapshots doesn't exist yet it returns
 * 200 { skipped: "table_missing" } and writes nothing.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const JOB = "portfolio-snapshots";
const LOCK_TTL_SECONDS = 300;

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
  console.log(JSON.stringify({ event: "cron.portfolio_snapshots", at: new Date().toISOString(), ...summary }));
}

export async function GET(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const started = Date.now();
  const runId = randomUUID();
  const store = getSystemStore();
  const date = utcToday();

  // Table check first, so a missing migration is a clean no-op rather than an error.
  try {
    const probe = await store.upsertPortfolioSnapshots([]);
    if (!probe.available) {
      const summary = { runId, date, skipped: "table_missing", hint: "Run supabase/migrations/005_portfolio_snapshots.sql", written: 0, durationMs: Date.now() - started };
      log(summary);
      return NextResponse.json(summary);
    }
  } catch (err) {
    const summary = { runId, date, error: errorMessage(err), durationMs: Date.now() - started };
    log(summary);
    return NextResponse.json(summary, { status: 500 });
  }

  // Whole-job lock (migration 002). If the lock RPC itself is unavailable, carry on: the upsert is idempotent.
  let locked = false;
  try {
    locked = await store.acquireJobLock(JOB, runId, LOCK_TTL_SECONDS);
    if (!locked) {
      const summary = { runId, date, skipped: "already_running", written: 0, durationMs: Date.now() - started };
      log(summary);
      return NextResponse.json(summary, { status: 409 });
    }
  } catch (err) {
    console.warn("[cron] portfolio-snapshots lock unavailable, continuing:", errorMessage(err));
  }

  try {
    const rows = await computeAllSnapshots(store, date);
    const res = await store.upsertPortfolioSnapshots(rows);
    const summary = { runId, date, mode: store.mode, users: rows.length, written: res.written, tableAvailable: res.available, durationMs: Date.now() - started };
    log(summary);
    return NextResponse.json(summary);
  } catch (err) {
    const summary = { runId, date, error: errorMessage(err), durationMs: Date.now() - started };
    log(summary);
    return NextResponse.json(summary, { status: 500 });
  } finally {
    if (locked) await store.releaseJobLock(JOB, runId).catch(() => {});
  }
}
