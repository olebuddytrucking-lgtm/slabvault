import { NextResponse, type NextRequest } from "next/server";
import { createCheckoutSession } from "@/app/actions/billing";
import { getSessionContext } from "@/lib/data";
import { TWA_COOKIE, isTwaRequest } from "@/lib/twa";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Pricing-page entry point: /checkout?plan=pro|flipper → sign in if needed → Stripe Checkout. */
export async function GET(req: NextRequest) {
  if (isTwaRequest({
    storeParam: req.nextUrl.searchParams.get("store"),
    referer: req.headers.get("referer"),
    cookie: req.cookies.get(TWA_COOKIE)?.value,
  })) {
    return NextResponse.redirect(new URL("/purchase-unavailable", req.url), 303);
  }
  const plan = req.nextUrl.searchParams.get("plan");
  if (plan !== "pro" && plan !== "flipper") return NextResponse.redirect(new URL("/#pricing", req.url), 303);

  const ctx = await getSessionContext();
  if (!ctx.authenticated) return NextResponse.redirect(new URL(`/login?plan=${plan}`, req.url), 303);

  const res = await createCheckoutSession(plan, ctx.userId, ctx.email ?? "");
  if (res.ok) return NextResponse.redirect(res.data.url, 303);
  return NextResponse.redirect(new URL(`/?checkout_error=${encodeURIComponent(res.error)}`, req.url), 303);
}
