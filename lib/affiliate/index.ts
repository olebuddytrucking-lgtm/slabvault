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
