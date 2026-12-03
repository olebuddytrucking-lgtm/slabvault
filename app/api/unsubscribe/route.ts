import { NextResponse, type NextRequest } from "next/server";
import { env, isSupabaseConfigured } from "@/lib/env";
import { verifyUnsubscribeToken } from "@/lib/pricing/unsubscribe";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

/**
 * Want-list alert email unsubscribe. Works signed out.
 *   GET  /api/unsubscribe?t=TOKEN  → page with a confirm button (link scanners don't unsubscribe people)
 *   POST /api/unsubscribe?t=TOKEN  → RFC 8058 one-click (List-Unsubscribe-Post) and the button
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const page = (body: string, status = 200) =>
  new NextResponse(
    `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>SlabVault emails</title><body style="font-family:Arial,sans-serif;background:#0b0f14;color:#e6edf3;padding:32px;max-width:520px;margin:auto">${body}</body>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } },
  );

export async function GET(req: NextRequest) {
  const t = req.nextUrl.searchParams.get("t");
  if (!verifyUnsubscribeToken(t, env().UNSUBSCRIBE_SECRET)) return page("<p>This unsubscribe link isn't valid. You can turn price alert emails off in SlabVault under Want list.</p>", 400);
  return page(
    `<h1 style="font-size:20px">Stop price alert emails?</h1><form method="post"><button style="min-height:44px;padding:0 20px;font-size:16px;border-radius:8px;border:0;background:#d4af37;color:#111">Unsubscribe</button></form><p style="color:#94a3b8;font-size:13px">In-app price alerts keep working.</p>`,
  );
}

export async function POST(req: NextRequest) {
  const userId = verifyUnsubscribeToken(req.nextUrl.searchParams.get("t"), env().UNSUBSCRIBE_SECRET);
  if (!userId) return page("<p>This unsubscribe link isn't valid.</p>", 400);
  if (isSupabaseConfigured()) {
    const now = new Date().toISOString();
    const { error } = await createSupabaseAdminClient()
      .from("alert_settings")
      .upsert({ user_id: userId, email_alerts: false, unsubscribed_at: now, updated_at: now }, { onConflict: "user_id" });
    if (error) {
      console.error("[unsubscribe] failed:", error.message);
      return page("<p>Something went wrong. Please try again, or turn emails off in SlabVault under Want list.</p>", 500);
    }
  }
  return page("<h1 style=\"font-size:20px\">You're unsubscribed</h1><p>You won't get price alert emails anymore.</p>");
}
