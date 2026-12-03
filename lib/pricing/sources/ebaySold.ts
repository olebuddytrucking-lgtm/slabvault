import "server-only";
// eBay sold comps (STUB). Returns [] unless COMPS_EBAY=true and eBay keys are set.
//
// eBay license rules this must follow when it is switched on (see slabvault-notes/smart-pricing-plan.md §7):
//  - Sold history exists only in the Marketplace Insights API (Limited Release). Our pending developer
//    approval does NOT include it; using it for a pricing tool needs eBay's express prior written consent.
//  - eBay rows are stored with source = 'ebay_sold' and are kept SEPARATE from manual comps: they never
//    feed the shared manual pool, are read only with the service role (no client RLS policy), are shown
//    as a separately labeled "eBay" series with a link to each sale, are retained ≤ 180 days by sale_date,
//    and are deleted if eBay removes the sale. No bulk download, no ML training, freshness disclosed.
//  - Rows that the strict matcher can't tie to one card_key + grader + grade are never stored.
import { isCompsEbay } from "@/lib/env";

export interface EbaySoldComp {
  cardKey: string;
  grader: string;
  grade: number;
  salePrice: number;
  saleDate: string; // YYYY-MM-DD
  sourceUrl: string; // https://www.ebay.com/itm/...
}

export async function fetchEbaySoldComps(_query: { cardKey: string; grader: string; grade: number; title: string }): Promise<EbaySoldComp[]> {
  if (!isCompsEbay()) return [];
  // Not implemented until eBay grants Marketplace Insights access + written consent.
  return [];
}

/** Retention: ebay_sold rows older than this many days (by sale_date) must be deleted. */
export const EBAY_SOLD_RETENTION_DAYS = 180;
