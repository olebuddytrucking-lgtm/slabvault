import "server-only";
import { env, isDealsAutoEbay, isEbayConfigured, isEbayDealsEnabled } from "@/lib/env";

// ─────────────────────────────────────────────────────────────────────────────
// Deals radar, Phase B (STUB). Off unless DEALS_AUTO_EBAY=true.
//
// Plan once eBay approves the production keyset AND an EPN campaign exists:
//  1. Browse API item_summary/search (Buy It Now, graded-card categories,
//     filter=buyingOptions:{FIXED_PRICE}) with an application token
//     (lib/services/ebay-api.ts already handles OAuth + EPN headers).
//  2. Compare each price with recent sales from an approved source and keep
//     listings at least DEALS_MIN_DISCOUNT_PCT under the median. Store the
//     median AND its source (median_source) so the UI may show "% under".
//  3. Insert into public.deals with platform='ebay', the EPN link from
//     lib/affiliate/ebay.ts, and expires_at ≤ the listing's end time.
//
// Compliance (eBay API License Agreement + Partner Network terms):
//  - Show eBay content only with a link back to the listing; refresh or expire
//    data per the license's freshness rules; don't cache images; Browse API
//    image URLs may be shown on the card that links to the item.
//  - Keep the marketplace-account-deletion endpoint live
//    (app/api/ebay/account-deletion) — we store no eBay member data.
//  - Paid-link disclosure stays above the first deal card.
// ─────────────────────────────────────────────────────────────────────────────

export interface CandidateDeal {
  title: string;
  grade: string;
  grader: string;
  listingUrl: string;
  price: number;
  recentSalesMedian: number;
  medianSource: string;
  imageUrl: string | null;
  endsAt: string | null;
}

export function ebayAutoDealsReady(): { ready: boolean; reason?: string } {
  if (!isDealsAutoEbay()) return { ready: false, reason: "DEALS_AUTO_EBAY is off" };
  if (!isEbayConfigured()) return { ready: false, reason: "eBay API keys not set (approval pending)" };
  if (!isEbayDealsEnabled()) return { ready: false, reason: "EPN_CAMPAIGN_ID not set" };
  return { ready: true };
}

/** Phase B entry point. Returns [] until it's built and switched on. */
export async function fetchCandidateDeals(): Promise<CandidateDeal[]> {
  const status = ebayAutoDealsReady();
  if (!status.ready) return [];
  void env().DEALS_MIN_DISCOUNT_PCT;
  // Not implemented yet: intentionally returns nothing even when switched on.
  return [];
}
