import { EbaySoldPriceSource } from "@/lib/prices/ebay-sold";
import { ManualPriceSource } from "@/lib/prices/manual";
import { PsaPriceSource } from "@/lib/prices/psa";
import type { PriceQuery, PriceQuote, PriceSource } from "@/lib/prices/types";

export { ManualPriceSource } from "@/lib/prices/manual";
export type { PriceQuery, PriceQuote, PriceSource } from "@/lib/prices/types";

/**
 * Asks enabled sources in order and returns the first answer. Live sources come
 * first once enabled; the manual source always answers, so there's always a price.
 */
export async function resolvePrices(query: PriceQuery, manual: ManualPriceSource, extra: PriceSource[] = [new EbaySoldPriceSource(), new PsaPriceSource()]): Promise<PriceQuote> {
  for (const source of extra) {
    if (!source.enabled) continue;
    const q = await source.getPrices(query);
    if (q) return q;
  }
  return manual.getPrices(query);
}
