/**
 * Detect the Google Play Trusted Web Activity so the Play-distributed
 * app can stay consumption-only (no purchasing, no steering to Stripe).
 *
 * Signals, in order of authority:
 *  1. start_url query `?store=play` (Bubblewrap launches this)
 *  2. Referer / document.referrer `android-app://com.slabvault.app`
 *  3. Cookie / sessionStorage set from (1) or (2)
 *
 * `display-mode: standalone` is a hint only. An installed PWA is also
 * standalone, and website Stripe checkout must keep working there.
 */

export const TWA_COOKIE = "sv_twa";
export const TWA_STORAGE_KEY = "sv_twa";
export const TWA_QUERY_PARAM = "store";
export const TWA_QUERY_VALUE = "play";
export const TWA_PACKAGE = "com.slabvault.app";
export const TWA_REFERRER_PREFIX = `android-app://${TWA_PACKAGE}`;

export const TWA_PURCHASE_UNAVAILABLE = "Purchases aren't available in the Android app.";

export const TWA_COOKIE_OPTIONS = {
  path: "/",
  sameSite: "lax" as const,
  secure: true,
  maxAge: 60 * 60 * 24 * 30,
};

export function isTwaReferrer(referer: string | null | undefined): boolean {
  return (referer ?? "").trim().toLowerCase().startsWith(TWA_REFERRER_PREFIX);
}

export function isTwaStoreParam(value: string | null | undefined): boolean {
  return (value ?? "").trim().toLowerCase() === TWA_QUERY_VALUE;
}

export function isTwaCookieValue(value: string | null | undefined): boolean {
  return value === "1";
}

/** Server or middleware check: query, Referer, or existing cookie. */
export function isTwaRequest(input: {
  storeParam?: string | null;
  referer?: string | null;
  cookie?: string | null;
}): boolean {
  return isTwaStoreParam(input.storeParam) || isTwaReferrer(input.referer) || isTwaCookieValue(input.cookie);
}

export function isTwaPurchasePath(pathname: string): boolean {
  const path = pathname.replace(/\/+$/, "") || "/";
  return path === "/checkout" || path === "/go" || path.startsWith("/go/");
}

function firstParam(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

export async function isTwaServer(searchParams?: { store?: string | string[] } | Promise<{ store?: string | string[] }>): Promise<boolean> {
  const { cookies, headers } = await import("next/headers");
  const jar = await cookies();
  const h = await headers();
  const params = searchParams ? await searchParams : undefined;
  return isTwaRequest({
    storeParam: firstParam(params?.store) ?? new URLSearchParams(h.get("x-invoke-query") ?? "").get(TWA_QUERY_PARAM),
    referer: h.get("referer"),
    cookie: jar.get(TWA_COOKIE)?.value,
  });
}

/** Call from server actions that must not start Stripe in a TWA session. */
export async function isTwaFromCookies(): Promise<boolean> {
  const { cookies, headers } = await import("next/headers");
  const jar = await cookies();
  const h = await headers();
  return isTwaRequest({
    storeParam: null,
    referer: h.get("referer"),
    cookie: jar.get(TWA_COOKIE)?.value,
  });
}
