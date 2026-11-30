import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { configuredSiteUrl, isProductionDeploy, LEGACY_HOSTS } from "@/lib/site";

/**
 * 1. Production only: old host (slabvault-app.vercel.app) → 308 to NEXT_PUBLIC_SITE_URL,
 *    keeping path + query. Inactive until NEXT_PUBLIC_SITE_URL is set on Production, and
 *    never runs on Preview deployments. Webhooks, cron and the eBay endpoint are excluded
 *    by the matcher below and /api/* is never redirected, so Stripe/eBay/extension calls to the old URL keep working.
 * 2. Refreshes the Supabase auth cookie on each request (no-op in demo mode).
 */
export async function middleware(request: NextRequest) {
  if (isProductionDeploy()) {
    const site = configuredSiteUrl();
    const host = (request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "").toLowerCase().split(":")[0] ?? "";
    if (site && LEGACY_HOSTS.includes(host) && new URL(site).hostname !== host && !request.nextUrl.pathname.startsWith("/api/")) {
      const dest = new URL(request.nextUrl.pathname + request.nextUrl.search, site);
      return NextResponse.redirect(dest, 308);
    }
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return NextResponse.next();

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
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/cron|api/webhooks|api/ebay).*)"],
};
