import type { PriceQuery, PriceQuote, PriceSource } from "@/lib/prices/types";

/** PSA price guide. Stub: enabled once PSA API access is approved. */
export class PsaPriceSource implements PriceSource {
  readonly id = "psa" as const;
  readonly label = "PSA price guide";
  readonly enabled = false;
  async getPrices(_query: PriceQuery): Promise<PriceQuote | null> {
    void _query;
    return null;
  }
}
