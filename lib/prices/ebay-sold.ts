import type { PriceQuery, PriceQuote, PriceSource } from "@/lib/prices/types";

/** eBay sold listings. Stub: enabled once eBay Production API access is approved. */
export class EbaySoldPriceSource implements PriceSource {
  readonly id = "ebay_sold" as const;
  readonly label = "eBay sold listings";
  readonly enabled = false;
  async getPrices(_query: PriceQuery): Promise<PriceQuote | null> {
    void _query;
    return null;
  }
}
