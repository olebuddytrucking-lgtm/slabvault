// ─────────────────────────────────────────────────────────────────────────────
// Site URL: ONE env var, NEXT_PUBLIC_SITE_URL (e.g. https://getslabvault.com).
// Edge-safe (no server-only imports) so middleware can use it too.
//
// siteUrl()        canonical address for metadata, Open Graph, sitemap, robots and
//                  links in emails.
// returnOrigin()   where Stripe Checkout / Billing Portal send people back. On
//                  Production this is siteUrl(); on Preview it's the preview host the
//                  person is on, so testing a preview never bounces you to production.
// authBaseUrl()    base for password-reset / sign-in email links. Production uses
//                  siteUrl() (add it to Supabase Auth → URL Configuration BEFORE setting
//                  NEXT_PUBLIC_SITE_URL on Production). Preview keeps the previous
//                  behavior (NEXT_PUBLIC_APP_URL) so sign-in isn't broken mid-migration.
// ─────────────────────────────────────────────────────────────────────────────

export const DEFAULT_SITE_URL = "https://getslabvault.com";

/** Hosts that should 308 to siteUrl() on Production (old address). */
export const LEGACY_HOSTS = ["slabvault-app.vercel.app", "slabvault-app-slabvault.vercel.app"];

const clean = (u: string | undefined | null) => {
  const s = (u ?? "").trim().replace(/^["']|["']$/g, "");
  if (!s) return null;
  try {
    const url = new URL(s);
    return url.origin;
  } catch {
    return null;
  }
};

export const isProductionDeploy = () => process.env.VERCEL_ENV === "production";

export function siteUrl(): string {
  return clean(process.env.NEXT_PUBLIC_SITE_URL) ?? clean(process.env.NEXT_PUBLIC_APP_URL) ?? DEFAULT_SITE_URL;
}

/** Site URL explicitly configured for this environment (no fallbacks). */
export function configuredSiteUrl(): string | null {
  return clean(process.env.NEXT_PUBLIC_SITE_URL);
}

export function authBaseUrl(): string {
  if (isProductionDeploy()) return siteUrl();
  return clean(process.env.NEXT_PUBLIC_APP_URL) ?? siteUrl();
}

/** Origin of the current request from forwarded headers. */
export function originFromHeaders(h: Headers): string | null {
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host) return null;
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return clean(`${proto}://${host}`);
}

export function returnOrigin(h: Headers | null): string {
  if (isProductionDeploy()) return siteUrl();
  return (h && originFromHeaders(h)) ?? siteUrl();
}

export const absoluteUrl = (path: string) => `${siteUrl()}${path.startsWith("/") ? path : `/${path}`}`;
