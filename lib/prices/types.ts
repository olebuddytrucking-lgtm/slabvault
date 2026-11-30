import type { GradedValues } from "@/types/database";

export interface PriceQuery {
  cardName: string;
  year?: number | null;
  setName?: string | null;
  cardNumber?: string | null;
}

export interface PriceQuote {
  rawValue: number;
  gradedValues: GradedValues;
  source: "manual" | "ebay_sold" | "psa";
  asOf: string;
}

/** A pluggable price source. New sources (eBay sold, PSA) implement this and flip `enabled`. */
export interface PriceSource {
  readonly id: PriceQuote["source"];
  readonly label: string;
  readonly enabled: boolean;
  getPrices(query: PriceQuery): Promise<PriceQuote | null>;
}
