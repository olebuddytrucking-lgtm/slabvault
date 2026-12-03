import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { configuredSiteUrl, isProductionDeploy, LEGACY_HOSTS } from "@/lib/site";
import {
  TWA_COOKIE,
  TWA_COOKIE_OPTIONS,
  TWA_QUERY_PARAM,
  isTwaPurchasePath,
  isTwaRequest,
} from "@/lib/twa";
import { isTwaBlockedLegacyPath } from "@/lib/legacy/access";

/**
 * 1. Production only: old host (slabvault-app.vercel.app) → 308 to NEXT_PUBLIC_SITE_URL,
 *    keeping path + query. Inactive until NEXT_PUBLIC_SITE_URL is set on Production, and
 *    never runs on Preview deployments. Webhooks, cron and the eBay endpoint are excluded
 *    by the matcher below and /api/* is never redirected, so Stripe/eBay/extension calls to the old URL keep working.
 * 2. Refreshes the Supabase auth cookie on each request (no-op in demo mode).
 * 3. Marks Google Play TWA sessions (`?store=play` or android-app referrer) and
 *    blocks checkout and /go/* affiliate redirects for those sessions. Website
 *    checkout and deal links are unchanged when the TWA cookie is not set.
 */

function applyTwa(request: NextRequest, response: NextResponse): NextResponse {
  const storeParam = request.nextUrl.searchParams.get(TWA_QUERY_PARAM);
  const referer = request.headers.get("referer");
  const cookie = request.cookies.get(TWA_COOKIE)?.value;
  const launch = isTwaRequest({ storeParam, referer, cookie: null });
  const twa = isTwaRequest({ storeParam, referer, cookie });

  if (launch) {
    response.cookies.set(TWA_COOKIE, "1", TWA_COOKIE_OPTIONS);
  }

  // Legacy Mode is website only: its signed-in pages send Play sessions home.
  if (twa && isTwaBlockedLegacyPath(request.nextUrl.pathname)) {
    const dest = request.nextUrl.clone();
    dest.pathname = "/";
    dest.search = "";
    const home = NextResponse.redirect(dest, 303);
    home.cookies.set(TWA_COOKIE, "1", TWA_COOKIE_OPTIONS);
    return home;
  }

  if (twa && isTwaPurchasePath(request.nextUrl.pathname)) {
    const dest = request.nextUrl.clone();
    dest.pathname = "/purchase-unavailable";
    dest.search = "";
    const blocked = NextResponse.redirect(dest, 303);
    if (launch || twa) blocked.cookies.set(TWA_COOKIE, "1", TWA_COOKIE_OPTIONS);
    return blocked;
  }
  return response;
}

export async function middleware(request: NextRequest) {
  if (isProductionDeploy()) {
    const site = configuredSiteUrl();
    const host = (request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "").toLowerCase().split(":")[0] ?? "";
    if (site && LEGACY_HOSTS.includes(host) && new URL(site).hostname !== host && !request.nextUrl.pathname.startsWith("/api/")) {
      const dest = new URL(request.nextUrl.pathname + request.nextUrl.search, site);
      return applyTwa(request, NextResponse.redirect(dest, 308));
    }
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    return applyTwa(request, NextResponse.next());
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet) => {
        for (const { name, value } of toSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of toSet) response.cookies.set(name, value, options);
      },
    },
  });
  await supabase.auth.getUser();
  return applyTwa(request, response);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/cron|api/webhooks|api/ebay).*)"],
};
