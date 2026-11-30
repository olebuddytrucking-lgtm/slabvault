import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";
import { getSessionContext } from "@/lib/data";
import { deleteAccountAndData } from "@/lib/services/account-deletion";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { errorMessage } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/account/delete  body: { "confirm": "DELETE" } — deletes the signed-in user's data and login. */
export async function POST(req: NextRequest) {
  // Same-origin only (blocks cross-site form posts riding the session cookie).
  const origin = req.headers.get("origin");
  if (origin && origin !== req.nextUrl.origin) return NextResponse.json({ error: "Bad origin." }, { status: 403 });

  let confirm = "";
  try {
    const body = (await req.json()) as { confirm?: unknown };
    confirm = typeof body.confirm === "string" ? body.confirm.trim().toUpperCase() : "";
  } catch {
    /* empty body */
  }
  if (confirm !== "DELETE") return NextResponse.json({ error: "Type DELETE to confirm." }, { status: 400 });

  if (!isSupabaseConfigured()) return NextResponse.json({ error: "Account deletion is only available on live accounts, not demo mode." }, { status: 400 });

  const ctx = await getSessionContext();
  if (!ctx.authenticated) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  try {
    const result = await deleteAccountAndData(ctx.userId);
    const client = await createSupabaseServerClient();
    await client.auth.signOut({ scope: "local" }).catch(() => undefined);
    console.info(`[account] deleted user ${ctx.userId} (cancelled ${result.cancelledSubscriptions} subscription(s))`);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    console.error("[account] delete failed:", errorMessage(err));
    return NextResponse.json({ error: `${errorMessage(err)} Please try again, or contact support and we will finish it for you.` }, { status: 500 });
  }
}
