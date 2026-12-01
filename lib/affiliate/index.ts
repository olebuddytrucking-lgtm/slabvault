import { buildEpnLink } from "@/lib/affiliate/ebay";

export const DEAL_PLATFORMS = ["ebay", "fanatics_collect", "other"] as const;
export type DealPlatform = (typeof DEAL_PLATFORMS)[number];
export const DEAL_PLATFORM_LABELS: Record<DealPlatform, string> = { ebay: "eBay", fanatics_collect: "Fanatics Collect", other: "Other" };

export const DEAL_SECTIONS = ["home", "deals", "email", "other"] as const;
export type DealSection = (typeof DEAL_SECTIONS)[number];
export const asSection = (s: string | null | undefined): DealSection =>
  (DEAL_SECTIONS as readonly string[]).includes(s ?? "") ? (s as DealSection) : "other";

/** Pasted Impact / partner links must be https. Stored as-is. */
export function validPastedLink(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    return u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** The affiliate URL to store for a deal. eBay is built from the listing URL; others use the pasted link. */
export function buildAffiliateUrl(
  platform: DealPlatform,
  listingUrl: string,
  pastedAffiliateUrl: string | null | undefined,
  epn: { campaignId: string | undefined; customIdPrefix?: string },
  section: DealSection = "home",
): string | null {
  if (platform === "ebay") return buildEpnLink(listingUrl, { ...epn, section });
  return validPastedLink(pastedAffiliateUrl || listingUrl);
}


/** Query params used by eBay Partner Network and similar click-tracking links. */
const AFFILIATE_PARAMS = /^(mkevt|mkcid|mkrid|campid|toolid|customid|affiliate(?:campaign|reference)?id)$/i;

/** Hosts that exist only to hop through an affiliate or paid click. */
const AFFILIATE_HOSTS =
  /(^|\.)(rover\.ebay\.|ebayadvertising\.|(?:[^.]+=?click\.)?impact\.com|impactradius\.|rstyle\.me|sjv\.io|anrdoezrs\.net|dpbolvw\.net|jdoqocy\.com|tkqlhce\.com|gopage2\.fanatics|click\.linksynergy)/i;

/** True for /go/ deal redirects and paid/affiliate-tagged marketplace URLs. */
export function isAffiliateUrl(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (/^\/go\b|\/go\//i.test(trimmed)) return true;
  try {
    const u = new URL(trimmed, "https://getslabvault.com");
    if (u.pathname === "/go" || u.pathname.startsWith("/go/")) return true;
    if (AFFILIATE_HOSTS.test(u.hostname)) return true;
    for (const key of u.searchParams.keys()) if (AFFILIATE_PARAMS.test(key)) return true;
    return false;
  } catch {
    return /campid=|mkevt=|mkcid=|\/go\//i.test(trimmed);
  }
}

/**
 * In Play mode, never return a paid or /go/ href. Plain eBay item URLs with EPN
 * params have the tracking stripped; hop hosts that cannot be unwrapped are dropped.
 * The website (play=false) gets the original href unchanged.
 */
export function playSafeHref(raw: string | null | undefined, play: boolean): string | null {
  if (!raw) return null;
  if (!play) return raw;
  if (!isAffiliateUrl(raw)) return raw;
  try {
    const u = new URL(raw);
    const host = u.hostname.toLowerCase();
    const ebayItem = /(?:^|\.)ebay\.(com|ca|com\.au|co\.uk|co\.jp)$/i.test(host) && !host.startsWith("rover.");
    if (ebayItem) {
      for (const key of [...u.searchParams.keys()]) if (AFFILIATE_PARAMS.test(key)) u.searchParams.delete(key);
      const cleaned = u.toString();
      if (!isAffiliateUrl(cleaned)) return cleaned;
    }
  } catch {
    /* drop the href */
  }
  return null;
}
