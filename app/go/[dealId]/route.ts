import { NextResponse, type NextRequest } from "next/server";
import { TWA_COOKIE, TWA_QUERY_PARAM, isTwaRequest } from "@/lib/twa";
import { asSection } from "@/lib/affiliate";
import { buildEpnLink } from "@/lib/affiliate/ebay";
import { getLiveDeal, isPlatformEnabled } from "@/lib/deals/store";
import { env, isSupabaseConfigured } from "@/lib/env";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";
import { wantAlertTarget } from "@/lib/pricing/go";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /go/[dealId]?s=home → log the click (deal, signed-in user id or null, section;
 * NO IP, NO user agent) → 302 to the affiliate link. Unknown/expired deals go back to /#deals.
 */
function isPlayRequest(req: NextRequest): boolean {
  return isTwaRequest({
    storeParam: req.nextUrl.searchParams.get(TWA_QUERY_PARAM),
    referer: req.headers.get("referer"),
    cookie: req.cookies.get(TWA_COOKIE)?.value,
  });
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ dealId: string }> }) {
  // Play mode must never hop to an affiliate URL, even if middleware is skipped.
  if (isPlayRequest(req)) {
    const dest = req.nextUrl.clone();
    dest.pathname = "/purchase-unavailable";
    dest.search = "";
    const blocked = NextResponse.redirect(dest, 303);
    blocked.headers.set("Cache-Control", "no-store");
    blocked.headers.set("X-Robots-Tag", "noindex, nofollow");
    return blocked;
  }

  const { dealId } = await params;
  const section = asSection(req.nextUrl.searchParams.get("s"));
  const fallback = NextResponse.redirect(new URL("/#deals", req.url), 302);

  const deal = await getLiveDeal(dealId);
  if (!deal) {
    // Want-list alert links share /go so they get the same Play-mode block and paid-link handling.
    const alertTarget = await wantAlertTarget(dealId, section);
    if (!alertTarget) return fallback;
    const r = NextResponse.redirect(alertTarget, 302);
    r.headers.set("Cache-Control", "no-store");
    r.headers.set("X-Robots-Tag", "noindex, nofollow");
    r.headers.set("Referrer-Policy", "no-referrer-when-downgrade");
    return r;
  }
  if (!isPlatformEnabled(deal.platform)) return fallback;

  // eBay: rebuild the EPN link at click time so the custom id names the section.
  const target =
    deal.platform === "ebay"
      ? buildEpnLink(deal.listing_url, { campaignId: env().EPN_CAMPAIGN_ID, customIdPrefix: env().EPN_CUSTOM_ID, section })
      : deal.affiliate_url;
  if (!target || !/^https:\/\//.test(target)) return fallback;

  if (isSupabaseConfigured()) {
    let userId: string | null = null;
    try {
      const { data } = await (await createSupabaseServerClient()).auth.getUser();
      userId = data.user?.id ?? null;
    } catch {
      userId = null;
    }
    const { error } = await createSupabaseAdminClient().from("deal_clicks").insert({ deal_id: deal.id, user_id: userId, section });
    if (error) console.error("[go] click log failed:", error.message);
  }

  const res = NextResponse.redirect(target, 302);
  res.headers.set("Cache-Control", "no-store");
  res.headers.set("X-Robots-Tag", "noindex, nofollow");
  res.headers.set("Referrer-Policy", "no-referrer-when-downgrade");
  return res;
}
